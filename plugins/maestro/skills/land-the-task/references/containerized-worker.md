# Landing from a containerized worker

Read from `land-the-task` step 0 when `MAESTRO_WORKER_RUNTIME` is `docker`, before step 1. Section and
step numbers are `land-the-task`'s; names such as `<WT>`, `<STATUS>` and `<DEFAULT>` are its step 0 table.

## What changes in a container

**A containerized worker** (`MAESTRO_WORKER_RUNTIME` is `docker`) lands through the host. Its view of
the main checkout's git state, `<DEFAULT>` included, can be stale, and `.git`'s own files are
read-only to it. It commits on `<BRANCH>` in `<WT>` as below, except:

| Step | In a container |
| --- | --- |
| 3 | Skip: against a stale `<DEFAULT>` a rebase reports "up to date" and does nothing. A container never rebases. It brings the default branch in only by merging the commit the manager hands over in its merge turn (**The merge turn**); outside it, never merge `<DEFAULT>` |
| 4 | When the project requires a version bump, make it in your own commit, but never pick the version from your view of `<DEFAULT>` (it can be stale). In the merge turn, after merging the handed commit, check it again against the handed commit (**The merge turn**, step 3) |
| 6 | As section 6's table: with a merge to come, run nothing here; with a pull request, run it here |
| 7 | The done report goes out once, after step 2's commit, naming it; never one on uncommitted work (Step 6 sent none). With a merge to come it says `full verification left to the landing`, never a result you do not have; the later `Merge request:` still goes. A pull request also reports once, after the commit. A commit refused or impossible: a blocked report (no `Outcome: done` line) saying so. The manager's acknowledgement makes the task eligible for your merge turn; the manager gives it |
| 8 | Skip: `switch-back` refuses in a container |
| 9 | Never merge here. One procedure: in an epic, do your merge turn first (**The merge turn**: commit approval, merge of the handed commit, `tested`, merge approval), then send the manager a report starting `Merge request:` (user style, no background story) naming the task and the commit. The manager runs the `docker-merge` step `merge-plan` prints on the host, and its outcome comes back as a `[manager message]` line. A Docker task outside an epic: link it to an epic first, as `merge`'s refusal prints, then follow the same procedure. A fallback a command prints (a `!` line for an older plugin, a stash apply command) still applies |

## Fewer calls

Group read-only git checks (`status --short`, `rev-parse`, `log`, `diff --stat`) in one call, and never run
again a check whose result is already in the conversation. Approval checks and requests, commits and
merges stay separate calls, each as its step says.

## Step 5: run `pnpm refresh:runtime` yourself (`437`)

A containerized worker runs `pnpm refresh:runtime` itself, from `<WT>` (`git rev-parse --show-toplevel`),
once its plugin changes are complete, before the review. Run it again when a later fix changes plugin
files, and in the merge turn whenever plugin files or their sources changed on either side, even when the
merge had no conflict. In the container it refreshes only your own worktree (it refuses any other
checkout, and a `.claude/maestro.json` with conflict markers), and it writes neither
`.claude/settings.json` nor `.claude/settings.local.json`, nor the git exclude file or the git hooks
folder: it says so, then compares what the install would leave in `.claude/settings.json` with the file.
Exit 0: nothing is left for the host; re-run the parity test and the affected tests (not the full
verification) before the review. Only when the run says `needs the host` (exit 2), ask once for exactly
the line it prints, `pnpm --dir <WT> refresh:runtime`, run on the host with `!`, never plain
`pnpm refresh:runtime`, which would refresh the main checkout. Who to ask: a worker whose questions go to
its manager files it as a `question` to the manager; any other worker in an epic with a manager reports
it to the manager first; with no epic or no reachable manager, ask the user. Wait for the reply that it
ran, then re-run the parity test and the affected tests before the review. A refusal by a hook or auto
mode is reported, never worked around. A parity failure caused only by a missing refresh is never a red
suite.

