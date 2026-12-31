# Delete and `postmortems.log`

`deleteTask` (`tasks.ts`) permanently removes a task file, from the `/maestro-tasks` route's "Delete task" button only. It is
**not** mirrored into `maestro-tasks.cjs`: nothing on the orchestrator side deletes a task file.

First it appends the file's `## Post-Mortem` section (written by the orchestrator's Step 5, possibly annotated by
`/maestro-post-mortem`) to `<project>/.claude/postmortems.log`, one entry per deleted task. That file is **committed**, since the
delete would otherwise erase the history. Trap: the install's gitignore manifest does not ignore it, but a project-wide `*.log`
rule does (this repo has one, so its log is untracked); add a `!` negation or the history is silently local.

`maestro-post-mortem-context.js`, on `UserPromptExpansion` and `PreToolUse`/`Skill` like `maestro-step0.js`, injects the active
task's `## Post-Mortem` section and a tail of `postmortems.log` before `/maestro-post-mortem` runs, so the skill never looks them up itself.

**Past fixes (`460`).** The hook's text stays as it is. Before a fix is proposed, the skill's `references/fix-placement.md` searches
every task file and the whole log for `**Fix:**` lines, plus the epic items decided `fix` or `task`. It is a plain `grep` in the guide,
so the `**Fix:**` form, the exact `none` that `runtime-instructions.ts` writes, and the field order of `post-mortem.json` are what it
relies on: change one and the search must follow. New Fix lines name the changed file first.

[Epic post-mortem items](epics.md#post-mortem-items-252) are a separate store: not in this log, not removed with a task, not read by this hook.
