# Epic show and ready print one count line for merged tasks instead of a row for each

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

A manager reads the text output of the epic commands `show` and `ready` on every open, and `ready` again after each finished task. In a long epic almost all of it is about merged tasks: on token-saving (62 tasks, 60 merged) `show` printed 13,292 bytes and `ready` 10,413. This is a code change with tests, a small skill text edit, a plugin version bump and a rebuild of the generated libs.

By default the text output replaces every settled task with one count line that names `--all`, the new flag that prints every row as today. A task is settled only when all of these hold: its status is done, its landing result is `merged`, it is not flagged unmerged, no live session is running it, and no active (unfinished) worker is recorded for it. Everything else keeps its full row, with its extra lines (runtime, resume, name mismatch, open pull request, refused landing). Done tasks with no landing record are not settled by this rule: count them on a separate line, so they are not mistaken for merged ones, unless an active worker, live session or unmerged flag means their row must stay. In `ready`, the landing results section follows the same rule: `pr-opened` and `refused` results always stay visible.

`show` also lists the name of every finished worker, which grows with the epic: print their count by default and the names with `--all`.

Only the text output changes. `--json` stays complete and unchanged, and so does what the commands decide (what is ready, slots, waits, cross-epic edges). The same rules apply to a lone-task scope (`task:<NNN>`), where the single task's row is always printed, since a count of one would hide the only thing there.

The maestro-manager skill says that these commands print each task's status and recorded result, and tells a reviewing manager to use `show` to find sibling tickets. Bring those passages up to date, including when to pass `--all`. That skill file is under a size cap (see the project rule on maestro-manager size caps): the edit must fit it, and the base commits must not move.

## Acceptance criteria

- [ ] `show` and `ready` print one count line for settled tasks, naming `--all`; with `--all` every row and every finished worker's name is printed as before the change
- [ ] Tests show that each of these keeps its row by default: a done task with an active worker (with its runtime line), a done task flagged unmerged, a `refused` landing, a `pr-opened` landing, a running task and a ready task
- [ ] Done tasks with no landing record are counted on their own line, never as merged
- [ ] `--json` output is unchanged for both commands, with and without `--all`
- [ ] A lone-task scope always prints its task's row
- [ ] The command's usage text documents `--all`, and the maestro-manager skill's passages about what `show` and `ready` print are correct; both size cap tests pass without moving a base commit
- [ ] The done report gives the byte size of `show` and `ready` before and after on an epic fixture with at least 50 merged tasks
- [ ] The plugin version has one patch bump and the generated libs and mirrors match their sources (the parity test passes after the refresh)

## Touched surfaces

- apps/maestro/src/core/epics.ts (formatEpic, formatReady)
- plugins/maestro/scripts/maestro-epic.cjs (the show and ready flags and usage text)
- plugins/maestro/skills/maestro-manager/SKILL.md (size-capped)
- apps/maestro/test/core/ (the epics tests)
- .claude/skills/task-queue/ (only if it describes this output)
- plugins/maestro/scripts/lib/ and the .claude/scripts mirrors (generated; the user runs the refresh)
- plugins/maestro/.claude-plugin/plugin.json (version; whoever merges second takes the next one)
- parallel OK with the two other context tasks of this batch: merge this one first

## Blocked by

- `401-a-hand-back-from-an-agent-with-no-planned-step-follows-its-route-back-to-the-plan.md`
- `402-the-rebase-command-checks-uncommitted-changes-first-and-never-suggests-erasing-them.md`
- `406-a-docker-worker-keeps-maestro-s-hooks-and-guards-when-the-organization-sends-its-own-managed-settings.md`

## Manager answers

The manager answered these questions of yours. They are settled: do not ask them again. An answer is never an approval.

### q077 (2026-12-26T03:35:09.068Z)

Question:

