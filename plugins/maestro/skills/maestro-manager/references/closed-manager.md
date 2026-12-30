# Opening another epic's closed manager

Read from **Other epics** in [other-epics.md](other-epics.md) only after you sent a `--needs-reply` note and the receiving epic's manager has no entry in `ListAgents`. A plain note never opens a manager: it waits in the inbox. `maestro-epic.cjs <args>` means `node "<manager skill dir>/../../scripts/maestro-epic.cjs" <args>`.

**Which action.** Run `maestro-epic.cjs open-policy <other-slug>`. It reads the project's
`open_closed_managers` (`ask` by default; an unknown value reads as `ask`) and `open_closed_managers_always`, both
edited on the desktop app's `/maestro` page:

| Setting | Action |
| --- | --- |
| `never` | Do nothing. The note waits for the manager's next resume. |
| `ask`, or the epic is not in the always-list | Ask the user (below). |
| `auto`, or the epic is in `open_closed_managers_always` | Open it without asking. |

**The question.** One `AskUserQuestion`, naming the epic and the note, with the options **Yes**, **Yes, always for that epic**
and **No**.

- **Yes**: open it this once.
- **Yes, always for that epic**: run `maestro-epic.cjs open-always <other-slug>`, then open it.
  Never edit `.claude/maestro.json` by hand.
- **No**: do nothing; the note waits.

The answer is a choice about opening a session. It is not an approval of any commit, merge or push, and nothing about the
approval rules changes.

**Opening it.** `maestro-epic.cjs open-manager <other-slug>` prints the launch directory (the main
checkout), a tab label and one command: `claude --resume <recorded session id> --autocompact 140k`, or, when the epic records no
session id, a fresh `claude -n <recorded name> --autocompact 140k '/maestro-manager <other-slug>'` (every manager compacts at 140k). It refuses when that manager is live. Then start it the way
**Spawning workers** ([spawning.md](spawning.md)) starts a worker, including its herdr checks: `herdr tab create --workspace "$HERDR_WORKSPACE_ID" --cwd <launch
directory> --label <tab label> --no-focus`, then `herdr pane run <pane id> "<command>"`. Without herdr, or not inside herdr, print the
command and the directory for the user to run. Do not add the pane to the other epic: that manager records itself. The opened manager resumes
normally and handles everything waiting in its inbox, not only your note. Do not message it until it appears in `ListAgents`.

**The channel flag.** With `manager_channels` on in `.claude/maestro.json` (the `/maestro` page's "Improve manager-worker
communication with channels"), `open-manager` appends `--dangerously-load-development-channels plugin:maestro@<marketplace>` to
that command, the marketplace read from the install, and prints a `Channels:` line. Run the command exactly as printed; never
add or drop the flag yourself, and never guess the marketplace. The flag always makes Claude Code show a confirmation dialog at
the start that cannot be skipped or saved: tell the user the opened manager waits at that dialog until they confirm it in its
tab. A `Channels:` line saying the marketplace is unknown means the command has no flag: say so in one line. With the setting
off the command is the unchanged one.
