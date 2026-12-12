# Report r200: 288-a-docker-worker-s-merge-trusts-the-tests-it-ran-in-its-container-and-runs-no-project-command-on-the-host-with-test-failures-going-to-the-manager-first.md

- Task: 288-a-docker-worker-s-merge-trusts-the-tests-it-ran-in-its-container-and-runs-no-project-command-on-the-host-with-test-failures-going-to-the-manager-first.md
- Written: 2026-12-12T14:09:12.678Z
- From session: containerized-workers-288

Done report: task 288 (a Docker worker's merge trusts the tests it ran in its container, runs no project command on the host, test failures go to the manager first).

Commit: f6e0259343985bf7d91704f2d58afd2e55ac7597 on task-288 (33 files; commit approval recorded by the user's answer for d7519726, committed as f6e02593). Nothing was taken in from main: the manager said the host merge does that.

## Verification (honest status)
- The last FULL run (just verify) passed at 01:27:56Z on 2026-12-12. It is NOT a green run of f6e02593: corrections came after it. Do not call the suite green on f6e02593.
- After it (covered by targeted tests only, per the user's no-full-run instruction): --no-renames on both trust diffs and the mergeRuntimeFor comment in plugins/maestro/scripts/maestro-task-status.cjs (+ mirror), the header comment in merge-trust.ts, 2 new real-git rename tests in merge-trust-288.test.ts, regenerated plugins/maestro/scripts/lib/*.cjs, docs and stamps (task-queue, maestro-architecture, landing.md), the rendered .claude/skills/maestro/SKILL.md and .claude/maestro.json from the user's refresh:runtime.
- Targeted tests run after the full run: 7 files, 177/177 (merge-trust-288 49/49, merge-host-refusal-238, worker-registration-281, landing-212, containerized-commands-191, container-task-status-189, manager-approval-177); tsc --noEmit clean; parity test 44/44 after the user's second host refresh:runtime. Docker was never run in the container.
- The manager runs the full suite once on the merged result on the host.

## What it does
tested <task> --base <sha> (the worker's claim: {commit, base, result}); merge-turn <task> --base <sha> [--release] (one worker holds the turn, with the host's default-branch SHA); suite-failed --task --kind with the per-task attempt count in the epic state.json; host merge for a Docker worker's task runs only git (hooks and fsmonitor off, no verify_command, no landing.regenerate) and refuses, changing nothing, when the record is missing, red or for another commit, or the default branch moved outside bookkeeping paths; a conflict outside status.json or scribe-output/** goes back to the worker; the runtime comes from the host-written launch record (written on every launch incl. --resume), then a docker epic worker record, never a caller flag; host-run file changes need the user's recorded answer (host-run-change escalation); approve still refuses any non-green merge; failure table identical in the manager skill, land-the-task step 6 and the approval code. Plugin 0.16.54.

## Known gap (plain)
In its merge turn a Docker worker cannot bring the default branch in with the merge command: the landing gate takes it for the MERGE stop, which needs a merge-stop record, while the task's own rule gives it a COMMIT approval. So an unattended Docker merge works only when the default branch moved in nothing but bookkeeping paths; otherwise the host takes main in or the host fixes the gate first. This was found by trying it (q043): a container started earlier can read the newer commit (a6d6b36f) and a read-only merge-tree is clean, but the old gate refused the step. landing.md line 68 therefore still says "not yet proven live"; the host task that fixes the gate updates it.
Other open caveats: a worker launched before this change that also forged its epic worker record stays on the host path until relaunched with --resume; a Docker task in no epic needs create/link/merge-turn/tested before merge; skills status still shows stale graph vertices (tooling).

## The gate-fix design, kept for the host task (the staged parser /tmp/claude-1000/p288/1.ts is not in the worktree and carries a rewording to undo)
Exact-form parser for ONE merge of the handed 40-hex SHA with only --no-ff and --no-edit allowed; decision function over plain inputs with git reads injected (no process start in that file); hook change in maestro-approval-guard.js landingVerdict: that stop is judged as the COMMIT stop for the branch's current HEAD only when MAESTRO_WORKER_RUNTIME is docker, the epic merge turn is held by this task with that exact base, the command runs in this task's own worktree on branch task-NNN, and the object exists; everything else keeps the merge stop; undecidable denies; a commit record is never looked up under the merge stop. One merge form named in land-the-task, maestro-manager and the merge-turn message (merge, not rebase; today's text says rebase). Tests: allowed form, and every denied case (other or short SHA, ref name, other branch or -C, no turn, another task's turn, host session, --squash, -s ours, --no-commit, chained commands, REPL and interpreter forms, missing object), commit record not satisfying a merge-stop lookup, plus a real-hook spawn test built from pieces. A forged epic state.json can at most let the worker merge that commit into its own task branch under a commit approval for its own HEAD; it never reaches the merge stop and the host merge still checks the tested record.

## Finding (q044/q045)
The gate denies a file write whose text only mentions the merge command once the same text also has a regex exec call (it treats the snippet as starting a process). That stopped the gate fix from being written in this container. A write without the exec call passed. I did not reword or copy around it; the user allowed direct plain writes (q044) and the first plain write was still denied.

## Post-mortem notes
- Reviewer FAIL round 1: rename detection hid paths from the bookkeeping and host-run diffs (--no-renames fix, re-review passed).
- Manager redirect m056: a missing launch record would have turned a host merge into a Docker merge (fixed in round 2).
- The full run took too long, so no full run after 01:27:56Z by the user's instruction.
- The worker's container went stale (status.json changed on the host) and had to be resumed once.
- The ticket's own rule (a commit approval for the merge turn) was unreachable through the landing gate; point 4 of the manager's direction found it.

## Suggested changes
Host task: the gate fix above; update landing.md line 68 with it. Let a worker's own gate-text check ignore text written with a file write.
