# Manager review — 403 (round 1)

## Goal
`epic show` and `epic ready` print one count line naming `--all` for settled tasks (done + landed merged + not flagged unmerged + no live session + no active worker), instead of one row per merged task. `--json` and every decision (what is ready, slots, waits) stay unchanged.

## Deviations
- None from the ticket's scope. The builder also wrote the tests (`epic-fold-403.test.ts`), because the ticket asks for them. @test will review them and add to them.
- `epics.ts` was not split (now about 3,970 lines). The roughly 60 added lines sit next to the formatting code they extend. The obvious split (post-mortems) is a concern this task doesn't touch.

## Decisions
- `formatEpic(view, fold?)` and `formatReady(view, fold?)` take an optional `FoldFacts`, built by a new `foldFactsFor(projectRoot, slug)` from the tracker, the claims and the worker records. Without `fold`, the output is byte-identical to before: that is what `--all` does, and what every existing caller and test gets.
- Done tasks with no landing record get their own count line. `pr-opened` and `refused` rows always stay. A `task:<NNN>` scope always prints its row. `show` prints the count of finished workers, and their names only with `--all`.
- Size on a fixture with 60 merged tasks: `show` goes from 5,694 to 887 bytes and `ready` from 4,433 to 1,018.
- Plugin version goes from 0.16.158 to 0.16.159 (one patch bump). The libs are rebuilt. The `.claude/scripts` mirrors wait for the host's `pnpm refresh:runtime`, so parity fails on 2 tests until then.

## Touches
apps/maestro/src/core/epics.ts (formatEpic, formatReady, foldFactsFor); plugin-entries/maestro-epic.ts; plugins/maestro/scripts/maestro-epic.cjs (--all, usage text); scripts/lib/maestro-epic.cjs (generated); skills/maestro-manager/SKILL.md (both size-cap tests pass); plugin.json; apps/maestro/test/core/epic-fold-403.test.ts.

## Sibling impact
404 and 405 (the same batch) may also touch maestro-manager SKILL.md, epics.ts and plugin.json. The ticket says this one merges first, and the one that merges second takes the next version number.

## Questions
None.

## Commit request (land-the-task step 2)

Commit on task-403. Base: 6ea94f4ff03a8a67675b059d3b62e181bf95c255 (no commit on the branch yet).

### Verified
On the working tree at base 6ea94f4ff03a8a67675b059d3b62e181bf95c255 plus these changes: `just typecheck` ok, `just lint` ok, `just check` ok (from the final review). After the host refresh, `parity.test.ts` passes 44 of 44, and the affected tests pass 251 of 251 across 18 files (epic-fold-403, the epics and epic tests, and both maestro-manager size-cap tests). Full verification left to the landing (the `tested` run in the merge turn).

### Files (staged by path)
- .claude/agent-forks.json
- .claude/maestro.json
- .claude/scripts/lib/maestro-epic.cjs
- .claude/scripts/maestro-epic.cjs
- .claude/skills/task-queue/SKILL.md
- apps/maestro/.claude/skills/plugin-libs-parity/SKILL.md
- apps/maestro/src/core/epics.ts
- apps/maestro/src/core/plugin-entries/maestro-epic.ts
- plugins/maestro/.claude-plugin/plugin.json
- plugins/maestro/scripts/lib/maestro-epic.cjs
- plugins/maestro/scripts/maestro-epic.cjs
- plugins/maestro/skills/maestro-manager/SKILL.md
- scribe-output/plugin-libs-parity.ast.json
- scribe-output/task-queue.ast.json
- apps/maestro/test/core/epic-fold-403.test.ts

This touches .claude skill files (task-queue, plugin-libs-parity), the published maestro-manager skill, .claude/scripts mirrors, .claude/maestro.json and .claude/agent-forks.json (version stamps written by the host refresh).

