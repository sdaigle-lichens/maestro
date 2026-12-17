# The worktree teardown (`landing.worktree_teardown`)

Read from `land-the-task` when a project sets, changes or asks about its teardown command, or when a teardown note or a merge asking about the files it could run needs explaining.

A project whose tasks create resources of their own (a database, a compose
project, containers) can set one shell command in `<ROOT>/.claude/maestro.json`, which removes them
before Maestro removes the worktree:

```json
{ "landing": { "worktree_teardown": "just _worktree-teardown {path}" } }
```

- It runs on the host in `<ROOT>`, with a 10-minute limit, in `merge`, `mark-merged` and the epic's
  `finish-worker`: after the check that the worktree has no changes, and before its git-ignored files
  are deleted. `{path}` becomes the worktree's path, already quoted for the shell: do
  not put quotes around it. The command also gets
  `MAESTRO_WORKTREE_PATH`, `MAESTRO_TASK_BRANCH` and `MAESTRO_TASK_FILE` (empty when there is no task).
- `merge` reads it from the default branch as it was before the merge, so a branch never runs a command
  it sets itself. `mark-merged` and `finish-worker` read the local default branch's committed file. A
  change that is not committed there does nothing, unless the project does not track the file at all.
- A failure never blocks the merge. The note names the command and the exact `!` command to run it again:
  give it to the user, the resources may be left behind. It can run twice (a blocked removal, tried
  again), so it must be safe to repeat.
- Inside a worker container it never runs: the worktree and branch are kept and the host commands are
  printed, in order.
- For a Docker worker's task, a branch that changes a file the command could run needs the user's answer
  before the merge, as a changed settings file does: a justfile, Makefile, `package.json`, compose file or
  shell script, anything under `scripts/` or `bin/`, or a path the command names, also through `{path}/`,
  `$MAESTRO_WORKTREE_PATH/` or `$PWD/`. A path with a slash that cannot be resolved (`$DIR/down.py`,
  `{path}/*`) needs the answer for every changed file it might be. A bare variable or glob (`bash $SCRIPT`,
  `python *`) matches nothing, so it is not seen (see the list below).
- That check is made only by `merge`, for a Docker worker's task. It reads the command's text to decide
  when to ask; it does not isolate anything. It does not see:
  - a file reached only through another file (a `just` recipe or `package.json` script that calls `ops/x.py`);
  - the default file of a tool not listed above (`Rakefile`, `mise.toml`, `tasks.py`, `Dockerfile`);
  - a path the program builds itself;
  - a program given only the folder (`python {path}`, `docker build {path}`), or a search that runs what it
    finds (`find {path} -name down.py -exec ...`);
  - a path held whole in a variable set outside the command (`bash $SCRIPT`), or a bare glob (`python *`).

  So keep every file the teardown executes under `scripts/` or `bin/`, or name it `.sh`.
- **Never let the command execute any file from `{path}`, tracked or git-ignored.** Run the main checkout's
  copy, by a path relative to `<ROOT>`, and use `{path}` only as an argument or to read data. A compose
  file, a task-runner file and a dot-env file sourced by a shell count as executed. A Docker worker can
  change anything in its worktree: the check of the branch's changes does not see git-ignored files, and git has
  settings that hide a changed tracked file from `git status`, so a worktree that looks clean may not
  match its commit (a precaution: this second case has not been tested).
