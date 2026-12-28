# The worktree teardown (`landing.worktree_teardown`)

Read when a project sets, changes or asks about its teardown command, or a teardown note, or a merge asking about files it could run, needs explaining.

When the project sets `landing.worktree_teardown` in `<ROOT>/.claude/maestro.json`, `merge`,
`mark-merged` and the epic's `finish-worker` run it before removing the worktree; inside a worker
container it never runs (the worktree and branch are kept and the host commands printed, in order). A
failure never blocks the merge: give the user the exact `!` rerun command the note names (resources
may be left behind).

One shell command in `<ROOT>/.claude/maestro.json` that removes a task's own resources (a database, a compose project, containers) before Maestro removes the worktree:

```json
{ "landing": { "worktree_teardown": "just _worktree-teardown {path}" } }
```

- **When:** on the host in `<ROOT>`, 10-minute limit, in `merge`, `mark-merged` and the epic's `finish-worker`, after the check that the worktree has no changes and before its git-ignored files are deleted. Never inside a worker container: there the worktree and branch are kept and the host commands are printed, in order.
- **Input:** `{path}` becomes the worktree's path, already shell-quoted (add no quotes). Env: `MAESTRO_WORKTREE_PATH`, `MAESTRO_TASK_BRANCH`, `MAESTRO_TASK_FILE` (empty with no task).
- **Where it is read:** `merge` reads the default branch as it was before the merge, so a branch never runs a command it sets itself. `mark-merged` and `finish-worker` read the local default branch's committed file; an uncommitted change does nothing, unless the file is not tracked at all.
- **Failure never blocks the merge.** The note names the command and the exact `!` command to rerun it: give it to the user (resources may be left behind). It can run twice (a blocked removal retried), so it must be safe to repeat.
- **Docker worker's task, `merge` only:** a branch changing a file the command could run needs the user's answer before the merge, like a changed settings file: a justfile, Makefile, `package.json`, compose file or shell script, anything under `scripts/` or `bin/`, or a path the command names (also via `{path}/`, `$MAESTRO_WORKTREE_PATH/` or `$PWD/`). An unresolvable path with a slash (`$DIR/down.py`, `{path}/*`) needs the answer for every changed file it might be. The check only reads the command's text; it isolates nothing. It does not see:
  - a file reached through another file (a `just` recipe or `package.json` script calling `ops/x.py`);
  - the default file of an unlisted tool (`Rakefile`, `mise.toml`, `tasks.py`, `Dockerfile`);
  - a path the program builds itself;
  - a program given only the folder (`python {path}`, `docker build {path}`), or a search that runs what it finds (`find {path} -name down.py -exec ...`);
  - a path held whole in a variable set outside the command (`bash $SCRIPT`), or a bare glob (`python *`).

  So keep every file the teardown executes under `scripts/` or `bin/`, or name it `.sh`.
- **Never let the command execute any file from `{path}`, tracked or git-ignored.** Run the main checkout's copy by a path relative to `<ROOT>`; use `{path}` only as an argument or to read data. A compose file, a task-runner file and a dot-env file sourced by a shell count as executed. A Docker worker can change anything in its worktree: the branch check does not see git-ignored files, and git settings can hide a changed tracked file from `git status`, so a clean-looking worktree may not match its commit (a precaution: this second case is untested).
