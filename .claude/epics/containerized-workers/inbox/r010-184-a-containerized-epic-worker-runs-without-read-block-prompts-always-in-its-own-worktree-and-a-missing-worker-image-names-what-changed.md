# Report r010: 184-a-containerized-epic-worker-runs-without-read-block-prompts-always-in-its-own-worktree-and-a-missing-worker-image-names-what-changed.md

- Task: 184-a-containerized-epic-worker-runs-without-read-block-prompts-always-in-its-own-worktree-and-a-missing-worker-image-names-what-changed.md
- Written: 2026-11-19T20:29:27.405Z
- From session: containerized-workers-184

# Task 184 report

**Outcome:** done. All three fixes are committed on branch `task-184` as `dbfb146`, not merged or pushed.

## Verified on dbfb146

- `just lint` passes, `just typecheck` passes, `just test` passes (exit 0).
- `just verify` does NOT pass. It stops at `check` on one prettier warning in `apps/maestro/.claude/rules/use-just-commands.md`. That file is not in this commit and its last commit (937bf73) predates this task. Fixing it needs one `prettier --write` on that file, which is outside this task, so I left it.
- Parity test passes (44/44) after the user ran `pnpm refresh:runtime`.
- A few tests (`claude.test.ts`, `landing-guards-173-backup.test.ts`, `epics-cli.test.ts` watch) failed in some earlier full runs under load and passed alone. The final `just test` run on the commit was green.

## What changed

1. The container's claude starts with `--settings '{"permissions":{"blockReadsOutsideWorkingDirectories":false},"sandbox":{"enabled":false}}'` (`CONTAINER_SETTINGS_OVERRIDE`, added by `workerRunArgs`). Host launch commands are unchanged.
2. `maestro-task-status worktree` creates a worktree for a task whose `status.json` entry has an epic and for any run with `MAESTRO_WORKER_RUNTIME=docker`, even with no other claim. `freeform-check` does the same inside a container. Freeform host runs and non-epic host tasks keep the old rule.
3. The worker image records its tag inputs as the label `maestro.worker.inputs`. A missing image now names each input that differs from the project's newest labelled older image. An unlabelled or other-project image, or none at all, gets today's message.

Plugin version is 0.15.18. Libs are rebuilt, and the repo mirrors were refreshed by the user.

## NOT verified (needs a built worker image and Docker)

**(a) `--settings` outranking `settings.local.json` in the container.** Launch a worker with `node .claude/scripts/maestro-worker-runtime.cjs run --name t184 .claude/maestro-tasks/<NNN>-x.md`. In that claude, ask it to run `cd apps && ls test/core/*handoff* | sed -n 1,3p`. No "cannot be checked against the read block" prompt means it works. If a prompt appears, the override does not win. The fix must then also filter `permissions.blockReadsOutsideWorkingDirectories` out of the mounted `settings.local.json` (`filterSettingsLocal`).

**(b) git worktree add, commit and merge from inside the container** (`.git/config` and `.git/hooks` are read-only there). In the container run `node .claude/scripts/maestro-task-status.cjs worktree <NNN-file>.md`, then in the printed worktree path `git commit --allow-empty -m probe`. `merge` runs on the host, so only the add and the commit need the container. If a step fails, the error will name the path git could not write.

## Notes and suggestions

- Task 183 is blocked by 184 and rebases on it. Merge 184 first.
- A reviewer note: the image label stores all tag inputs, including marketplace sources. A source URL that embeds credentials would be printed in the missing-image message (truncated to 120 characters) and stored in the label. No token was seen in the inputs.
- `skills stamp` cannot write under `.claude/skills` from the sandbox (EROFS), so the scribe set the stamp metadata by hand. Consider allowing that write.
- Suggest a ticket to format `apps/maestro/.claude/rules/use-just-commands.md` so `just verify` is green again.

## Post-mortem

The first backend agent was lost when the user's PC closed, and a fresh one redid the work. No problems from the task itself. This run hit the old worktree rule (worked in the main checkout, as the unfixed rule dictates).
