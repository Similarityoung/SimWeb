/**
 * Controlled taxonomy normalization for article categories and tags.
 *
 * Obsidian frontmatter remains the single source of truth; this module only
 * applies lightweight whitespace cleanup, case normalization, and small
 * explicit alias tables so the same concept never fragments across display,
 * filters, URL parameters, or Pagefind index records.
 */

const CATEGORY_ALIASES: Readonly<Record<string, string>> = {
  agent: "Agent",
  ai: "AI",
  algorithm: "Algorithms",
  algorithms: "Algorithms",
  backend: "Backend",
  "back-end": "Backend",
  "distributed systems": "Distributed Systems",
  "distributed-systems": "Distributed Systems",
  "mit6.824": "Distributed Systems",
  "mit 6.824": "Distributed Systems",
  dubbo: "Dubbo",
  "dubbo-go": "Dubbo",
  "dubbo-go-pixiu": "Dubbo",
  engineering: "Engineering",
  front: "Frontend",
  frontend: "Frontend",
  "front-end": "Frontend",
  gateway: "Gateway",
  go: "Go",
  golang: "Go",
  java: "Java",
  seata: "Seata",
  tools: "Tools",
};

const TAG_ALIASES: Readonly<Record<string, string>> = {
  distribute: "distributed-systems",
  "distributed systems": "distributed-systems",
  "dubbo admin": "dubbo-admin",
  golang: "go",
  "hot 100": "hot100",
  "hot-100": "hot100",
  learn: "learning",
  prompt: "prompt-engineering",
  "prompt engineering": "prompt-engineering",
  prompts: "prompt-engineering",
  提示词: "prompt-engineering",
};

function cleanTaxonomyValue(raw: string): string {
  return raw.trim().replace(/\s+/g, " ");
}

export function normalizeCategory(raw: string): string {
  const cleaned = cleanTaxonomyValue(raw);
  const lower = cleaned.toLowerCase();
  return Object.hasOwn(CATEGORY_ALIASES, lower)
    ? CATEGORY_ALIASES[lower]
    : cleaned;
}

export function normalizeTag(raw: string): string {
  const lower = cleanTaxonomyValue(raw).replace(/^#+/, "").trim().toLowerCase();
  return Object.hasOwn(TAG_ALIASES, lower) ? TAG_ALIASES[lower] : lower;
}

function dedupeNormalized(
  values: readonly string[],
  normalize: (raw: string) => string,
): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of values) {
    const normalized = normalize(raw);
    if (!normalized || seen.has(normalized)) continue;
    seen.add(normalized);
    result.push(normalized);
  }
  return result;
}

export function normalizeCategories(values: readonly string[]): string[] {
  return dedupeNormalized(values, normalizeCategory);
}

export function normalizeTags(values: readonly string[]): string[] {
  return dedupeNormalized(values, normalizeTag);
}

function coerceEntry(
  item: unknown,
  field: "categories" | "tags",
  file: string,
): string | null {
  if (item === undefined || item === null) return null;
  if (typeof item === "string") return item;
  if (typeof item === "number" && Number.isFinite(item)) return String(item);
  throw new Error(
    `${file}: ${field} entries must be strings or finite numbers`,
  );
}

/**
 * Parses Obsidian YAML frontmatter `categories` / `tags` values at the
 * ingestion boundary:
 * - `undefined` / `null` (e.g. empty `tags:`) -> `[]`
 * - single string or finite number -> coerced to a 1-item list
 * - arrays -> each element coerced (skipping null/blank items), invalid types throw
 */
export function parseTaxonomyList(
  value: unknown,
  field: "categories" | "tags",
  file: string,
): string[] {
  const normalize = field === "categories" ? normalizeCategory : normalizeTag;
  if (value === undefined || value === null) return [];
  if (typeof value === "string") return dedupeNormalized([value], normalize);
  if (typeof value === "number" && Number.isFinite(value))
    return dedupeNormalized([String(value)], normalize);
  if (!Array.isArray(value)) {
    throw new Error(
      `${file}: ${field} must be a string, number, or list of strings`,
    );
  }
  const raw: string[] = [];
  for (const item of value) {
    const coerced = coerceEntry(item, field, file);
    if (coerced !== null) raw.push(coerced);
  }
  return dedupeNormalized(raw, normalize);
}