> # 403: please run the runtime refresh on the host (land-the-task step 5)
>
> Task 403 is done: every planned step is finished, the cold review and the final review passed, and the affected tests are green. The plugin change touches `maestro-epic.cjs` and its generated lib. The container cannot write the `.claude/scripts` copies, so `parity.test.ts` fails on 2 tests, both stale-copy failures.
>
> **What I need:** please have this run on the HOST, exactly as written:
>
> ```
> ! pnpm --dir /Users/samuel-d/Documents/gits/maestro-task-403 refresh:runtime
> ```
>
> The `--dir` matters: a plain `pnpm refresh:runtime` would refresh the main checkout instead of this worktree.
>
> **After you reply that it ran:** I re-run the parity test and the affected tests. Then I ask for the commit approval for branch task-403 (11 files: epics.ts, plugin-entries/maestro-epic.ts, maestro-epic.cjs and its lib, the maestro-manager SKILL.md, plugin.json 0.16.159, epic-fold-403.test.ts, the task-queue and plugin-libs-parity skills, and their scribe-output files), plus whatever the refresh writes.
>
> **If there is no answer:** I wait. I will not commit with parity red.
>
> Version note: plugin.json is at 0.16.159, one patch bump over the base's 0.16.158. If 404 or 405 merges first, the host should apply the next patch number in the merge turn.

Answer:

> The user ran `pnpm --dir /Users/samuel-d/Documents/gits/maestro-task-403 refresh:runtime` on the host. Checked on the host: .claude/scripts/maestro-epic.cjs and .claude/scripts/lib/maestro-epic.cjs now match their plugin sources. The refresh also moved the version stamps in .claude/maestro.json and .claude/agent-forks.json to 0.16.159; both belong in your commit. Re-run the parity test and the affected tests, then request the commit stop, listing every .claude and skill file the commit touches. The merge order changed: 404 has merged as 0.16.159, so keep 0.16.159 in this commit and take 0.16.160 when you bring in main in your merge turn, which will need one more host refresh. 405 holds the turn now; you are next. This answer is not an approval of the commit.

### q078 (2026-12-26T15:05:20.382Z)

Question:

> # 403 merge turn: please run the host refresh for 0.16.161
>
> I merged 1391af96 into task-403 and committed it under the commit approval: c805d8227571a3ceda8fae95253e075fdc32946f.
>
> Conflict resolution:
> - plugin.json: set to 0.16.161.
> - .claude/maestro.json and .claude/agent-forks.json: took main's 0.16.160 stamps, which the refresh moves to 0.16.161.
> - plugin-libs-parity SKILL.md: kept main's last-update stamp (d58d544f). My 403 bullet merged cleanly.
> - scribe-output/plugin-libs-parity.ast.json: kept main's copy without regenerating. This container only has code-graph 0.3.75 and 0.3.76, not 0.3.77. **The host needs to regenerate plugin-libs-parity (code-graph extract + apply) after the merge**, because main's AST does not include the 403 bullet.
>
> Rebuilding the libs (`just plugin-libs`) left the merged bundles unchanged. On c805d822: parity passes 44/44, and `just typecheck` passes.
>
> **What I need:** please have this run on the HOST, exactly as written:
>
> ```
> ! pnpm --dir /Users/samuel-d/Documents/gits/maestro-task-403 refresh:runtime
> ```
>
> **After you reply that it ran:** I commit what the refresh wrote (version stamps), under a commit approval for the new HEAD if one is needed, and run `tested --base 1391af96...`. Then I request the merge approval.
>
> **If you'd rather skip the refresh:** say so, and I run `tested` on c805d822 as it is now.

Answer:

> The user ran the host refresh in your worktree on c805d822. Check its result yourself (git status, parity test), commit what it wrote (version stamps), asking for a commit approval for the new HEAD if the gate needs one, then run tested --base 1391af967eb2430728a8cb899ccf0174024dced2 and, when green, request the merge approval. Keeping main's plugin-libs-parity.ast.json is right: the host regenerates it after the merge.
