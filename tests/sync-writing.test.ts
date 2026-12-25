import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { syncWriting } from "../scripts/sync-writing";

const published = `---
title: Published
type: notes
date: 2025-01-01
draft: false
slug: published
summary: Public summary
---
Public body`;

const obsidianGitignore = `# 面试基础知识与算法同步；个人准备与面试记录不同步
Interview/*
!Interview/Fundamentals/
!Interview/Algorithms/
!Interview/面试题库.md
`;

test("sync replaces stale content with published source articles only", () => {
  const directory = mkdtempSync(path.join(tmpdir(), "simweb-sync-"));
  const source = path.join(directory, "source");
  const target = path.join(directory, "target");
  try {
    mkdirSync(path.join(source, "Go"), { recursive: true });
    mkdirSync(target);
    writeFileSync(path.join(source, "AGENTS.md"), "Repository guidelines");
    writeFileSync(path.join(source, "Go", "AGENTS.md"), "Go guidelines");
    writeFileSync(path.join(source, "Go", "published.md"), published);
    writeFileSync(
      path.join(source, "Go", "draft.md"),
      published.replace("draft: false", "draft: true"),
    );
    writeFileSync(path.join(target, "obsolete.md"), "old");
    assert.equal(syncWriting(source, target), 1);
    assert.equal(existsSync(path.join(target, "obsolete.md")), false);
    assert.equal(existsSync(path.join(target, "AGENTS.md")), false);
    assert.equal(existsSync(path.join(target, "Go", "AGENTS.md")), false);
    assert.equal(existsSync(path.join(target, "Go", "draft.md")), false);
    assert.equal(
      readFileSync(path.join(target, "Go", "published.md"), "utf8"),
      published,
    );
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("invalid source leaves the current published content untouched", () => {
  const directory = mkdtempSync(path.join(tmpdir(), "simweb-sync-"));
  const source = path.join(directory, "source");
  const target = path.join(directory, "target");
  try {
    mkdirSync(source);
    mkdirSync(target);
    writeFileSync(
      path.join(source, "invalid.md"),
      published.replace("type: notes", ""),
    );
    writeFileSync(path.join(target, "current.md"), "current content");
    assert.throws(() => syncWriting(source, target), /type must be/);
    assert.equal(
      readFileSync(path.join(target, "current.md"), "utf8"),
      "current content",
    );
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

function populateInterviewFixture(source: string) {
  mkdirSync(path.join(source, "Interview", "Records"), { recursive: true });
  mkdirSync(path.join(source, "Interview", "Fundamentals"), {
    recursive: true,
  });
  writeFileSync(path.join(source, ".gitignore"), obsidianGitignore);
  // Private gitignored notes (even without frontmatter or marked draft: false)
  writeFileSync(
    path.join(source, "Interview", "准备清单.md"),
    "# Private checklist without frontmatter",
  );
  writeFileSync(
    path.join(source, "Interview", "Records", "1. 腾讯一面.md"),
    published.replace("slug: published", "slug: private-interview-record"),
  );
  // Re-included public Interview notes
  writeFileSync(
    path.join(source, "Interview", "Fundamentals", "go.md"),
    published.replace("slug: published", "slug: interview-go"),
  );
  writeFileSync(
    path.join(source, "Interview", "面试题库.md"),
    published.replace("slug: published", "slug: interview-bank"),
  );
}

test("sync respects .gitignore rules and skips private Interview files outside git", () => {
  const directory = mkdtempSync(path.join(tmpdir(), "simweb-sync-ignore-"));
  const source = path.join(directory, "source");
  const target = path.join(directory, "target");
  try {
    populateInterviewFixture(source);
    assert.equal(syncWriting(source, target), 2);
    assert.equal(
      existsSync(path.join(target, "Interview", "准备清单.md")),
      false,
    );
    assert.equal(
      existsSync(path.join(target, "Interview", "Records", "1. 腾讯一面.md")),
      false,
    );
    assert.equal(
      existsSync(path.join(target, "Interview", "Fundamentals", "go.md")),
      true,
    );
    assert.equal(
      existsSync(path.join(target, "Interview", "面试题库.md")),
      true,
    );
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("sync uses git check-ignore when scanning a local git repository", () => {
  const directory = mkdtempSync(path.join(tmpdir(), "simweb-sync-git-"));
  const source = path.join(directory, "source");
  const target = path.join(directory, "target");
  try {
    populateInterviewFixture(source);
    const init = spawnSync("git", ["init"], { cwd: source, encoding: "utf8" });
    assert.equal(init.status, 0);
    assert.equal(syncWriting(source, target), 2);
    assert.equal(
      existsSync(path.join(target, "Interview", "准备清单.md")),
      false,
    );
    assert.equal(
      existsSync(path.join(target, "Interview", "Records", "1. 腾讯一面.md")),
      false,
    );
    assert.equal(
      existsSync(path.join(target, "Interview", "Fundamentals", "go.md")),
      true,
    );
    assert.equal(
      existsSync(path.join(target, "Interview", "面试题库.md")),
      true,
    );
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
