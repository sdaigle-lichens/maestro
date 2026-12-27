Read from the manager skill's event table (SKILL.md) when `boundary <slug> start` or `boundary <slug> end` prints skills to run, or the user asks to run a boundary again. `maestro-epic.cjs <args>` means
`node "<manager skill dir>/../../scripts/maestro-epic.cjs" <args>`. A section named in bold is this file's when no file is named beside it, and the manager skill's (SKILL.md) when this file has none by that name.

## Epic boundaries

A project can configure skills to run once at the start of an epic and once at its end. One command
decides whether the step is due, whether it already ran, and its scope; never work those out yourself
or edit `state.json` to change them.

- **Start:** `maestro-epic.cjs boundary <slug> start`
- **End:** `maestro-epic.cjs boundary <slug> end`

It prints one line: nothing to run, not due with the reason, already ran, or the skills to run with a
scope file and its path count. Only the last asks anything of you, and that run is already claimed, so
it will not be offered again:

1. **Run the listed skills in order, in your own context**, giving each the absolute path of the scope
   file (one path per line, relative to the git root, or the project root outside git). If the scope
   holds 0 paths, skip the skills and say so.
2. **Save each skill's output beside the scope file**, as `<skill id>.md`, with any `:` in the skill id
   written as `-`.
3. **Show the outputs to the user as a backlog to triage.** Nothing in them becomes a task or a
   hand-back to a worker unless the user says so.

Pass `--force` only when the user asks. It re-runs a boundary that already ran or was interrupted, and is
the only way to run the end skills again after tasks are added to a finished epic. It cannot start a
boundary that was never due.
