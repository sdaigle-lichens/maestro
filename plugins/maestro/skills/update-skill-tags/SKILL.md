---
name: update-skill-tags
disable-model-invocation: true
description: "Adds missing descriptions and project-tag / agent-type classifications to the project's own .claude/skills and re-validates existing ones, from each skill's description only. Use when the user clicks Update skill tags on the Maestro app's /skills page."
---

# Update Skill Tags

Started only by `/maestro:update-skill-tags`, which the **Update skill tags** button on the Maestro
app's `/skills` page sends into this session pane, with a table of the project's own skills — id,
current description, current project tags, current agent types — as its arguments. That table is
the whole input. Run with no table (typed by hand), say the button is the way in and stop. Never
`Read` a skill's own `SKILL.md` body to "double check": working from the table keeps this
session's context small.

## Two independent dimensions

Each skill is classified on two axes, matched against a seeded agent INSTANCE's attributes to decide
whether the skill routes to it:

- **Project tags** — which kind of project it applies to: exactly the live catalog the prompt
  states (the project's Project Tags list) plus the literal value `global`.
- **Agent types** — which kind of agent it applies to: `developer`, `planner`, `reviewer`,
  `annotator`, `tester`, plus the literal value `global`.

`global` means "matches regardless of that dimension": use it only when the skill genuinely applies
to every project, or every agent type — never as the default for an unclear case. A skill can carry
more than one value per dimension.

## Per row (exactly one case applies)

Work through the whole table before writing anything.

1. **No description.** Propose a one-line description from the skill's id/name alone —
   `db-migrations` reads as "run and manage database migrations," `create-widget` as "scaffold a
   new widget." If the id gives no usable signal (`misc`, `x`), say so and skip the row rather than
   inventing one.
2. **A description, no project tags / agent types.** Propose values for BOTH dimensions from the
   description text alone, each from exactly the set named in the prompt and nothing outside it.
3. **Already tagged.** Re-derive both dimensions the same way and compare with what is stored. Flag
   the row only if they differ; an already-correct row gets no line in the table you present.

## Present, then confirm

Show the full proposed table — id, description (existing or proposed), project tags and agent types
(each existing, proposed, or changed) — and ask the user to confirm before writing anything. A short
prose question is enough; use `AskUserQuestion` only for a genuine either/or (e.g. a skill that
plausibly fits two different single values on one dimension).

## Applying what's confirmed

- **Descriptions** are a file edit: `Edit` the `description:` frontmatter line of
  `<skill's directory>/SKILL.md` (the session's announced write scope covers `.claude/skills/`).
  Touch only that line, never the rest of the frontmatter or the body.
- **Tags** live in the app's global store, which no tool here can write. Instead, as the **very
  last thing** in your final message (after the user has confirmed), emit exactly one fenced block,
  with nothing executable after it:

  ````
  ```update-skill-tags
  {"my-skill": {"projectTags": ["backend"], "agentTypes": ["developer", "tester"]}, "other-skill": {"projectTags": [], "agentTypes": []}}
  ```
  ````

  Include every skill whose tags you set or change, with BOTH dimensions on every row (an empty
  array clears that dimension; omitting a dimension fails to parse and nothing in the block is
  applied). Leave out untouched rows. The app applies the block itself: you get no tool result, but
  a short notice naming what was applied appears in the transcript right after.

## Limits

No shell, no subagents, no reading a skill's body. A write outside `.claude/skills/` is not
forbidden — it pauses and asks the user, like any pane session — but this task should need none.
