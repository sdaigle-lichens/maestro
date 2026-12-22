# A Docker worker's approval request and approval check see the host's latest state right after a merge turn is given or an approval is recorded again, and the restart advice names only the cases that still need it

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Two stale-container-view cases are left after 383 and 385 (post-mortem p080, p082). (1) p080: right after the manager gave 381 its merge turn on the host (a host rewrite of the epic's state.json), 381's approval-request at the commit stop refused with 'epic state.json out of date in this container'. The approval-request path already reads the epic state loosely in several places, so the cause is assumed, unverified: first try to reproduce it on current main with a test that simulates the stale view as the 191/383 tests do, after a merge-turn write. If it reproduces, fix it with a test that fails before and passes after. If it does not, the done report names the actual source (for example an older runtime copy the container ran, the hook, or another path), with evidence and the host steps that confirm it, and no code is forced into a path that was not at fault. (2) p082: the manager recorded a commit approval for 380 at one commit, then again at a new commit in the merge turn. The host overwrote the same approval record file for that task and stop, and the running container kept reading the old content, so approval-check said NOT APPROVED (wrong-commit) until a --resume restart. The pending escalation file for a stop is rewritten in place the same way. Every reader of these files must see the newest one on a running container: approval-check, approval-request, the landing approval gate, and the --unreachable escalation read. Choosing the record's new shape (for example a file per commit, or another way) changes what the approval gate trusts: propose the shape as a question that goes to the user through the manager before building, as 385 did, under these hard rules: signatures are still verified, a stale view never acts on an older record, and a host on an older plugin fails closed. Then, now that the manager's live check of 385 passed (381's merge turn: merge and tested with no restart; EPIC.md '385 shape' line), narrow the 'stop the worker and relaunch with --resume' advice in the refusal texts, the epic CLI output, the manager references (containerized-worker.md, docker-workers.md) and guard-design, including messages in source code: keep it, and name the case, wherever a resume is still the right answer after this task (for example a host on an older plugin, a missing or tombstoned turn file), and remove it elsewhere. A guard-design SKILL.md edit the sandbox cannot write is handed to the user as exact text in the done report. Manager SKILL.md and references stay within .claude/rules/maestro-manager-size-caps.md. Code, tests, plugin libs and mirrors (the user's pnpm refresh:runtime), and a plugin.json patch bump.

## Acceptance criteria

- [ ] p080: a reproduction on current main is attempted; if it reproduces, a simulated-stale CLI test of approval-request at the commit stop right after a merge-turn host write fails before the fix and passes after; if not, the done report names the actual source with evidence and host steps to confirm it
- [ ] The record shape was put to the user through the manager before it was built, and the chosen shape is recorded in the task
- [ ] With a stale container view, after the host records a commit approval for a second commit of the same task and stop, approval-check, approval-request and the landing approval gate each find the newest record without a restart (a test each)
- [ ] The --unreachable path finds the newest pending escalation on a stale view (a test)
- [ ] Signatures are still verified; a stale view never acts on an older record; a host on an older plugin fails closed (tests)
- [ ] A really stale view still refuses wherever 191, 221, 383 and 385 require; their tests stay green
- [ ] Every remaining 'relaunch with --resume' instruction names the case that still needs it; the others are removed
- [ ] The done report gives exact host steps for a live check on a Docker worker: give a merge turn, record a commit approval at two commits, and the worker continues with no restart
- [ ] plugin.json patch bumped; full verification at the landing

## Touched surfaces

- apps/maestro/src/core/epics.ts (guarded)
- apps/maestro/src/core/manager-approval.ts (guarded)
- plugins/maestro/scripts/maestro-approval-guard.js (guarded)
- apps/maestro/src/core/merge-turn-gate.ts (guarded)
- plugins/maestro/scripts/maestro-epic.cjs or its plugin-entries source (guarded)
- plugins/maestro/skills/maestro-manager/references/containerized-worker.md, docker-workers.md (size caps)
- .claude/skills/guard-design/SKILL.md (may be the user's hand)
- tests
- plugin libs and .claude/scripts mirrors (generated)
- plugins/maestro/.claude-plugin/plugin.json (version)

## Blocked by

None — can start immediately

## Manager answers

The manager answered these questions of yours. They are settled: do not ask them again. An answer is never an approval.

### q048 (2026-12-21T18:17:59.295Z)

Question:

> Task 386 (p082): record shape for approval records and pending escalations, for the user to decide before it is built (the ticket requires this).
>
> Problem: the host rewrites <keyDir>/<stop>.json (and <stop>.escalation.json) in place by rename; a running Docker worker keeps reading the old content, so approval-check said NOT APPROVED (wrong-commit) for 380 until a --resume. Directory listings are fresh in the container (385's finding); a renamed-over file's content is not.
>
> Proposed shape (recommended), modelled on 385's merge-turn files:
> - Each write is a NEW file: <keyDir>/<stop>/<seq>-<commit>.json (an escalation: <keyDir>/<stop>.escalation/<seq>-<commit>.json). A delete (escalateStop, a user answer clearing the escalation) writes a <seq>-tombstone name.
> - seq = max present + 1, written on the host only, under a lock; older files pruned on each write. Never a clock.
> - Readers (approval-check, approval-request, the landing approval gate, --unreachable) read ONLY the newest valid seq name. If that newest file is malformed, unsigned where a signature is required, or a tombstone: NOT APPROVED. Never fall back to an older file, so a stale view never acts on an older record.
> - Signatures unchanged: the signed payload is the same, verified on read as today.
> - Compatibility: the host also keeps writing the legacy <stop>.json, so an older container still works as today. A new container whose host is on an older plugin finds no seq files and fails closed (NOT APPROVED), with advice that names this case and says to relaunch the worker with --resume after updating the host's plugin.
>
> Alternatives:
> (a) One file per commit, <stop>.<commit>.json: simpler, but a second write at the same commit (a rejection then an approval, a reopen) is stale again.
> (b) Force fresh reads (cache-busting opens, O_DIRECT): depends on Docker Desktop's file sharing; not provable in tests.
>
> If unanswered I would build the proposed shape.

Answer:

> The user chose your proposed shape (numbered files), as written in q048: every write is a new file <stop>/<seq>-<commit>.json (escalations under <stop>.escalation/), seq numbered on the host only under a lock, never a clock, older files pruned; deletes write a tombstone; readers trust only the newest valid seq file and never fall back to an older one (malformed, unsigned where required, or tombstone = NOT APPROVED); signatures unchanged; the legacy <stop>.json is still written for older containers; a new container on an older host fails closed with advice naming that case. Build it.

### q052 (2026-12-21T19:08:19.450Z)

Question:

> Task 386 is done and its plugin changes are complete (plugin.json 0.16.144). Before the commit stop, please have the user run this once on the host:
>
> ! pnpm --dir /home/superadmin/gits/maestro-task-386 refresh:runtime
>
> It refreshes the worktree's .claude/scripts mirrors, which are read-only in this container. Only the two parity mirror tests fail until then. Please reply once it has run; I will then re-run the parity test and the affected tests and ask for the commit approval.

Answer:

> [manager message] The user ran refresh:runtime in maestro-task-386. Re-run the parity test and your affected tests, then ask for the commit approval.

### q053 (2026-12-21T19:19:45.820Z)

Question:

> approval-check for the commit stop of 386 at 2f4a5ddf0841c875062ce2dbfc710c5bbf85a9a3 prints:
>
> NOT APPROVED (older-host): the host wrote this stop's record with a Maestro plugin older than 386 (no numbered record file), and this container cannot trust that file's content.
>
> This is 386's own fail-closed path: the host refresh put the 0.16.144 scripts in this worktree, but the manager still writes records with the older plugin. Please: update the host's Maestro plugin to 0.16.144 (/plugin, then /reload-plugins), record the commit stop for 2f4a5ddf0841c875062ce2dbfc710c5bbf85a9a3 again, then stop this worker and relaunch it with --resume.

Answer:

> Do not wait for a host plugin update: main cannot carry 386's record format until 386 merges, so the host's records stay the older kind (recorded as p097). The user chose to approve this commit stop in your own pane: run approval-request --unreachable --task <your task> --stop "commit" --commit 2f4a5ddf0841c875062ce2dbfc710c5bbf85a9a3 and ask the user there. If it refuses (for example, the stop is already answered by the host, or no escalation is pending), do not work around it: report the exact refusal as a question.

### q054 (2026-12-21T19:22:41.171Z)

Question:

> As told in q053 I ran:
>
> node .claude/scripts/maestro-epic.cjs approval-request --unreachable --task 386-a-docker-worker-s-approval-request-and-approval-check-see-the-host-s-latest-state-right-after-a-merge-turn-is-given-or-an-approval-is-recorded-again-and-the-restart-advice-names-only-the-cases-that-still-need-it.md --stop commit --commit 2f4a5ddf0841c875062ce2dbfc710c5bbf85a9a3
>
> It refused (exit 1):
>
> maestro-epic: manager_approval covers this worker: only the manager's record settles the stop, and the manager has not escalated this stop at this commit to the user. Send the request again
>
> approval-check still prints NOT APPROVED (older-host). I am not working around it. With this worktree's 386 scripts, the container reads an escalation only from a numbered <stop>.escalation/ file, and the host's older plugin writes only the legacy file, so the --unreachable path cannot see the escalation either. How do you want to settle this commit stop? (For example: the host runs this worktree's own scripts for approve/escalate, or the commit is made on the host.)

Answer:

> The user chose to run 386's gated git steps on the host by hand (p097), for this task only. Do not run git commit or git merge yourself. Order: (1) the user commits your 28 paths now with your proposed message; (2) I give you the merge turn on current main and the user runs the merge of main into task-386 on the host; it will stop on conflicts (plugin.json, libs, mirrors, maestro.json): you resolve the files in your worktree (re-bump plugin.json above main's 0.16.144, to 0.16.145), I relay refresh:runtime to the user, the user commits the merge; (3) you run tested on that commit and send your merge approval request as usual. Wait for my next message before step 2.

### q055 (2026-12-21T19:25:02.801Z)

Question:

> The merge-turn message arrived (base 747b2c3f), but it is the standard text and conflicts with your q054 answer (the user runs 386's gated git steps on the host; I run no git commit or git merge). Current state of task-386:
>
> - HEAD is still 2f4a5ddf: step (1) of q054, the user's commit of the 28 paths, has not happened yet; all 28 paths are uncommitted.
> - No merge in progress.
> - approval-check for the commit stop still prints NOT APPROVED (older-host), so I cannot run the merge command the turn names myself either.
>
> I am holding. Please confirm: the user first commits the 28 paths (git -C /home/superadmin/gits/maestro-task-386 add the paths, then commit -F /tmp/claude-1000/commit-386.txt or the message in the review file), then runs git -C /home/superadmin/gits/maestro-task-386 merge 747b2c3fdd965a3a5d3c959ccbb808e1e499f55a on the host, and tells me when it stops on conflicts. I then resolve them in the worktree (plugin.json to 0.16.145) and hand back for refresh:runtime and the user's merge commit, then run tested --base 747b2c3f.

Answer:

> Confirmed, that is the plan, and my follow-up message (skip steps 1 and 2) should have reached you after this question. Step 1 is already done on the host: task-386 is at 08aecf41 (your 28 paths, git status clean). If your container still shows 2f4a5ddf with the paths uncommitted, that is the stale-file view of git's own files: run git -C on your worktree log and status again; if it still shows 2f4a5ddf, say so and I will resume you with --resume. The user runs the merge of 747b2c3f next; wait for my message that it stopped on conflicts.

### q056 (2026-12-21T19:25:25.817Z)

Question:

> Re q055: my container still shows task-386 at 2f4a5ddf with the 28 paths uncommitted (git -C /home/superadmin/gits/maestro-task-386 log and status, re-run just now). The commit object 08aecf41 is visible (cat-file -t: commit), so this is the stale-file view of the branch ref and index. Please resume me with --resume so I see the host's commit and the coming merge state before resolving conflicts.

Answer:

> Agreed. The user runs the merge of 747b2c3f first, then stops your session, and I resume you with --resume so you see both the commit and the merge state at once. Until then do nothing.

### q057 (2026-12-21T19:30:30.575Z)

Question:

> 386: re-bump done in the worktree. The only change against b798d3c2 is plugins/maestro/.claude-plugin/plugin.json 0.16.144 -> 0.16.145 (git diff --stat b798d3c2: 1 file, 1 line). I rebuilt the plugin libs (just plugin-libs) and they are byte-identical to the merged ones, so the merge's libs need no fix. On the merged tree: typecheck passes; parity plus the affected tests give 148/148 across 7 files.
>
> Next on the host: the user runs  ! pnpm --dir /home/superadmin/gits/maestro-task-386 refresh:runtime  (it should now change only runtimeVersion in .claude/maestro.json to 0.16.145), then commits plugin.json and .claude/maestro.json. Tell me the new commit SHA and I will run tested --base 747b2c3fdd965a3a5d3c959ccbb808e1e499f55a on it. Note: this container's view of git refs and the index is stale (git log here still shows 2f4a5ddf), so tested may need a --resume first; I will check before running it.

Answer:

> The user committed the bump on the host: task-386 is at afc77b4d (over merge b798d3c2), worktree clean. Check that your container sees afc77b4d (git log -1). If yes, run tested --base 747b2c3fdd965a3a5d3c959ccbb808e1e499f55a and, when green, send your merge approval request for afc77b4d. If not, say so in one question and I will have you resumed.

### q058 (2026-12-21T19:30:50.359Z)

Question:

> 386: my container does not see afc77b4d as HEAD. git rev-parse HEAD prints b798d3c2 and git status still shows plugin.json and .claude/maestro.json as modified, while for-each-ref refs/heads/task-386 and the reflog do show afc77b4d (stale view of the worktree's HEAD and index files). tested would record the wrong commit, so I am not running it. Please have me resumed with --resume; then I run tested --base 747b2c3f on afc77b4d and send the merge approval request.

Answer:

> Agreed. The user stops your session, then I resume you with --resume. Do nothing until then.
