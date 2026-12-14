# 304 — manager review brief (round 1)

## Goal

Give the maestro-manager skill a rule for a `blocked` verdict that a worker sends as an ordinary inbox report, as task 225's orchestrator now tells workers in an epic with a manager. Also stop the loop's done-report rule from asking a blocked worker for a commit and results.

## Deviations

None. The ticket said "the exact wording 225 lands with". That wording is in the orchestrator template `plugins/maestro/templates/maestro/SKILL.md` (the `blocked` bullet of Step 3), not in `plugins/maestro/skills/maestro/`. The new rule was checked against it.

## Decisions

- A new section `## A worker's blocked report` sits just before `## A worker's question`. Its steps: answer (rerun / host step / exact user step; never task work; never approval; `!` steps point to **Post-mortem items** without restating it), tell the worker by name (host: `SendMessage`; Docker: pane, pointing to **Replying to a containerized worker**; resume once the user confirms), and `ack` only after that.
- It recognises the report by content (blocked agent, what it needs and why, no commit or verification line). No prefix is added.
- The Loop's step 1 now says the done-report requirement does not apply to a blocked report and points to the new section.
- The question section, including its `blocked` sentence, is unchanged.

## Touches

- plugins/maestro/skills/maestro-manager/SKILL.md (new section, plus a sentence in The loop step 1)
- plugins/maestro/.claude-plugin/plugin.json (0.16.76 → 0.16.77, patch only)

## Sibling impact

- 300 and 234 (both bump plugin.json), and 235 (no epic, also edits the manager skill): whoever merges second rebases and takes the next patch, as the ticket's touched surfaces record.
- No `.claude/` mirror exists, so no refresh:runtime is needed.

## Questions

None.
