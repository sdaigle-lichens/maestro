# Report r011: 197-let-worktree-agents-write-their-channel-payloads-without-a-permission-classifier-denial.md

- Task: 197-let-worktree-agents-write-their-channel-payloads-without-a-permission-classifier-denial.md
- Written: 2026-11-30T14:24:38.293Z
- From session: worktree-handoff-fixes-197

# Report: task 197 (worktree agents write channel payloads without a classifier denial)

## Outcome

Done on branch `task-197`, rebased onto main (196 landed as f761427). Commits: `85aa42b` (the fix) and `f35b710` (plugin bump to 0.15.28 and refreshed `runtimeVersion`). Not merged yet.

## Verified

Commit `f35b710`: `just verify` green on it (lint, check, typecheck, 220 test files, 4352 passed, 5 skipped, 0 failed), parity test included. The reviewer also passed the pre-rebase tree.

## Cause

- The old rule `Write(/.claude/channels/**)` never matched: Claude Code checks file rules as `Edit(path)`.
- A single leading slash anchors at the session's primary working directory, so a worktree session did not cover the main-checkout absolute paths shown to agents since 163.
- The 104 fallback (orchestrator writes the missing channel file) used the same Write tool under the same dead rule, so it hit the same denial (inferred).
- Which path the 194 agents wrote is still unknown. Nothing was reproduced against a live classifier.

## Fix

- Committed `settings.json` gets only `Edit(/.claude/channels/**)`.
- Gitignored `settings.local.json` gets the absolute `Edit(//<main checkout real path>/.claude/channels/**)` (the user's option (b), chosen at the human review the manager escalated).
- Both installers (app and plugin) remove the old `Write` rule, and any leftover absolute rule, from `settings.json`; uninstall and `--purge` cover both files; the installers add `**/.claude/settings.local.json` to the `.gitignore` `# Maestro` block.
- Concept-skill notes updated: `maestro-architecture` 1.48 and `installing-maestro` 3.4.

## Findings

- Non-blocking: an ignored-mode plugin install does not migrate a leftover absolute rule out of the committed `settings.json`.
- Non-blocking: `main_root` is not realpath'd in `worktree.ts`, so a symlinked checkout could diverge from the rule's realpath.
- Pre-existing: ignored-mode uninstall does not clean hooks from `settings.local.json`.
- The app preflight now parses `settings.local.json`, so an unparseable local file aborts the install.

## Post-mortem notes

- The first build put the absolute rule in the committed `settings.json`; the manager escalated it and the user chose `settings.local.json`, costing a redirect round.
- `pnpm refresh:runtime` had written that first-round absolute rule into the repo's own tracked `settings.json`, and the option (b) installer did not remove it. `@test` caught it with `HANDOFF: FAIL: backend code`, which the Backend workflow reported as having no route, so the user chose the routing by hand.
- The install now always creating `settings.local.json` exposed a docker stub in `worker-runtime-cli.test.ts` that wrote a stray file into the cwd (fixed, with a test).
- The final `@test` pass was skipped at the user's direction after the last backend fix; the reviewer ran the full suite instead.

## Suggested ticket changes

- Rebase conflicts hit the concept-skill `last-update` stamp and the generated `scribe-output/*.ast.json` (resolved by taking main's stamp and re-running extract + apply). A `landing.regenerate` entry for `scribe-output/` would avoid hand-resolving them.
- The Backend workflow's FAIL edge did not match `HANDOFF: FAIL: backend code`; worth checking the label matching.
