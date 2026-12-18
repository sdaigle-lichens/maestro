# The manager learns a Docker worker cannot launch before the launch, or from the inbox right after a refused one

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Motivation: token-saving post-mortem p034. The manager launched Docker worker 353, reported it started and never read the pane; the launcher had refused because the worker image was stale after the installed maestro plugin went 0.16.119 to 0.16.121. The user chose code in the plugin over a hook or a new 'read the pane' step in the manager skill.

Part 1, before the launch. With worker_runtime docker and at least one [spawn] line, `maestro-epic.cjs ready` asks the launcher script a new read-only question (a subcommand such as `maestro-worker-runtime.cjs image --check`; the launcher script keeps owning every claude, docker and git spawn, so the epic bundle never spawns claude or docker itself). That check computes the image tag exactly as `run` does (the same spec path, including `claude --version` and the user's plugin settings: user's choice F1, option a) and compares it with a record the image build writes in the project's workers cache folder (`~/.cache/maestro/workers/<project>-<hash8>`, which the manager's sandbox can read). It never calls docker: docker is unreachable from the manager's sandbox (verified, docker.sock permission denied). When the tag has no matching record, `ready` prints the build step before the launch lines, exactly as `maestro-task-status.cjs excluded worker-image` prints it (pinned or `! `), with the inputs that changed (reusing the launcher's existing missing-image explanation). When the check cannot tell (no record yet, or the sandbox hides the user settings), `ready` prints one line saying the image state is unknown; in the hidden-settings case the check prints that line and exits normally instead of failing the way `run` refuses. It never reports a fresh image by default. The new check stays sandboxed: it is not added to the sandbox-exempt forms. Prune and every image removal the plugin does update or remove the record. Known limits, stated in the code and the done report: the first `ready` after this lands may say unknown until the next build, and an image removed outside the plugin (docker rmi, a Docker Desktop reset, docker system prune) is caught only by Part 2.

Part 2, after a refused launch. When the launcher refuses a launch before the container starts (stale or missing image, missing token, services, secrets, a missing plugin, other setup errors), it writes one inbox entry of a new kind, `launch-failed`, with its own file-name prefix letter, to the task's epic or task scope. It is never a `report`, so it is never taken for a done report and never feeds the landing. The entry carries the full recovery: the reason, the build or token step exactly as the launcher printed it, `maestro-epic.cjs remove-worker <slug> "<worker>"` to clear the unclaimed worker record, and the relaunch. A second refusal for the same task and reason adds no entry while the earlier one is unacknowledged. The new kind works end to end: `reports` lists it, `show` counts it, the existing `ack` clears it, orphan recovery finds it by its prefix, the `watch` fallback and the doorbell channel announce it, and the channel server's instruction string names it.

The manager skill gains no new rule: at most the new kind is named in the existing sentence that lists the inbox kinds, and the skill's text does not grow overall. Plugin code throughout, plus unit tests, a plugin.json patch bump, regenerated plugin libs and refreshed .claude/scripts mirrors.

## Acceptance criteria

- [ ] With worker_runtime docker, after any image input changes (a plugin version, the Claude Code version), `ready` prints the build step, exactly as `excluded worker-image` prints it, and the changed inputs before the launch lines; with a current recorded image it prints nothing more than today
- [ ] A unit test shows the check's tag equals the tag `run` computes for the same inputs
- [ ] With no record, or with the user settings hidden, `ready` prints the unknown line and exits normally; it never reports a fresh image by default
- [ ] With worker_runtime host, or with no [spawn] line, `ready` output is unchanged and the check does not run
- [ ] `ready` and the new check never call docker or build; the check is not in any sandbox-exempt form
- [ ] Prune and every plugin image removal update or remove the record; a test covers prune
- [ ] A launcher refusal before the container starts writes one `launch-failed` entry naming the reason, the printed fix, the remove-worker command and the relaunch; a second identical refusal adds none while the first is unacknowledged
- [ ] `reports <slug>` lists a launch-failed entry with its recovery, `ack` clears it, a cleared entry no longer wakes the watch or the doorbell, and orphan recovery finds it
- [ ] The channel server's instruction string names the new kind; the manager skill's text does not grow
- [ ] plugin.json patch bumped; `pnpm refresh:runtime` run and the parity test passes; full verification green at the landing

