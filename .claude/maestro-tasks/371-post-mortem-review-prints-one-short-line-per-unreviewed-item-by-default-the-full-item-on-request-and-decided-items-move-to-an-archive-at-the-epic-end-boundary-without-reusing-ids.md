# post-mortem-review prints one short line per unreviewed item by default, the full item on request, and decided items move to an archive at the epic end boundary without reusing ids

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Today `post-mortem-review` already lists only unreviewed items, grouped and counted, but prints each item's full description and evidence. Change its default output to one short line per item: id, topic, priority or status, and about 100 characters of the description, with no evidence. Add a way to get the full item (`post-mortem-review --full`, or `post-mortem-show <slug> <id>`; pick one and name it in the manager's post-mortem review reference). At the epic end boundary, items already decided move from `post-mortem.json` to `post-mortem-archive.json` beside it. Ids keep counting across both files: a new item never reuses an archived id, and show and decide find an archived item (decide on an archived item says it is already decided). Code changes in the epics module's post-mortem block and the epic boundary step, the hand-written `maestro-epic.cjs` CLI (parsing and usage text) with its `.claude/scripts` mirror, the plugin-entry source, regenerated libs, tests, the post-mortem review reference, and a plugin.json patch bump. State the saving against today's `post-mortem-review` output on token-saving's real file, measured.

## Acceptance criteria

- [ ] post-mortem-review's default output is one short line per unreviewed item, with no evidence; the full item is one named command away.
- [ ] At the epic end boundary, decided items move to post-mortem-archive.json; unreviewed items stay.
- [ ] A test shows a new item after an archive gets an id higher than every archived id.
- [ ] A test shows show (or --full) and decide find an archived item.
- [ ] The existing post-mortem test (post-mortem-items-252) is updated only for the new default output; its other checks still pass.
- [ ] maestro-manager/references/post-mortem-review.md uses the new output and names the full-item command.
- [ ] The done report states the measured output size before and after on token-saving's post-mortem.json.
- [ ] Libs rebuilt, mirrors refreshed (host refresh:runtime), parity test green, plugin.json patch bump; full verification green at the landing.

## Touched surfaces

- apps/maestro/src/core/epics.ts (post-mortem block)
- apps/maestro/src/core/epic-boundary.ts (end boundary)
- apps/maestro/src/core/plugin-entries/maestro-epic.ts
- plugins/maestro/scripts/maestro-epic.cjs and its .claude/scripts mirror
- plugins/maestro/scripts/lib/*.cjs (generated) and .claude/scripts mirrors
- plugins/maestro/skills/maestro-manager/references/post-mortem-review.md
- apps/maestro/test/core/post-mortem-items-252.test.ts and new tests
- plugins/maestro/.claude-plugin/plugin.json (version; whoever merges bumps)
- parallel OK; merge after 365 and 368 (epics.ts, libs); whoever merges later merges main in, rebuilds libs and has the host run refresh:runtime

## Blocked by

None — can start immediately

## Manager answers

The manager answered these questions of yours. They are settled: do not ask them again. An answer is never an approval.

### q033 (2026-12-19T15:57:11.319Z)

Question:

> Task 371 needs the host refresh (manager note 3): its plugin changes are complete (libs rebuilt, plugin.json 0.16.131, maestro-epic.cjs usage changed). Please run on the HOST, in this task's worktree:
>
> ! pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-371 refresh:runtime
>
> If it is not run, I can't get the parity test green (066/087 are red only because the .claude/scripts mirrors are stale), and the commit stop waits. Once you say it has run, I re-run the parity test and the affected tests, then send the commit request through land-the-task (which merges main, rebuilds the libs and re-bumps plugin.json past 368's version, as your note 1 says).

Answer:

> The user ran pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-371 refresh:runtime on the host. Re-run the parity and affected tests and continue. 372 holds the merge turn now; yours comes after it merges.

### q035 (2026-12-19T16:57:41.318Z)

Question:

> Merge turn of 371: I merged cf28f91e into task-371 (merge still uncommitted, conflicts resolved): plugin.json is now 0.16.134, maestro.json took main's runtimeVersion 0.16.133, and the libs are rebuilt. The type check and the affected tests pass, except parity 066/087 (stale .claude/scripts mirrors). Please have the host run:
>
> ! pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-371 refresh:runtime
>
> If it is not run, I can't commit the merge or run `tested`. Once it has run, I re-run parity, commit the merge under the existing commit approval, run `tested --base cf28f91e…`, and ask for the merge approval.

Answer:

> The user ran pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-371 refresh:runtime on the host. Re-run parity, commit the merge, run tested --base cf28f91e, then ask for the merge approval.

### q036 (2026-12-19T17:09:28.850Z)

Question:

> 371, the user's two fixes are done (uncommitted, on top of 107b5ecb): the stray ".:" is removed from the manager SKILL.md (12647 words / 79533 chars, within caps), and the archive-failure line now names the real slug (test extended in post-mortem-archive-371). Libs rebuilt; the .claude/scripts maestro-epic.cjs mirror is stale (parity 066/087 red only for that). The tested run on 107b5ecb was stopped. Please have the host run once:
>
> ! pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-371 refresh:runtime
>
> Then I re-run parity and the affected tests, ask for the commit approval, commit, run tested --base cf28f91e and ask for the merge approval.

Answer:

> The user ran pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-371 refresh:runtime on the host. Re-run parity and the affected tests, ask for the commit approval, then tested --base cf28f91e and the merge approval.
