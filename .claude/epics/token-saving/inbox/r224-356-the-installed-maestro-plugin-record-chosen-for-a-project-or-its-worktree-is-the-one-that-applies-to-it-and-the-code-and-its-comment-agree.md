# Report r224: 356-the-installed-maestro-plugin-record-chosen-for-a-project-or-its-worktree-is-the-one-that-applies-to-it-and-the-code-and-its-comment-agree.md

- Task: 356-the-installed-maestro-plugin-record-chosen-for-a-project-or-its-worktree-is-the-one-that-applies-to-it-and-the-code-and-its-comment-agree.md
- Written: 2026-12-19T19:52:17.243Z
- From session: token-saving-356

# 356 done report

**Outcome:** done. The fix is committed on task-356 as **d5d430bc9c7fc756f958501c71be25e678ada13d** (base a12981de). Not merged.

**What was run on this commit's tree:** I ran these on the uncommitted tree after the host's `pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-356 refresh:runtime`; the commit holds that same tree.
- `just typecheck` passed.
- vitest passed: 7 files, 159 tests (parity, recorded-install-356, hook-delivery-290, refresh-runtime-script, protected-copy-floor-319, installed-plugins-331, protected-copy-289).
- Lint and the Prettier check passed (reviewer's run).

Full verification left to the landing.

## Which record applies, and the source for each rule

| Records in installed_plugins.json | Applies | Source |
| --- | --- | --- |
| This project's record first, user record after | this project's record | Claude Code install docs: project and local scope cover one repository, user scope covers every project, and the narrower scope wins |
| User record first, this project's record last | this project's record | same docs; the old code got this right and only its comment ("else the last one") was wrong |
| Another project's record first, then a user record | the user record | install docs: a project or local install is for that repository only |
| Another project's record first, this project's record last | this project's record | same docs |
| Another project's record only | none; the refusal reason names that record | same docs |
| User record only (or a record with no scope) | the user record | install docs, user scope |
| No record | none ("not installed on this machine") | callers: protectedPluginCopy and hookDelivery refuse when there is none |
| Several user records | the first, in record order | assumed: the docs say nothing about order |
| A verified linked worktree, with the main checkout's project-scope record | that record, ranked after the worktree's own and before the user record | Claude Code worktrees docs ("plugins installed at project scope from the main checkout also load in worktrees of the same repository"). **The user chose this rule (relayed by the manager, m034).** The worktree is verified through its gitdir back-pointer, so a repointed worktree does not count |
| The main checkout's local-scope record seen from a worktree, or a worktree's record seen from main | none | assumed: the docs do not say |

Callers: recordedInstall (protected-plugin.ts) and hookDelivery (hook-delivery.ts) both use the new shared check, installAppliesTo. The approval guard's installedMaestro, worker-runtime's pinPlugins and manager-channels read installed_plugins.json for other purposes and are unchanged.

## Acceptance criteria
- Which record applies in each case, with its source: the table above.
- The function and its comment agree, and another project's record is never chosen: done; tested.
- Unit tests cover every record order (scoped first, scoped last, another project's first, user only, none) plus the worktree cases: `recorded-install-356.test.ts`, 14 tests.
- The all-or-nothing hook rule is unchanged: undeliveredHooks is not in the diff, and its 290 tests pass.
- plugin.json went from 0.16.138 to 0.16.139 (patch). The libs are regenerated, the host ran refresh:runtime, and the parity test passes.

## Findings and notes
- refresh-runtime-script.test.ts "cause 2" pinned the old bug. It is updated and now expects the plugin form with nothing removed.
- Reviewer warnings, none blocking: hookDelivery's "not this project" branch can no longer be reached (a fail-closed backstop whose message has no test); the new order tests were not run against the old code; a symlinked main-checkout path for the worktree rule is not tested.
- installing-maestro and updating-maestro skills are updated (scribe).
- Suggested ticket change or follow-up: with this fix, 353's refresh:runtime hook-strip workaround may be unneeded for this repository's worktrees. It is not changed here.

## Post-mortem
Clean session, nothing recorded.

## For the merge
- The branch changes files the host runs (`.claude/skills/**`, `.claude/scripts/lib/**`, `.claude/maestro.json`), so the merge needs the user's recorded answer (host-run-change).
- It shares plugin.json and the libs and mirrors with 350 and 355: if one of them merges first, re-bump the patch and rerun refresh:runtime in the merge turn.
