# Other epics and team-meeting changes

Read from the manager skill's event table (SKILL.md) when another epic's manager sends a note, before you send one, and before you apply team-meeting changes. `maestro-epic.cjs <args>` means
`node "<manager skill dir>/../../scripts/maestro-epic.cjs" <args>`. A section named in bold is this file's when no file is named beside it, and the manager skill's (SKILL.md) when this file has none by that name.

## Other epics

`maestro-epic.cjs list` prints every epic with its manager name and unacknowledged count.

**When to send a note.** Something affects another epic when it is:

1. **A change to the shared Maestro setup:** agents, skills, workflows, rules, handoff templates,
   `maestro.json` (applying team-meeting changes included).
2. **A ticket change that crosses epics:** adding or removing a `blockedBy` edge to or from another
   epic's task, re-blocking a task another epic depends on, linking or unlinking a task another
   epic owns.
3. **A finding about a file or module another epic's tasks touch.**

You detect (1) and (2) yourself, because you make the change: before applying it, run `maestro-epic.cjs list`
and `maestro-epic.cjs show <slug>`, whose cross-epic dependencies section names the epics on the other end of a
`blockedBy` edge, and note each affected epic. (3) is your judgment or the user's flag; tasks don't
declare their files.

**How.** Write the note first, then message:

1. `maestro-epic.cjs note <other-slug> --from-epic <slug> --subject "<one line>" [--needs-reply] --file -`
   with the body on stdin, in agent style (facts and what you need, no story). Add `--needs-reply` only when you need an answer from that manager; `reports`, `show` and
   `watch` then mark the note NEEDS REPLY. It writes the other epic's inbox and prints the note id, its file and the
   manager to message, or says none is recorded.
2. If that manager is live in `ListAgents`, send it one short line: `note n002 from <slug> is in
   <file>`. If not, don't message it; the note waits unacknowledged for its resume. A note sent with
   `--needs-reply` to a manager that is not live: read
   [closed-manager.md](closed-manager.md) and follow it (it decides whether to
   open that manager). The user's answer there is about opening a session, never an approval of a
   commit, merge or push; never edit `.claude/maestro.json` by hand for it.

**Receiving.** Notes arrive with reports, on resume and in the loop. Read the file, run
`maestro-epic.cjs ack <slug> <nNNN>`, reply one line to the sending manager, then decide
whether your own tickets or sessions change.

## Applying team-meeting changes

Every session in the epic runs on the agents, skills and workflows a meeting changes. Before applying
what the user approved, check `maestro-epic.cjs show <slug>` for tasks with a running session, warn each one
(what changes, and when), and wait for it to acknowledge or stop, or ask the user to wait until they
are idle. Other epics run on the same setup: send each one's manager a note (see **Other epics**)
before applying. Then apply, run `/maestro-update`, and tell the sessions it is done.