### Proposed message
```
feat(epic): show and ready fold merged tasks into one count line (403)

By default the text output of `maestro-epic.cjs show` and `ready` replaces every settled task
(done, landed merged, not flagged unmerged, no live session, no active worker) with one count
line naming the new `--all` flag. Done tasks with no landing record are counted on their own
line. pr-opened and refused landings, running, ready, unmerged and active-worker rows stay.
show prints the finished-worker count, with names under --all. A task:<NNN> scope always prints
its row. --json and the command decisions are unchanged. On a 60-merged-task fixture: show
5,694 -> 887 bytes, ready 4,433 -> 1,018.

Updates the maestro-manager skill (within its size caps), the task-queue and plugin-libs-parity
concept skills, plugin 0.16.159, the rebuilt lib and the .claude/scripts mirrors.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```

## Merge turn commit request

Commit approval for task-403's current commit 2be865feba64a9fda085064d317ec66aa6bf4ccf, so the handed main commit 1391af967eb2430728a8cb899ccf0174024dced2 can be merged in. Any conflict resolution is committed under this approval. On it: parity 44/44, and the affected tests 251/251 across 18 files. Full verification left to the landing (the `tested` run that comes next).

## Stamp commit request (merge turn)

Commit on task-403 at HEAD c805d8227571a3ceda8fae95253e075fdc32946f (the merge of 1391af96, made under the earlier commit approval). It holds only the version stamps written by the host refresh: .claude/agent-forks.json (pluginVersion 0.16.160 -> 0.16.161, twice) and .claude/maestro.json (runtimeVersion 0.16.160 -> 0.16.161). On the working tree: parity 44/44, `just typecheck` ok. Full verification left to the landing (the `tested --base 1391af96` run comes right after this commit).

Message: `chore(403): runtime stamps to 0.16.161 after merging main`

## Suite-fix commit request (merge turn, worker-broke, one attempt)

Commit on task-403 at HEAD 6f095fd8da79b89951bb233852dea29adb22fb7e. Test-only change to apps/maestro/test/core/worker-prune-docker-180.test.ts, the test that failed in `tested` (r336):
- The default `show` still checks the live worker's row and that pane "1-2" is gone.
- The assertion `finished:  e1-177 (session stopped)` is unchanged, but now runs against `show e1 --all`, which also checks that pane "1-2" is gone.
- Nothing is loosened.

Search: the only other check of finished names (worker-cleanup-180.test.ts:195) calls formatEpic without fold facts, which keeps the full output, and it passed in the full run. That run failed nothing else, so no check of merged rows breaks either.

On the working tree: worker-prune-docker-180, worker-cleanup-180 and epic-fold-403 pass 66/66, `just typecheck` ok, `just lint-file` ok. Full verification: `tested --base 1391af96` runs again after this commit.

Message: `test(403): finished worker names are checked through show --all`

## Merge request

Merge task-403 at 0c22f5d44751e981acabea126f7e953064e6e5d8 into the default branch.

### Verified
`tested --base 1391af967eb2430728a8cb899ccf0174024dced2`: `pnpm verify` exited 0 on 0c22f5d4, which contains 1391af96. Recorded GREEN, full verification green on it. Log: /Users/samuel-d/Documents/gits/maestro/.claude/logs/verify-20261226T213747.log. The earlier red run (r336) was fixed by the test-only commit 0c22f5d4, the one fix attempt the manager routed.

### Branch commits since the base
- 2be865fe feat(epic): show and ready fold merged tasks into one count line (403)
- c805d822 merge of 1391af96 (conflicts resolved: plugin.json 0.16.161, main's stamps, main's plugin-libs-parity AST and last-update)
- 6f095fd8 chore(403): runtime stamps to 0.16.161 after merging main
- 0c22f5d4 test(403): finished worker names are checked through show --all

### Host-run files changed (escalation, host-run-change)
The branch changes .claude/scripts mirrors (maestro-epic.cjs, lib/maestro-epic.cjs), .claude/skills/task-queue/SKILL.md, apps/maestro/.claude/skills/plugin-libs-parity/SKILL.md, .claude/maestro.json and .claude/agent-forks.json (version stamps), plus the published plugin (maestro-manager SKILL.md, maestro-epic.cjs, its lib, plugin.json 0.16.161).

### After the merge (host)
Regenerate the plugin-libs-parity graph (code-graph extract + apply, 0.3.77): main's scribe-output/plugin-libs-parity.ast.json was kept as it was and does not include the 403 bullet.

Version rule: every plugins/maestro change bumps plugin.json patch. This branch is at 0.16.161, the next after main's 0.16.160.
