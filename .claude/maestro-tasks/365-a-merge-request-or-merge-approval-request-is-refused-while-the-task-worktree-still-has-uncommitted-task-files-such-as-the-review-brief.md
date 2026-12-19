# A merge request or merge approval request is refused while the task worktree still has uncommitted task files such as the review brief

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Code and tests, a lib rebuild and a plugin patch version bump. Post-mortem p040 and p043 (related p024): a worker sent its merge request, or asked for merge approval, while its review brief, an approval note or a merge-request note was still uncommitted in its worktree; docker-merge then refused and the run paid a new commit, test and approval round. The check: a Merge request: report (isMergeRequestReport, checkReportCommit in landing-guards) and approval-request with the merge stop are refused while the task worktree has uncommitted changes, naming the files and saying to commit them (with the user's approval) first. The commit stop is NOT checked: it is always asked for with uncommitted changes. The paths excluded from the check are exactly those docker-merge itself tolerates; the task's own files under .claude/maestro-tasks/ (its review brief, notes and request files) are NOT excluded, even though other bookkeeping lists (isBookkeepingPath, isMaestroStatePath) treat them as Maestro's own. Where approval-request's check lives (epics.ts around its approval-request command) is assumed, unverified: the builder confirms. Rebuild the plugin libs, bump the plugin patch version, refresh the runtime mirrors. The new check is guard code: the done report says whether guarded-files.txt needs a line, which the user adds.

## Acceptance criteria

- [ ] A Merge request: report with an uncommitted <task>.review.md in the task worktree is refused, naming the file; a test covers it.
- [ ] approval-request with the merge stop on a dirty task worktree is refused the same way; a test covers it.
- [ ] approval-request with the commit stop on a dirty task worktree still passes; a test covers it.
- [ ] A clean worktree, or one whose only changes are paths docker-merge tolerates, passes; a test covers it, and the excluded set is shown to match docker-merge's.
- [ ] plugin.json patch bumped; libs regenerated and mirrors refreshed.

## Touched surfaces

- apps/maestro/src/core/landing-guards.ts (owner of the dirty-worktree check)
- the approval-request path (epics.ts, assumed, unverified)
- tests under apps/maestro/test/core
- plugins/maestro/scripts/lib/*.cjs (generated), .claude/scripts mirrors, plugins/maestro/.claude-plugin/plugin.json (version)
- parallel OK with the guard-helpers task and the 361 follow-up; whichever merges second re-bumps and reruns refresh:runtime

## Blocked by

None — can start immediately

## Manager answers

The manager answered these questions of yours. They are settled: do not ask them again. An answer is never an approval.

### q028 (2026-12-19T14:46:13.533Z)

Question:

> Refresh request (task 365, before the commit stop): the plugin change is complete (libs rebuilt, plugin.json 0.16.128). This docker worker cannot write .claude/scripts, so please have the host run exactly:
>
> ! pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-365 refresh:runtime
>
> Until it runs, parity.test.ts (2 mirror cases) and worktree-merge.test.ts 076 byte-identity fail; everything else affected is green. If unanswered I wait; once you say it ran I re-run the parity and affected tests, then send the commit approval request.

Answer:

> The host ran pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-365 refresh:runtime. Re-run parity and the affected tests, then send the commit approval request. Note: main is now at plugin 0.16.128 (364 merged), so your merge turn re-bumps to 0.16.129.

### q030 (2026-12-19T15:00:55.591Z)

Question:

> Merge turn, task 365: merged 73acab24 cleanly (merge commit 201d437e); rebuilt libs are byte-identical to the merged ones. Bumped plugins/maestro/.claude-plugin/plugin.json 0.16.128 -> 0.16.129 (uncommitted). That plugin change needs the host to run exactly:
>
> ! pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-365 refresh:runtime
>
> (expected to change at least .claude/maestro.json runtimeVersion). Once it ran I re-run parity + affected tests, then ask for the commit approval of the bump commit, then run tested --base 73acab24.

Answer:

> The host ran pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-365 refresh:runtime. Re-run parity and the affected tests, then continue the merge turn.
