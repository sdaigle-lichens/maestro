# A Docker worker keeps Maestro's hooks and guards when the organization sends its own managed settings

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

In a Docker worker, none of Maestro's hooks run when the user's organization delivers remote (server-managed) settings. Confirmed on 2026-12-25 in worker 401: `/status` shows `Enterprise managed settings (remote)`, and `/hooks` lists the launch-time (`--settings`), project and plugin hooks but none from the managed settings file the launcher mounts. Evidence: `.claude/maestro-tasks/notes/401-hooks-diagnosis.md` and `401-hooks-probe.md`.

Why, from the official docs (code.claude.com/docs/en/managed-settings.md): by default Claude Code uses only the highest-ranked managed source, remote before file, and ignores the rest apart from a short list of keys. `env` is on that list and merges; `hooks`, `permissions` and `claudeMdExcludes` are not. So the mounted file loses its hooks, its secret-file and credentials-folder deny rules and its guardrails-rule exclusion, while its variables still arrive and tell the plugin's copies to stand down. Both copies are then silent. The approval, secret and channel-write guards stand down too, because their proof reads the mounted file, which shows what was registered and not what Claude Code loaded.

The organization's settings hold one key, `channelsEnabled` (the host's cached copy, read by the user on 2026-12-25): no hooks and no permission rules. So a single unrelated key is enough to drop the whole mounted file, and it is the key the manager skill tells a Team or Enterprise organization to set for the inbox doorbell. Turning it on is the likely trigger (the project's `manager_channels` was turned on again on 2026-12-24); the date it was set is not confirmed, and the fix must not depend on it. Hooks still ran in worker 392 on the morning of 2026-12-22; worker 351 recorded no subagent hooks on 2026-12-24 (token-saving post-mortem p117, p130, p131). In between the user reset the Mac and made a new worker token, with the same account and organization. Earlier probes ran logged out, where remote settings never arrive, so only a logged-in worker can prove the fix.

**First step, before the design is fixed:** extend the logged-out probe in `.claude/maestro-tasks/notes/worker-hooks-settings-probe.md` (throwaway HOME, scratch project). It already shows that `--settings` hooks survive `disableAllHooks: true` in project, local and user files only when `--settings` says `disableAllHooks: false`, and that one command registered in a project file and in `--settings` runs once. Still to show: the same command in the managed file and in `--settings` runs once, and a `disableAllHooks: true` written while the session runs does not stop the `--settings` hooks. The second needs a tool call, so if it cannot be observed logged out it goes to the host check. If a worker can switch the hooks off, stop and take the trade-off to the user: task 292 accepted a settings file the worker can edit only because the hooks survived it.

Change the worker launcher, the hook stand-down rule and the worker's start check so that:

1. **The launch-time settings carry the protections.** The `--settings` value of a worker launch and of a resume also holds Maestro's hooks (the same commands, by absolute path under the main checkout's read-only scripts folder), the secret-file and credentials-folder deny rules, the guardrails-rule exclusion, and an explicit `disableAllHooks: false`. The explicit `false` is required: without it a worker's `true` stops these hooks (probe). The guardrails-rule exclusion is best effort, because `--settings` may not honour it. The mounted managed file stays, for organizations that send no remote settings. The two registrations must not make a hook run twice; if the first step shows they would, register them in one place only.
2. **A guard stands down only on proof that the other copy runs.** The mounted file's content is no longer proof. The default is that the plugin copies of the three deny-only guards always run in a container, as they do on the host. This gives up task 321's once-only firing for those three, on purpose: a guard that fires twice is harmless and one that never fires is not. The other hooks keep standing down as they do now.
3. **A worker whose hooks do not run says so and stops.** In a Docker worker only, at two moments. **At the start step:** the session-start hook has left a mark, written before the hook returns and tied to this container's claude process, so neither a slow background write nor a mark from an earlier container misleads the check. The heartbeat file is not that mark: a detached process writes it later and keeps it fresh even with hooks off. **At the commit stop:** the approval check and the approval request look for the session log's own line for a very recent tool call, which proves tool-call hooks run now, and refuse before giving any other answer (confirm that the line is written before the command runs). A missing proof tells the worker to stop, not to record steps by hand, and to report to its manager. This also covers an organization that sets `allowManagedHooksOnly`, where nothing the launcher passes may be allowed to run. The start step's contract stays: exit 0, one line, nothing on stderr.

