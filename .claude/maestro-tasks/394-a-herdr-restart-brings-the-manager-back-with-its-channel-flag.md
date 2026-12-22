# A herdr restart brings the manager back with its channel flag

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

After the PC rebooted, herdr restarted the manager session without --dangerously-load-development-channels, so the doorbell was off and the manager fell back to the sandboxed inbox watch, which then left the .git/config.lock placeholder that blocked a worktree step (p084). Checked: Maestro builds the full launch command with the flag but runs it once in the pane; nothing tells herdr, which resumes from the stored session id alone. A reading of herdr's binary suggests herdr accepts a resume command for a pane's agent (resume_argv); that is unverified, as is whether herdr's own session hook overwrites it on each start. Step 1: verify both with a probe under a throwaway HOME (.claude/rules/probes-use-throwaway-home.md) or hand the probe to the user. If herdr supports it and keeps it, give herdr the manager's full resume command whenever manager channels are on. If not, end with a note under .claude/maestro-tasks/notes/ holding the verified facts, the options, and the ticket text for the follow-up, and change no code. Also check on current main, after 388, whether the 30-minute fallback watch still leaves .git/config.lock and blocks a worktree step, and report yes or no with evidence. Plugin or app code and tests only if step 1 allows it; generated libs rebuilt, plugin.json patch bump by whoever merges.

## Acceptance criteria

- [ ] The report states, with probe evidence, whether herdr accepts a resume command for a pane and whether its own hook keeps it
- [ ] If supported: with manager channels on, a manager launched by Maestro in herdr comes back with the channel flag after a herdr restore (live check by the user recorded, or the report says it was not done); with channels off nothing changes in what herdr is told (test)
- [ ] If not supported: a note with the facts, the options and follow-up ticket text, and no code change
- [ ] The report says whether the fallback watch still leaves .git/config.lock after 388, with evidence

## Touched surfaces

- apps/maestro/src/core/epics.ts (manager launch) or its herdr helper, only if supported
- .claude/maestro-tasks/notes/ (if not supported)
- plugins/maestro/scripts/lib/*.cjs (generated), .claude/scripts mirrors, plugins/maestro/.claude-plugin/plugin.json (version; whoever merges bumps)
- parallel OK, merge order A then F, F rebases (same file)

## Blocked by

None — can start immediately
