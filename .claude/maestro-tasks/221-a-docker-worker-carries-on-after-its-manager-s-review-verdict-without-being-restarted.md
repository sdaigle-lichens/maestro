# A Docker worker carries on after its manager's review verdict without being restarted

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Every manager review of a Docker (containerized) epic worker currently forces the user to stop and resume the worker. Seen live with worker 219 (containerized-workers epic, review m026, 2026-12-02): the manager recorded an on-track verdict on the host with review-verdict, which rewrites the epic's state.json, and sent the verdict to the worker's pane. The worker then ran review-verdict itself to record the same verdict, as the worker guidance says, and was refused with "state.json ... is out of date in this container ... Stop this worker and start it again with --resume". It had to stop and the user resumed it, after which review-verdict found the verdict already recorded and the worker continued. In the same step the worker also marked its plan's manager-review step done although the epic-side record had failed, so its plan and the epic disagreed until the restart.

Verified: the refusal comes from the shared-file stamp guard (tasks 191 and 200): a file the host rewrites by rename can keep its old content inside a running container, so a containerized writer whose copy matches no stamp is refused rather than allowed to overwrite the host. That guard is correct and must stay; the problem is that the normal review loop always trips it, because the manager's verdict is exactly a host write to state.json.

Build: after a manager review, a Docker worker learns the recorded verdict and continues without a restart, and never writes a stale state.json. Choosing how is the builder's (for example: the worker's step reads the verdict the host already recorded through a path that is always current in the container, such as the stamp-style new-file mechanism or the inbox, instead of rewriting state.json; or the container sees state.json current in the first place, for example by how the launcher mounts the epic folder). Whatever is chosen, the stale guard's protection against a container overwriting a newer host file is unchanged. Also: the worker never marks the manager-review plan step done unless the verdict is confirmed recorded (the step that records or confirms the verdict reports failure clearly and the plan stays unchanged). Also apply the same fix to any other routine manager-to-worker exchange that hits the same refusal (check the redirect round and the approval flow, manager_approval's approve record and approval-check). Update the maestro-manager skill and the worker guidance where they describe the worker recording the verdict, the maestro-architecture skill where it describes the stamp guard, tests for the new path (a container-side read after a host rename), the plugin version bump (patch), regenerated libs and .claude/scripts mirrors. A live check with a real Docker worker may not be runnable by the worker; if not, the done report gives the user exact host steps (launch a Docker worker, have the manager record a verdict, confirm the worker continues without restart).

## Acceptance criteria

- [ ] After the manager records a verdict on the host, a running Docker worker learns it and continues its success path without being stopped or resumed
- [ ] A container never overwrites a newer host state.json or status.json; the stale guard's protection is unchanged and its tests still pass
- [ ] The worker's manager-review plan step is marked done only when the verdict is confirmed recorded; a failure is reported and leaves the plan unchanged
- [ ] The redirect round and the manager-approval record and check are checked for the same refusal and fixed if affected
- [ ] Tests cover the container-side path after a host rename; the full suite is green; plugin version bumped (patch), libs regenerated, parity passes
- [ ] Skills (maestro-manager, worker guidance, maestro-architecture) describe the new behaviour; the done report gives host steps for a live check if the worker cannot run one

## Touched surfaces

- apps/maestro/src/core/epics.ts (review-verdict), shared-stamp.ts, possibly worker-runtime.ts (mounts) and plugin-entries; generated plugins/maestro/scripts/lib/*.cjs and .claude/scripts mirrors
- plugins/maestro/scripts/lib/maestro-tasks.cjs stamp twin (hand-written) if the stamp scheme changes
- plugins/maestro/.claude-plugin/plugin.json (version)
- plugins/maestro/skills/maestro-manager/SKILL.md, orchestrator worker guidance, .claude/skills/maestro-architecture
- tests under apps/maestro/test
- blocked by 219 (same epics.ts approval and verdict code, version, libs); overlaps 217 (worker-runtime.ts launcher) and 220/213/218/212 (version, libs): whoever merges second rebases and rebuilds

## Blocked by

- `219-the-user-s-answer-to-a-manager-s-approval-escalation-is-reliably-recorded-and-a-failure-to-record-it-is-visible.md`