This needs code in the launcher and hook modules, plugin scripts, messages in source code, regenerated plugin libs, tests, a plugin version bump and updates to the project's own skills that state the old rule. A host session must behave exactly as before.

Run this task on the host, not in a Docker worker: the fault being fixed would leave that worker without guards. It blocks 401 and 402, which are on hold. It does not change the organization's settings; asking an administrator to set `managedSourcesBehavior: merge` was rejected because it would fix only that one organization.

## Acceptance criteria

- [ ] A test on the real `docker run` argument list of a fresh launch and of a resume shows that its launch-time settings hold every Maestro hook registration by absolute read-only path, the secret-file and credentials-folder deny rules, the guardrails-rule exclusion and `disableAllHooks: false`, next to today's sandbox switch, extra directory, status line and herdr hooks.
- [ ] When the project has no runtime scripts (`projectHooks` off), the launch-time settings carry no Maestro hooks and the plugin copies run, as today.
- [ ] With the mounted managed file present and registering a guard, the plugin copy of each of the approval, secret and channel-write guards still runs in a container; one test per guard. No existing refusal in the guard tests is loosened. The 321 tests that asserted the three stand-downs are replaced, with the reason in the report; the session-cleanup case stays.
- [ ] The done report gives the results of the first-step probes, says which one could not be observed logged out, and the chosen registration follows from them.
- [ ] In a Docker worker with no session-start mark from this container's claude process, the start step's line tells the worker to stop and report to its manager; a test covers a mark left by an earlier container of the same session.
- [ ] In a Docker worker with no recent tool-call line in the session log, `approval-check` and `approval-request` for the commit stop refuse before any other result; tests cover both commands, including the case where the start mark is good but the tool-call line is missing.
- [ ] With the proofs present, and always on the host, the start step and both approval commands behave exactly as today.
- [ ] Every project skill that says worker protections come from managed settings, or that the three guards stand down in a container, states the new rule, including guard-design's catalogue rows 32 and 33.
- [ ] The plugin version gets one patch bump, the libs are rebuilt, and the parity test passes after the user runs `! pnpm refresh:runtime`.
- [ ] The done report lists a rollout for the manager and the user, with exact steps: after the merge, refresh the runtime, update the plugin and rebuild the image if its tag changed; relaunch 401 and 402 with `run --resume`, their uncommitted work untouched; and before either continues, confirm in each that `/hooks` lists Maestro's hooks as startup hooks, the session log records new tool calls, a read of a secret-named dummy file is refused, and the hooks still run after `disableAllHooks: true` is written to a settings file of the worktree (then put back).
- [ ] Full verification is green in the one run at the landing.

## Touched surfaces

- apps/maestro/src/core/worker-runtime.ts (launch-time and managed settings)
- apps/maestro/src/core/hook-arbitration.ts (guard stand-down)
- plugins/maestro/scripts/maestro-approval-guard.js, maestro-secret-guard.js, maestro-channel-write-guard.js
- plugins/maestro/scripts/maestro-session-heartbeat.js or another session-start hook (the start mark)
- plugins/maestro/scripts/maestro-step1-gates.cjs and maestro-epic.cjs (`approval-check`, `approval-request`); one shared helper for the check, owned by this task
- apps/maestro/test/core/ (worker-runtime, managed-copy-owns-guard-321, guard-once-321, hook-delivery-290, step 1 gate and approval command tests)
- .claude/skills/guard-design, workers-and-landing, installing-maestro, maestro-architecture, updating-maestro and task-queue (sub-concepts/epics.md)
- plugins/maestro/scripts/lib/ and the .claude/scripts mirrors (generated; the user runs the refresh)
- plugins/maestro/.claude-plugin/plugin.json (version)
- Merge order: this task, then 401, then 402; each later one brings in main, rebuilds the generated files and takes the next version

## Blocked by

None — can start immediately
