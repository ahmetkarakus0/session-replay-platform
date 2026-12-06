---
name: update-memory-bank
description: Use after finishing ANY feature or behavior change in this repo, before reporting it done. Updates the affected folders' CLAUDE.md files with a log of core/logic changes. Skips purely visual/UI changes.
---

# Update Memory Bank

Run this after every feature, before saying the work is done.

## 1. Identify what changed

List the files you changed and map each to a folder from the root `CLAUDE.md` folder map (`packages/sdk`, `packages/shared`, `apps/api`, `apps/web`, `db`). Only those folders' `CLAUDE.md` files are candidates.

## 2. Decide: log or skip

**Log (core / logic):**
- Data flow, event payload or shared type changes
- API endpoints, request/response contracts, status codes
- DB schema, migrations, queries, indexes
- Auth, session, origin/public_key checks, rate limiting
- Validation rules, algorithms, batching/retry logic, recording/masking behavior
- Config, env vars, build output changes
- Decisions with a non-obvious "why", and pitfalls/gotchas discovered

**Do NOT log (non-logic):**
- UI styling, layout, colors, spacing, copy/text changes
- Component restructuring or renames with no behavior change
- Pure refactors, formatting, dependency bumps without behavior impact
- Anything readable directly from the code in 10 seconds

If nothing qualifies, make no edits and end your final message with:
`No CLAUDE.md update needed: <one-line reason>`

## 3. Write the entry

In each affected folder's `CLAUDE.md`, add to (or create) a `## Feature log` section, newest first:

```
- YYYY-MM-DD — <feature name>: <what it does in 1-2 lines>.
  - Why: <decision/reason, if non-obvious>
  - Watch out: <pitfall/constraint, if any>
```

Rules:
- Keep entries short (max ~4 lines). Describe behavior and decisions, not diffs or file lists.
- Update or remove existing entries that the change made stale. Do not duplicate.
- If a feature spans folders (e.g. payload change), log it in each affected folder with its own perspective; put the contract itself in `packages/shared/CLAUDE.md`.
- Never add content for out-of-MVP scope items.

## 4. Root file

Edit the root `CLAUDE.md` only if the folder map changed or a Current status stage was completed (tick the checkbox).

## 5. Report

End your final message with one line listing which `CLAUDE.md` files were updated, or the "No CLAUDE.md update needed" line.
