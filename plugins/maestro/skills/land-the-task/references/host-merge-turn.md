# A host worker's merge turn (`315`)

Read from `land-the-task`'s **The merge turn** when this session runs on the host (`MAESTRO_WORKER_RUNTIME`
is not `docker`), its task is in an epic, and the manager's merge-turn message arrives (or `merge-plan`
says the branch conflicts with the default branch). Names such as `<WT>` and `<STATUS>` are
`land-the-task`'s step 0 table.

**A host worker in an epic (`315`)** takes the same turn instead of a host rebase, the manager sending
it by `SendMessage`. Its sandbox cannot move `<BRANCH>`, so it lands in these steps:

1. Ask for the commit approval for `<BRANCH>`'s current commit. A host worker's approvals are always the user's: the manager escalates them and never approves them itself.
2. Detach HEAD at the branch's tip: `git -C <WT> switch --detach`.
3. Merge the handed commit, never rebase, with exactly `git -C <WT> merge <sha>`, alone in one Bash call: `<WT>` absolute, `<sha>` in full, no option but `--no-ff` or `--no-edit`. The landing gate accepts this one command under the commit approval; any other merge needs the merge approval. On a conflict, resolve it in `<WT>` and run `git commit` under the same approval (`git merge --continue` is refused). A conflict only in generated plugin libs or their mirrors is resolved with `pnpm --dir <WT> refresh:runtime`, run by the user as a `!` command, then the parity test.
4. A version bump, on the still-detached HEAD (before step 5: once HEAD is back on `<BRANCH>`, your sandbox cannot commit there): when the project requires one for your changed files and your version is not higher than the handed commit's (read it from the handed commit, never from this checkout's view of the default branch), add one commit with only the version change. After a conflict, set the version in the resolution instead, with no extra commit. That commit is not covered by the turn's approval: run the tests your change affects on the merge commit, then ask for a new commit approval for the merge commit, naming that run, and commit only once it is approved.
5. Move `<BRANCH>` to the last commit (the merge, or the version commit after it) with your worktree's advance-branch command (the `node .../maestro-advance-branch.cjs --task <NNN> --worktree <WT>` entry in `<WT>/.claude/settings.local.json`'s `sandbox.excludedCommands`), alone in its call. It only fast-forwards and puts HEAD back on `<BRANCH>`.
6. Run `<STATUS> tested "<TASK>" --base <sha>`, then ask for the merge approval for the new commit.

The host's `merge` of a host worker's task runs the verify command on the merged result unless the
green `tested` run covers the same code.
