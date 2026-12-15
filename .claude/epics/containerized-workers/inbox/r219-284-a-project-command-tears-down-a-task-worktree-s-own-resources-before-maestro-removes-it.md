# Report r219: 284-a-project-command-tears-down-a-task-worktree-s-own-resources-before-maestro-removes-it.md

- Task: 284-a-project-command-tears-down-a-task-worktree-s-own-resources-before-maestro-removes-it.md
- Written: 2026-12-15T14:01:40.851Z
- From session: containerized-workers-284

# Done report: task 284

**Outcome:** done and committed on `task-284` as c2d74046fbcdbcfa907e1bbb13a15085f85587c7 (28 files). Not merged. Ready for its merge turn.

## Verified

- On the same content just before the commit: type check, and 490 tests in 16 files (parity, teardown, and the files that name land-the-task), all passing, as reported by the backend agent.
- Before the last wording-only edit: 322 parity, merge, landing and teardown tests, all passing.
- full verification left to the landing.

## Deviations, both accepted in your verdict m061

1. With a teardown set, a Docker branch that changes a justfile, Makefile, `package.json`, compose file or a path the command names needs the user's answer before its merge.
2. In a container, the worktree and branch are kept and three host commands are printed.

## Findings

- `git branch -d`: with `.git/config.lock` held, or the config at mode 0444, git deletes the ref and exits 0, so part (b) needed no code change. With the whole `.git` folder at mode 0555 it exits 1 and the ref stays.
- The first review failed: the host-run check missed files named through `{path}`, `$PWD`, `$MAESTRO_WORKTREE_PATH` or an absolute path. Fixed, and the second review passed.
- Accepted limits of that check, documented in land-the-task: a file reached only through another file, a path the program builds itself, a program given only the folder, a search that runs what it finds, a bare variable or glob, and the default file of an unlisted tool. It can also ask when not needed.

## Not verified

A `.git/config` that is a read-only bind mount; a tracked change hidden by git index settings; macOS. The `finish-worker` order after the service removal was checked by reading only.

## For the merge turn

- `main` is at plugin 0.16.84 and this branch carries 0.16.83, so it needs a new version number.
- Conflicts are likely in the version files, the generated lib and its mirrors, `landing.ts` (213), and the internal skills with their `scribe-output` files.
- The libs need a rebuild and the user one more `pnpm --dir /home/superadmin/gits/maestro-task-284 refresh:runtime`.
- Version stamps are still to do for task-queue, workers-and-landing, guard-design, maestro-architecture, maestro-config-model and plugin-libs-parity.

## Approval check problem

Post-mortem items: p009, p010, p011. An addition to p010: this worktree's `maestro-epic.cjs` differs from the shipped one, so the guard refuses the only form of `approval-check` that is excluded from the sandbox. The main checkout's copy is accepted but printed `missing` although the user's answer was recorded; run by the user outside the sandbox, it printed APPROVED. The likely cause is that the sandbox hides the approvals folder. The merge stop will probably need the user to run the check again.

## Suggested tickets, not queued

1. Let a host worker whose task changes `maestro-epic.cjs` run `approval-check`.
2. Add `Rakefile`, `mise.toml` and `tasks.py` to the host-run check.
3. Test the two unverified git cases above.
4. `worker-services-lifecycle-287.test.ts` reads git history and would fail in a shallow clone.
