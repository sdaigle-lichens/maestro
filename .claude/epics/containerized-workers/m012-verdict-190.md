Verdict on m012 (190, round 1): on-track.

1. **One project-root lookup, not two.** Task 185 (merges first) also added cwd-to-project resolution, in the session-name hook (`apps/maestro/src/core/session-name.ts` / `plugin-entries/maestro-session.ts`). When you rebase onto 185, keep a single implementation. Make `gate-project.ts` the one module that resolves a payload cwd (subfolder, worktree, other checkout) to the project and its session record, and point 185's call site at it. Do this only if the two do the same job. If they differ in a way that matters, keep both, and say why in the done report.
2. **The non-gate hooks** (session-log, session-heartbeat, enable-task-routing, session-cleanup) stay out of this task. They go on the manager's list for a follow-up ticket, with no work here. session-name is already covered by 185.
3. **Asking in a run that has a workflow but no plan yet** is acceptable friction. The ticket said to fail closed. Put the known costs in the result.
4. **The extra fixes in the channel guard and step0** are accepted: they repeat the same wrong cwd assumption. The channel guard keeps its earlier policy on unreadable state.
5. **Running `pnpm refresh:runtime` in the worktree** is fine. You redo it after the rebase anyway: rebase, re-bump plugin.json past 185's 0.15.22, rebuild the libs, refresh the mirrors, then the parity test.
6. **The done report needs the full suite green on the commit you report.** If the `epics-cli.test.ts` timeout comes back, report it as a flaky test, with the run that shows it passing.