## The merge turn (a Docker worker's landing `288`)

A Docker worker's merge runs only git on the host: no `verify_command`, no `landing.regenerate`, no
other project command (except the default branch's own `landing.worktree_teardown`), with git hooks
and fsmonitor off. It trusts instead the worker's full verification recorded for the exact commit:
that `tested` run is the task's one full run. The order is always: commit approval, merge of the
handed commit (and, when needed, an install from the changed lockfile and one extra commit for the version or the refreshed files),
`tested`, merge approval.

1. The manager gives one worker at a time the turn (`approve --merge-turn <task> --base <sha>` hands over the host's default-branch SHA); the others wait. That turn usually also records the commit approval for `<BRANCH>`'s current commit (`410`): the turn's message says whether it did.
2. Run the approval check for `<BRANCH>`'s current commit first (`approval-check --stop commit` with `git -C <WT> rev-parse HEAD`). Only when it fails, request the commit approval (`approval-request --stop commit`) and wait for it.
3. Merge the handed commit, never rebase, with exactly `git -C <WT> merge <sha>`, alone in one Bash call: `<WT>` absolute, `<sha>` in full, no option but `--no-ff` or `--no-edit`. The landing gate accepts this one command under the commit approval; any other merge needs the merge approval. On a conflict, resolve it in `<WT>` and run `git commit` under the same approval (`git merge --continue` is refused). Right after the merge (after the resolution commit when it conflicted), when the merge changed the lockfile, run the frozen install command the turn's message prints, before any other commit or test run: your container's packages are its own and do not follow the merge. Skip it when the lockfile did not change or the message has no such step. When plugin files or their sources changed on either side (even with no conflict), the order is: merge the handed commit; resolve sources, `plugin.json` (with the version below) and `.claude/maestro.json` first (the install refuses a `maestro.json` it cannot parse); run `pnpm refresh:runtime` (Step 5); run the parity test; commit; then `tested`. The version: when the project requires a version bump and your version is not higher than the handed commit's (read it from the handed commit, never from your view of `<DEFAULT>`), set the next one. What the merge leaves to commit (the version change, the files the refresh changed, or both) goes in one place: in the conflict resolution when the merge conflicted, with no extra commit; otherwise in one extra commit after the merge, holding only those changes. With nothing left to commit, add no commit. That extra commit is not covered by the turn's approval: run the tests your change affects on the merge commit with those changes, then file `approval-request --stop commit` for the merge commit naming that run, and commit only once it is approved.
4. Run `<STATUS> tested "<TASK>" --base <sha>`. It refuses unless the branch contains that SHA, runs the full verification in the container and records `{commit, base, result}`. A red result goes to the manager (section 6).
5. Ask for the merge approval for the new commit (no commit approval of its own; the single merge approval and the merge-plan sequence are unchanged). `merge` refuses, changing nothing and printing the next step, when the record is missing, red, for another commit, or the default branch moved since `<sha>` in anything but bookkeeping (`status.json`, task and review files, `.claude/epics/**`, `scribe-output/**`, stamp-only skill version changes). A conflict outside `status.json` and `scribe-output/**` comes back to you with the merge undone.
6. A branch that changes a file the host itself runs (`.claude/settings*.json`, `.claude/scripts/**`, `.claude/hooks/**`, a file a registered hook runs, `.claude/skills/**`, `.claude/agents/**`, `.claude/rules/**`, `.claude/maestro.json`, `.mcp.json`, `CLAUDE.md`, a tracked git hooks folder, plugin source run from the checkout, a file the worktree teardown could run) merges only with the user's recorded answer for that commit. `merge` finds these in git, not in your report; the manager asks with `approval-escalate --reason host-run-change`.

The test record is the worker's claim. A false one can put broken code on the default branch, never
make the host run code: no project command but the worktree teardown runs there, that one is never
read from the task branch, and whether a task is a Docker worker's comes from a host-written launch
record, not from anything the container can write.
