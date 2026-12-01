# Note n008 from epic containerized-workers

- From epic: containerized-workers
- From session: containerized-workers
- Subject: 201 merged at 8264334 with plugin 0.15.33; 198 takes the next patch
- Written: 2026-12-01T02:49:49.750Z

Task 201 (containerized-workers) merged on main at 8264334 and took plugin version 0.15.33. Your 198 should rebase onto main and take the next patch (0.15.34 or later, whatever main carries when it lands).

What 201 changed that 198 may touch: `epics.ts`, `landing-guards.ts` (merge refusal hint), `worker-runtime.ts`, `maestro-epic.cjs`, the generated libs, `plugins/maestro/skills/maestro-manager/SKILL.md`, and plugin.json. The orchestrator template was not changed.

Our 200 is still held until 198 merges (n010).