## Touched surfaces

- apps/maestro/src/core/epics.ts (ready/formatReady, inbox kinds, isInboxEntry, orphan recovery, ack filters, reports/show)
- apps/maestro/src/core/worker-runtime.ts (image tag record, missing-image explanation, prune record update)
- apps/maestro/src/core/plugin-entries/maestro-epic.ts and maestro-worker-runtime.ts
- plugins/maestro/scripts/maestro-worker-runtime.cjs (new read-only image check, run refusals write the inbox entry)
- plugins/maestro/scripts/maestro-epic-channel.cjs (instruction string, new kind)
- plugins/maestro/skills/maestro-manager/SKILL.md and references/docker-workers.md (at most one word; must not grow)
- generated plugins/maestro/scripts/lib/*.cjs and their .claude/scripts mirrors (shared)
- plugins/maestro/.claude-plugin/plugin.json (version, shared)
- tests under apps/maestro/test/core (ready, worker-runtime, relay/channel)
- parallel OK with 352 and 353 (no shared files). Overlaps 350 on plugin.json and libs/mirrors: merge order 350 then this task; this task merges main in its merge turn, re-bumps the patch and reruns pnpm refresh:runtime

## Blocked by

None — can start immediately

## Manager answers

The manager answered these questions of yours. They are settled: do not ask them again. An answer is never an approval.

### q019 (2026-12-18T21:26:50.777Z)

Question:

> # Task 355 — @backend hand-back read as an unrouted label
>
> @backend finished its implementation round (verdict SUCCESS; type check, lint and 1152 affected tests pass; parity mirror checks fail only until the host runs refresh:runtime). Its final line is exactly `HANDOFF: success`, but the hand-back hook reads it as `HANDOFF: success</result>` (the notification wrapper's closing tag gets appended), which matches no condition edge in workflow "Backend". I resumed the agent once for a clean line; the hook read it the same way.
>
> **Decide:** treat the label as `success` and continue the Backend success path (next: manager review of the direction brief)?
>
> - **Yes, route as success (what I'd do if unanswered):** continue to the manager review stop. Trade-off: relies on reading the agent's real last line instead of the hook's parse.
> - **Stop:** leave the task here until the hook's parse is fixed. Trade-off: the task waits on an unrelated runtime bug.

Answer:

> Route as success to the manager review: the stuck '</result>' is the known p035 bug, fixed by task 357 (running now). Do the same for any later step whose label arrives as 'success</result>' in this run, without asking or resuming the agent again; note each case in your done report.

### q021 (2026-12-18T21:42:49.289Z)

Question:

> # Task 355 — host refresh:runtime needed before the commit
>
> All workflow steps are done (backend, manager review, cold review, test, reviewer, scribe). The plugin change regenerated lib bundles; the `.claude/scripts` mirrors are read-only in this container, so parity.test.ts fails only on the mirror check until the host refreshes.
>
> **Please have the user run on the HOST, exactly:**
>
> ```
> ! pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-355 refresh:runtime
> ```
>
> Then reply that it ran. I will re-run the parity test and the affected tests, and only then file the commit approval request.
>
> If unanswered I keep waiting (no commit without the refresh).

Answer:

> The user ran pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-355 refresh:runtime on the host: done. The worktree now shows the .claude/scripts mirrors (lib/maestro-epic.cjs, lib/maestro-worker-runtime.cjs, maestro-epic.cjs, maestro-worker-runtime.cjs) updated and .claude/maestro.json runtimeVersion 0.16.122 (from the refresh; include it). Re-run parity and the affected tests, then send the commit request.
