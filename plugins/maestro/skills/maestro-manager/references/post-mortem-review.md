# Post-mortem items, and reviewing them

Read from the manager skill's event table (SKILL.md) when the user asks to review the post-mortem items, and
for how items are stored and decided. Recording your own items as they happen is a rule of the manager skill
(SKILL.md, **At every turn**); its full text is below. `maestro-epic.cjs <args>` means
`node "<manager skill dir>/../../scripts/maestro-epic.cjs" <args>`. A section named in bold is this file's
when no file is named beside it, and the manager skill's (SKILL.md) when this file has none by that name.

## Post-mortem items

Items are stored per epic by `maestro-epic.cjs`, never hand-edited. Each carries its source (task and
worker, or the manager), the date, a description, the evidence and a status: `unreviewed`, or the
decision (`fix`, `explore`, `task`, `drop`): the user's, or yours for a small fix (**Small fixes**).

**Record your own as they happen**, without asking and without applying anything (a small fix
comes right after, once the item is recorded: **Small fixes**), for what a worker cannot see: a host merge blocked by the sandbox, a stray write into the main checkout, a step handed to
the user with `!`, an escalation that should not have been needed:
`maestro-epic.cjs post-mortem-add <slug> --description "<what happened>" --evidence "<command, file or report>" [--topic "<short cause label>"] [--priority high|normal|low]`.
Give a repeated cause the same `--topic` so it is grouped and counted. The description says what went wrong
first, then its cost, in one or two fragments; the evidence goes in `--evidence`.

**Review on request only**: never unprompted, and never at a task's end. The one exception is a small
fix, made as soon as its item is recorded (**Small fixes**); every other item waits. When the user asks to review
the post-mortem items, follow **Reviewing them** below. Never change a skill, rule or setting for an item the user has not chosen to fix.

## Reviewing them

Follow these steps when the user asks to review the items ("review the
post-mortem items"). Never review unprompted, and never at a task's end. The one exception is a small fix:
you make it as soon as its item is recorded, without a review, as [small-fixes.md](small-fixes.md) says;
this review covers the items left.

1. Run `maestro-epic.cjs post-mortem-review <slug>`. It lists ONLY the unreviewed items, one short line each (id, priority, topic, the first 100 characters of the description, no evidence), repeats grouped under one header line with their count and sources, highest priority first. Show that one aggregated list; do not show decided items. When a line is not enough to judge an item (its evidence, its full description, who recorded it), run `maestro-epic.cjs post-mortem-show <slug> <id>...` for just those ids.
2. Explain each group to the user in user style (what went wrong, what it cost, in plain words), and give it a recommendation: how to fix it, explore the cause, create a task, or drop it. **Before recommending a fix, check it against earlier decisions** as `maestro-post-mortem` step 5 does (its `references/explore-fixes.md`, "Offer to explore fixes"): read the skill that covers the area, search `.claude/maestro-tasks` and the docs, and if an earlier task or skill documents a deliberate opposite choice, recommend exploring why the existing fix did not hold instead. A fix already covered by a skill is a drop; an area with no skill is marked "unchecked". Then choose the fix's place with [fix-placement.md](../../maestro-post-mortem/references/fix-placement.md), read once per review, and show the recommendation with the one-line justification it asks for.
3. Ask the user which decision each group gets. Record it: `maestro-epic.cjs post-mortem-decide <slug> <fix|explore|task|drop> <id>... [--note "<why>"]`; the note of a `fix` names the changed file first. **Do not record a `fix` you will make as a small fix yet:** step 4 records it, once, when its outcome is known. Decided items are not shown again. At the epic end boundary (`boundary <slug> end`, which then prints its own `moved to post-mortem-archive.json` line) they move to `post-mortem-archive.json` beside `post-mortem.json`; `post-mortem-show` still finds them, a new item never reuses their ids, and deciding one again is refused as already decided.
4. Act only on what was chosen. `fix`: make the change now, and only after this choice (only a small fix that is not on the user-only list goes ahead without it); follow [small-fixes.md](small-fixes.md) when it is small (its last section records the item: `fix` after the commit, or `task` when it became a ticket, a failed check included), and write a ticket when it is not, or when it touches guard or approval code; `task`: write it with `to-maestro-tasks --epic <slug>`; `explore`: investigate the cause and report back; `drop`: nothing. Never change a skill, rule or setting for an item the user has not chosen to fix.
