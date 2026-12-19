# The refresh hand-off costs less: one shorter instruction to the worker, one combined request when several are waiting, and briefs are encouraged to stay around 2 KB

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Three wording changes, no code. (1) The containerized-worker refresh paragraph exists twice, in the orchestrator template and in land-the-task's landing step; keep the full copy in land-the-task step 5 (read at landing, just before the commit stop that needs it) and cut the template copy to one line: never run refresh:runtime in the container, land-the-task step 5 says how (user decision F15). Shorten the full copy to the exact command `pnpm --dir <absolute worktree> refresh:runtime` run on the host, never plain `pnpm refresh:runtime`, one clause of reason, wait for the reply that it ran, then re-run parity and the affected tests. `refreshRuntimeWords` in worker-runtime.ts has no caller and is left alone. (2) The manager skill: when refresh requests from several workers (pre-commit or merge-turn) are waiting at the same moment, the manager asks the user once with one `!` line joining each worktree's own `pnpm --dir <abs worktree> refresh:runtime` with `&&`, in merge-plan order, never naming the main checkout; it does not hold a worker to wait for siblings, and each worker still gets its own reply and re-runs its own parity tests. (3) The orchestrator template recommends, without enforcing, that the manager direction brief and the human-review brief stay around 2 KB, with detail left in the task file; no hook, check or test enforces a size. Includes the rendered orchestrator (via the host refresh), a plugin.json patch bump, and the user's commit approval (skill change).

## Acceptance criteria

- [ ] The worker's refresh instruction appears in full only in land-the-task step 5; the template keeps one line saying never run it in the container and pointing there; the kept copy still has the exact absolute --dir command, "never plain", "on the host", and the parity plus affected-tests re-run.
- [ ] The manager skill describes the combined request for refresh requests waiting at the same moment, in merge-plan order, never the main checkout, with no waiting for siblings and each worker's own reply and parity re-run.
- [ ] The word count of plugins/maestro/skills/maestro-manager/SKILL.md does not go up.
- [ ] The template recommends about 2 KB for the direction brief and the human-review brief, and nothing enforces it.
- [ ] worker-runtime.ts is unchanged.
- [ ] Tests that pin this wording still pass or change only where the rule they guard survives; parity test green after the host refresh:runtime; plugin.json patch bump; full verification green at the landing.

## Touched surfaces

- plugins/maestro/templates/maestro/SKILL.md (refresh paragraph, brief guidance)
- .claude/skills/maestro/SKILL.md (rendered, via refresh:runtime)
- plugins/maestro/skills/land-the-task/SKILL.md (landing step refresh paragraph)
- plugins/maestro/skills/maestro-manager/SKILL.md (merge section)
- plugins/maestro/.claude-plugin/plugin.json (version; whoever merges bumps)
- parallel OK; merge order A then C (manager SKILL.md); C merges main in its merge turn after A lands, re-applies its manager SKILL.md edits on top of A rewording, re-bumps plugin.json and has the host run refresh:runtime (never rebased)

## Blocked by

None — can start immediately

## Manager answers

The manager answered these questions of yours. They are settled: do not ask them again. An answer is never an approval.

### q034 (2026-12-19T15:57:11.113Z)

Question:

> Refresh request for task 372 (merge turn; the edits are final: merged 0ff3bc0a, re-trimmed the manager SKILL.md to 79533 chars and 12647 words, and plugin.json is at 0.16.133). Please ask the user to run this on the host:
>
> ! pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-372 refresh:runtime
>
> Needed because the container cannot write .claude/scripts or .claude/settings.json, and the rendered .claude/skills/maestro/SKILL.md is stale (parity, refresh-runtime-script and orchestrator-template-commands fail only on that). Once it has run, I re-run the parity test and the affected tests, commit the merge-turn fixes plus the rendered file (that commit needs its own approval), then run tested --base 0ff3bc0a.
> If unanswered I wait; I won't commit with a stale render.

Answer:

> The user ran pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-372 refresh:runtime on the host. Re-run the parity and affected tests and continue.
