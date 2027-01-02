# Where a fix goes

Read this only while choosing a fix for a problem that happened in a run, before you propose it. It picks the
place; it gives no permission to apply anything: the skill that sent you here says who approves. An epic worker
recording its post-mortem never reads it.

## 1. Start from the failure

Answer these first: **which agent or session needed to know what, at which step, and did it already have that
text?** Check what it really had (its prompt, loaded skills, templates, rules), don't assume.

- **It had the text and did not follow it:** more text is not the fix. Look for a check that runs by itself, or
  sharpen, move or replace that line.
- **The text exists but did not reach it:** fix how it is reached (a skill's description, where the skill is
  loaded, a path in the hand-off), not by writing it again elsewhere.
- **Nobody had it:** choose a place below.

## 2. Look for past fixes

Run both from the project's main checkout, also when you work in a task worktree. No output means no past fix.

```bash
grep -rsE --exclude-dir=.stamps '\*\*Fix:\*\*' .claude/maestro-tasks .claude/postmortems.log | grep -vE 'Fix:\*\* *none\.? *$' || true
```

```bash
grep -rsE -h -B5 -A2 '"status": "(fix|task)"' --include='post-mortem*.json' .claude/epics .claude/managed-tasks | grep -E '"(description|status|decision_note)"' | cut -c1-250 || true
```

The first covers task files and the log of deleted tasks; the second the managers' post-mortem items, archives
included. Any line of the second may be cut short: to read the full entry, search `.claude/epics` and
`.claude/managed-tasks` for a few words of its description. How to read them:

- Only a Fix line inside a `## Post-Mortem` section counts. Open the file of a line that looks related and read
  its whole entry. A Fix line that is exactly `none` says nothing was done (the search leaves it out).
- `none needed`, or `none` with a follow-up, is a decision, not an applied fix. Don't propose against it unless
  the problem came back.
- An item with status `fix` is a decision, and one with status `task` names a ticket. For both, check that the
  change is really there.

**When a problem comes back after a fix**, the proposal moves, strengthens or replaces that fix. Never add a
second one beside it.

## 3. Take the first place that works

Go down the list and stop at the first place that fits. In every place, editing an existing line comes before
adding one.

1. **Nothing.** It was a one-off, something already covers the next case of this kind (a test of only the bug just
   fixed does not), or a later step caught it at normal cost: the workflow worked as designed. An extra
   instruction needs evidence that the problem repeats or gets through.
2. **A check that runs by itself, or a project command:** a test, a lint rule, a script. A check must catch the
   next case of this kind, not only the bug just fixed; if that takes judgement, go on. A command is the place
   when an agent had no tool or no working way to do something: asking for the result in a template does not
   give it the means.
3. **One hand-off or report template.** One agent must check or say something on one route, or in its report.
4. **A skill loaded on demand.** Knowledge needed only when that area is touched.
5. **A skill always loaded for one agent, or that agent's prompt.** That agent needs it on every run, whatever
   the route; the same line in several of its templates belongs here.
6. **A rule limited to a folder.** Whoever edits those files needs it.
7. **A workflow step or route.** An added agent step costs a whole agent run each time.
8. **A rule or orchestrator text loaded everywhere.** Only when every agent needs it.

A workflow change comes earlier only when a step is missing, steps are in the wrong order, or a failure goes to
the wrong agent.

A fix can need two places when each does a different job: a command may need one line where the agent must use it
or report its result. Choose and justify each on its own.

## 4. Justify it in one line

Show each proposal with this line. If you cannot fill in every part, do not show the proposal.

> **Place:** <file or command>. **Read by:** <who, and when>. **Adds:** <lines or characters>. **Reach:** <this
> project only | the shipped plugin>. **Runner-up:** <place>, <why it lost>.

For "nothing", say why instead; no line is needed.

## 5. Traps

- A template or agent copied into the project no longer follows the plugin's version: later plugin improvements
  to it do not arrive. Say so when the fix makes the first copy.
- A plugin agent must be forked into the project before it can be edited.
- A task worktree sees only committed changes: a fix left uncommitted in the main checkout does not reach it.
- Orchestrator text between `Maestro:` markers is overwritten at the next update; project text goes outside them.
- The project's own files are the default. A general defect of Maestro is reported to its maintainers, not patched
  in the project, except in the repository that develops the plugin.

## 6. How to make the change

The team meeting's table of change kinds says how to edit each kind of place:
[apply-kinds.md](../../maestro-team-meeting/references/apply-kinds.md) (its `${CLAUDE_SKILL_DIR}` is the
`maestro-team-meeting` skill's folder). Below the table it covers a new rule, orchestrator text, and when to run
`/maestro-update` afterwards: read that part too. It does not cover these:

- **Command:** add it where the project keeps its commands (its task runner or package scripts), and name it in
  the one place whose reader must run it.
- **Test or lint rule:** add it to the project's existing suite or lint configuration, so the normal check runs
  it. See it fail on the old behaviour once.

Record the fix with the changed file first: `**Fix:** <file>: <what changed>` in a task file, and the same start in
an epic item's decision note.
