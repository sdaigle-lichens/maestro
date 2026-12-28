# Tests a sandboxed run skips

Read from `land-the-task` (step 6) when the project's instructions list tests its sandboxed verification skips, or the run prints such a count. Names such as `<WT>`, `<STATUS>` and `<EPIC>` are its step 0 table.

Some tests cannot run inside Claude Code's sandbox; a project may skip them there and count them at the
end of the run. A green run with such skips is not a complete one.

When the project's instructions (its `CLAUDE.md` or `.claude/rules/`) list the paths those tests cover
and give a line that runs them outside the sandbox, and the branch changes one of those paths
(`git -C <WT> diff --name-only <base> HEAD`, `<base>` being step 6's): give the user that line, exactly
as written there, to run with `!`, before the merge question. Say in the report whether it ran and how
it ended. When the branch changes none of them, say so in the report instead; the line is not needed.
