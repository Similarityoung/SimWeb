---
name: interrogate
description: >-
  Adversarial, run-proven review for a change, PR, or design. Triggers on
  "interrogate", "adversarial review", "challenge this", "stress test", or
  "find blind spots". Drops unrun speculation, style nits, and fixes; do not
  use for implementing changes or applying patches.
license: MIT
---

# Interrogate

> Adapted from Lauren Tan's `pstack` (MIT License, Copyright (c) 2026 Lauren Tan).

Try to break a change or design. A finding survives **only** when proven by running real code against the stated intent. Report findings only; do not apply fixes.

## Scope & Intent

- Default scope is the branch diff from latest `origin/main` through the working tree, or the explicit files/design named by the requester.
- State the change's intent concisely in your own words from the request, commits, and PR description. Clarify with the requester first if the intent is ambiguous.

## Execution (SimWeb / Orca)

- Run directly in a single read-only worker by default; use Orca multi-worker fan-out only when explicitly requested, keeping temporary repros isolated and leaving the working tree clean.
- Prove each finding with an executable check against real repo code: a failing test, minimal repro script, or concrete command output showing wrong behavior against intent.
- Prefer SimWeb's native checks: `npm test`, `npm run typecheck`, `npm run check:design`, and targeted Playwright specs (`npm run test:ui`, `npm run test:guidance`, or a specific spec under `tests/e2e/`).
- For a design or plan, probe the current repository tree or run a minimal prototype to prove the flaw.

## Strict Filtering

- **Drop anything unrun**: style, naming, speculative refactors, and hypothetical risks that require an unmade future change.
- **Re-verify & deduplicate**: rerun every surviving repro command to confirm it fails and violates intent; merge findings that share a root cause.
- **Repo vs. external platform boundary**: never assert failures on out-of-repo console settings (Vercel WAF/Gateway, Cloudflare, GitHub branch rulesets) without direct evidence. Put any external verification items in an optional operator checklist instead of findings.

## Output

- **Intent**: concise restatement of what the change must achieve.
- **Findings**: for each verified finding, include `file:line`, the exact command, its observed output, and how it breaks intent. Report **"No verified findings"** when none survive—that is a valid result.
- **Dropped**: brief count of discarded unverified leads and why.
- **Operator Checklist** _(optional)_: out-of-repo console checks that cannot be proven from git alone.
