# Host worker worktree: the prepare step's branches

Read from **Spawning workers** step 4.0 ([spawning.md](spawning.md)), when the prepare command's output is not
clean, a host worker's commit fails on its branch ref, or the user asks what the grant contains. The
rules of step 4.0 still apply: run the prepare command exactly as printed, alone in its call; a line
starting `! ` is the user's to run, never yours.

## Not ready, not copied

If it prints `NOT ready` or `NOT copied`, do not launch; tell the user (a re-run prints `NOT copied` again
until its cause is fixed). In an ignored-mode project the prepare step and a launch from the worktree it
names are the only way to start a host worker. A link in the copied `.claude` files that points into the
main checkout is re-pointed at the worktree, so a worker's edits stay in its worktree. A link in the
worktree that prepare did not place itself makes it print NOT ready and name the path (a `.git`
re-pointed elsewhere is refused, with the `git worktree repair` hint).

## The worktree cannot be created (`! git ... worktree add ...`)

When the sandbox can't create the worktree it prints the exact `! git ... worktree add ...` command (a
project without the `worker-worktree` exclusion; `/maestro-update` adds it and is the lasting fix): hand
it to the user, record nothing for that task, and launch only after the user says it ran and you have run
the prepare command again (which finds the worktree and writes the grant). Never run the `!` command
yourself or launch before it.

## No installed dependencies (`STOP:`)

A prepared worktree with no installed dependencies gets a `STOP:` notice; install before you launch.
Usually the notice names a `!` command: relay it to the user. When the project opts in with
`GUARDRAILS_PNPM_STORE`, it names one sandboxed pnpm command instead: run it yourself, exactly as
printed, once, alone in the call, but only when your own sandbox can write the task worktree (the sibling
folder `<repo>-task-NNN`); otherwise relay the `!` command the notice names. A non-zero exit means not
installed, even if the `STOP:` is gone: do not retry, relay the `!` command. On macOS, an
ERR_PNPM_INVALID_NODE_VERSION naming two node versions on two lines is a known cause the notice names (a
node folder on the session's PATH the sandbox can run but not read): the `!` install is expected there,
and you tell the user the lasting fix the notice names. Then run the prepare command again to confirm no
`STOP:` remains. Never install in any way the notice does not name.

## What the grant holds

The command names the installed plugin's copy, pinned to this project with `--project`; a `! ` line
means no protected plugin copy, or the project's exclusions are not applied yet. It writes into the
worktree's `.claude/settings.local.json` `sandbox.filesystem.allowWrite` (the worktree's git directory,
the shared objects folder, the branch ref and its lock, the branch's reflog) and `denyWrite` (the
worktree's `config.worktree`, `gitdir` and `commondir`), after first seeding that file from the main
checkout's local settings (keys it lacks, such as the channel Edit rule, are copied). It only reads the
main checkout's settings, never writes them, and prints the names it wrote. The exclusion names the
installed plugin's script by absolute path, written only when no folder a sandboxed session can write
holds it, so a file planted in a worktree never runs unsandboxed; prepare never installs anything.

On every platform the grant also adds `denyWrite` on the worktree's `.git` file and `.claude/scripts`,
`permissions.deny` `Edit(/.claude/scripts/**)`, and the `sandbox.excludedCommands` entry
`node <installed plugin>/scripts/maestro-advance-branch.cjs --task NNN --worktree <worktree>` (absolute).
The path names the plugin version: after a plugin update, run the prepare command again.

## `advance-branch NOT granted`

The helper runs from the installed plugin, never from a folder the worker can write or rename, and the
entry is written only when no such folder holds it; otherwise the output says `advance-branch NOT
granted` and why. Those folders include what your user settings files (`~/.claude/settings*.json`, and
under `CLAUDE_CONFIG_DIR`) allow, which the sandbox hides: run sandboxed, the prepare step treats a user
settings file it cannot see as unknown, never as absent, unless the main checkout's
`.claude/settings.local.json` lets the sandbox read it (`maestro-sandbox-allow.cjs --user-settings`).
While one is hidden it grants no helper, naming the files and both remedies: hand the user the printed
`! ... --apply --user-settings` command (it makes any `env` block in those files readable to every
sandboxed command, host workers included), or the printed `!` prepare command to run on the host. Never
run either yourself; after the first, run the prepare command again; after the second, continue from the
user's run. Only settings files are read: a worker started by hand with `--add-dir`, or given
`/add-dir` mid-session, is not detected.

## A commit that cannot move the branch

A worker whose commit fails because its branch ref cannot be updated (Linux bubblewrap, for example
`couldn't set 'refs/heads/task-NNN'`, or `Read-only file system` on `refs/heads/task-NNN.lock`) commits on
a detached HEAD, then runs the advance-branch command as its own call, which moves only branch
`task-NNN`, fast-forward only (`218`). A rebase inside the sandbox still cannot move the branch, so a host
worker in an epic brings the default branch in through its merge turn (**The merge turn** in
[merging.md](merging.md)): it merges on a detached HEAD, then runs that command, which moves the branch to the merge commit
as a fast-forward (`315`).
