---
name: correct
description: >-
  Turn repeated agent mistakes into deterministic repository guardrails.
  Triggers on /correct, recurring regressions, or repeated review corrections.
  Fixes mistakes via architecture, types/lint/CI, and tests before prose; do
  not use for one-off bugs, routine PR reviews, or exploratory features.
license: MIT
---

# Correct

> Adapted from Lauren Tan's `pstack` (MIT License, Copyright (c) 2026 Lauren Tan).

Assume every future contributor is an agent seeing only the files it opened, copying the nearest example, and taking the shortest path that compiles. Change the repository so repeated mistakes become impossible.

## 1. Mine Mistake Classes

- Inspect recent commits, reverts, PR review comments, agent instructions, and workaround comments.
- Group recurring errors into classes. A class counts once it has happened **twice** (or once a written rule was violated again).

## 2. Enforce at the Highest Deterministic Level

Pick the highest level that eliminates the class:

1. **Architecture / boundary**: enforce one state owner and one supported path; add import bans in `eslint.config.mjs`; replace hand-synced lists with a single source of truth; delete dead paths agents could copy.
2. **Types / schema / lint / CI**: make invalid states unrepresentable with TypeScript or Zod `strictObject`; add a lint rule or static check (such as `scripts/check-design.ts`) whose error names the exact replacement.
3. **Behavior tests**: prefer millisecond `node:test` cases (`npm test`) and `tests/answer-upstream.ts` mock SSE (zero real LLM cost). Add targeted Playwright specs only when browser interaction requires it, keeping `.github/workflows/ui.yml` within the free CI budget.
4. **Docs / skill prose last**: use prose only for irreducible judgment calls—nothing fails automatically when an agent skips text.

## 3. Prove & Land

- Land the highest-frequency classes in focused commits.
- **Prove every new check fails on a real past mistake** before passing on the fix.
- Run the exact same verification commands locally and in CI. Any exception belongs inline with a reason, expiry date, and owner approval.
- Never hand-edit generated `content/` or `public/pagefind/`.

## 4. Maintain the Rule ↔ Enforcer Table

- Update the invariant table in `.agents/skills/simweb-bug-to-gate/SKILL.md` (or the relevant SOP) pairing each rule with its enforcer.
- If an existing prose rule was violated again, escalate it to a higher deterministic level in the same change. Delete prose rules once the mistake is structurally impossible.

## Output

Report each mistake class with its evidence, the enforcement level chosen, why any higher level did not apply, and proof that the new check caught the real failure.
