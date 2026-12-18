# Reviewing the post-mortem items

Read from the manager skill's **Post-mortem items** when the user asks to review them ("review the
post-mortem items"). Never review unprompted, and never at a task's end. `maestro-epic.cjs <args>` means
`node "<manager skill dir>/../../scripts/maestro-epic.cjs" <args>`.

1. Run `maestro-epic.cjs post-mortem-review <slug>`. It lists ONLY the unreviewed items, repeats grouped and counted, highest priority first. Show that one aggregated list; do not show decided items.
2. Give each group a recommendation: how to fix it, explore the cause, create a task, or drop it. **Before recommending a fix, check it against earlier decisions** as `maestro-post-mortem` step 5 does: read the skill that covers the area, search `.claude/maestro-tasks` and the docs, and if an earlier task or skill documents a deliberate opposite choice, recommend exploring why the existing fix did not hold instead. A fix already covered by a skill is a drop; an area with no skill is marked "unchecked".
3. Ask the user which decision each group gets. Record it: `maestro-epic.cjs post-mortem-decide <slug> <fix|explore|task|drop> <id>... [--note "<why>"]`. Decided items are not shown again.
4. Act only on what was chosen. `fix`: make the change to the skill, rule or setting now, and only after this choice; `task`: write it with `to-maestro-tasks --epic <slug>`; `explore`: investigate the cause and report back; `drop`: nothing. Never change a skill, rule or setting for an item the user has not chosen to fix.
