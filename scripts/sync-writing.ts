import { spawnSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
} from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  listMarkdownFiles,
  readPublishedArticles,
} from "../src/lib/writing/catalog";

type GitignoreRule = {
  negated: boolean;
  dirOnly: boolean;
  anchored: boolean;
  regex: RegExp;
};

function toPosixPath(file: string): string {
  return file.split(path.sep).join("/");
}

function globToRegExp(pattern: string): RegExp {
  let out = "^";
  for (let i = 0; i < pattern.length; i++) {
    const ch = pattern[i];
    if (ch === "*") {
      if (pattern[i + 1] === "*") {
        if (pattern[i + 2] === "/") {
          out += "(?:.*/)?";
          i += 2;
        } else {
          out += ".*";
          i += 1;
        }
      } else {
        out += "[^/]*";
      }
    } else if (ch === "?") {
      out += "[^/]";
    } else if (/[\\^$.|+()[\]{}]/.test(ch)) {
      out += `\\${ch}`;
    } else {
      out += ch;
    }
  }
  out += "$";
  return new RegExp(out);
}

function parseGitignore(content: string): GitignoreRule[] {
  const rules: GitignoreRule[] = [];
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.replace(/(?<!\\)\s+$/, "");
    if (!line || line.startsWith("#")) continue;
    let pattern = line;
    let negated = false;
    if (pattern.startsWith("!")) {
      negated = true;
      pattern = pattern.slice(1);
    }
    pattern = pattern.replace(/^\\([#!])/, "$1");
    if (!pattern) continue;
    const dirOnly = pattern.endsWith("/");
    if (dirOnly) pattern = pattern.slice(0, -1);
    if (!pattern) continue;
    const anchored = pattern.includes("/");
    if (pattern.startsWith("/")) pattern = pattern.slice(1);
    rules.push({
      negated,
      dirOnly,
      anchored,
      regex: globToRegExp(pattern),
    });
  }
  return rules;
}

function matchesRule(
  rule: GitignoreRule,
  relativePosix: string,
  isDir: boolean,
): boolean {
  if (rule.dirOnly && !isDir) return false;
  if (rule.anchored) return rule.regex.test(relativePosix);
  const basename = relativePosix.slice(relativePosix.lastIndexOf("/") + 1);
  return rule.regex.test(basename) || rule.regex.test(relativePosix);
}

function findIgnoredByGit(
  source: string,
  candidates: readonly string[],
): Set<string> | null {
  if (!candidates.length) return new Set();
  const probe = spawnSync(
    "git",
    ["-C", source, "rev-parse", "--is-inside-work-tree"],
    { encoding: "utf8" },
  );
  if (probe.error || probe.status !== 0 || probe.stdout.trim() !== "true")
    return null;

  const check = spawnSync(
    "git",
    ["-C", source, "check-ignore", "-z", "--stdin"],
    {
      input: `${candidates.join("\0")}\0`,
      encoding: "utf8",
    },
  );
  if (check.error || (check.status !== 0 && check.status !== 1)) return null;
  return new Set(check.stdout.split("\0").filter(Boolean));
}

function findIgnoredByDotGitignore(
  source: string,
  candidates: readonly string[],
): Set<string> {
  const ruleCache = new Map<string, readonly GitignoreRule[]>();
  const rulesForDir = (dirPosix: string): readonly GitignoreRule[] => {
    const cached = ruleCache.get(dirPosix);
    if (cached) return cached;
    const ignoreFile = path.join(
      source,
      dirPosix ? dirPosix.split("/").join(path.sep) : "",
      ".gitignore",
    );
    const parsed = existsSync(ignoreFile)
      ? parseGitignore(readFileSync(ignoreFile, "utf8"))
      : [];
    ruleCache.set(dirPosix, parsed);
    return parsed;
  };

  const ignored = new Set<string>();
  for (const candidate of candidates) {
    const parts = candidate.split("/");
    let fileIgnored = false;
    for (let i = 0; i < parts.length; i++) {
      const isDir = i < parts.length - 1;
      let segmentIgnored = false;
      for (let depth = 0; depth <= i; depth++) {
        const baseDir = parts.slice(0, depth).join("/");
        const relToBase = parts.slice(depth, i + 1).join("/");
        for (const rule of rulesForDir(baseDir)) {
          if (matchesRule(rule, relToBase, isDir)) {
            segmentIgnored = !rule.negated;
          }
        }
      }
      if (isDir && segmentIgnored) {
        fileIgnored = true;
        break;
      }
      if (!isDir) {
        fileIgnored = segmentIgnored;
      }
    }
    if (fileIgnored) ignored.add(candidate);
  }
  return ignored;
}

export function findIgnoredSourceFiles(
  source: string,
  candidates: readonly string[],
): Set<string> {
  const posixCandidates = candidates.map(toPosixPath);
  return (
    findIgnoredByGit(source, posixCandidates) ??
    findIgnoredByDotGitignore(source, posixCandidates)
  );
}

export function syncWriting(source: string, target: string): number {
  const candidates = listMarkdownFiles(source);
  const ignored = findIgnoredSourceFiles(source, candidates);
  const published = readPublishedArticles(source, {
    ignore: (file) => ignored.has(toPosixPath(file)),
  });
  mkdirSync(path.dirname(target), { recursive: true });
  const staged = mkdtempSync(path.join(path.dirname(target), ".writing-sync-"));
  try {
    for (const { file } of published) {
      const destination = path.join(staged, file);
      mkdirSync(path.dirname(destination), { recursive: true });
      copyFileSync(path.join(source, file), destination);
    }
    rmSync(target, { recursive: true, force: true });
    renameSync(staged, target);
  } finally {
    rmSync(staged, { recursive: true, force: true });
  }
  return published.length;
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const source = process.argv[2];
  if (!source)
    throw new Error("Usage: npm run sync:writing -- <source-directory>");
  const target = path.join(process.cwd(), "content");
  console.log(
    `Synced ${syncWriting(path.resolve(source), target)} published articles`,
  );
}
