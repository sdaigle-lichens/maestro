# Exploring fixes (step 5 of a user-run retro)

Read this only in a user-run retro (the user asked for `/maestro-post-mortem`), after step 4's list is shown. An epic worker's orchestrator Step 5 never reads it: a worker runs steps 2 to 4 only and applies no fix. The manager's post-mortem review applies the same fix check (the three bullets under "Offer to explore fixes") from `maestro-manager`'s `references/post-mortem-review.md`.

## Offer to explore fixes

Ask the user which snags they want to address; don't fix unprompted. For each one they pick, **check the fix before proposing it**: a fix drawn from the digest alone can undo a deliberate choice or add something that already exists.
- Read the skill that covers the affected area (under `.claude/skills`), and search the earlier task files (under `.claude/maestro-tasks`) and the project's docs for the behaviour. If an earlier task or a skill documents a deliberate opposite choice, say so and propose finding out why the existing fix did not hold instead of reversing that decision.
- Ask whether the project's own skills or the runtime already handle the behaviour the fix would add. If so, drop the proposal and report it as "already covered by <skill>".
- If the project has no skill for the area, mark the proposal "unchecked" rather than presenting it as verified.

Then pick a concrete remediation mapped to the right Maestro lever and **apply it once they confirm**. If the snag matches a bullet in the active task's `## Post-Mortem` section, also update that bullet's `Fix:` line in place to describe what you applied, so a later run (or `postmortems.log`, once the ticket is deleted) shows whether the fix held.
- tighten a subagent's prompt, or its handoff payload template at `.claude/handoffs/<sender>/<receiver>.md`
  (the project's own copy — editing it detaches it from the global default, which is what you want here)
- add or adjust a skill/rule mapping — edit it on the Maestro desktop app's canvas (`apps/maestro`, which renders and applies on save), or hand-edit `.claude/maestro.json` and run `/maestro-update`
- make a skill agents *should* be using actually usable: give it proper frontmatter (`name` + a `description` that names the files/logic it covers); a skill with no/weak description never gets loaded, so the agent reverse-engineers from source instead
- retune where a skill lives: move it between an instance's `loaded_skills` (auto-load up front) and `referenced_skills` (load on demand) in `.claude/maestro.json` (then `/maestro-update`) when it was loaded too eagerly (context tax on unrelated tasks) or not eagerly enough (agent dove into source first)
- adjust the orchestrator's prose in `.claude/skills/maestro/SKILL.md`
- fix a workflow edge or a condition label that misrouted a handoff
- wrong or missing workflow (none matched the request, or the matched one has the wrong steps/routing for this kind of work): run `/create-workflow` to add one, or `/update-workflow` to change an existing one
- or a plain process fix (e.g. "read the file once and reuse it", "run the typecheck only after the edit batch")

Leave snags the user doesn't pick at the proposal stage.

## Notes for a user-run retro

- The session log is **ephemeral and gitignored**: the whole `.claude/maestro_sessions/<session_id>/` directory is deleted at `SessionEnd`. Run this mid-session, while the evidence still exists.
- **Each Claude Code session has its own log**, so another session on the same project has its own digest. With no argument you always get your own; `--session <id>` picks another.
- The helper is **read-only**: it touches only the current project's `.claude/` and never deletes or rewrites anything.
- `.claude/postmortems.log` is written by the app's "Delete task" action, not by this skill: when a `.claude/maestro-tasks/NNN-*.md` file with a `## Post-Mortem` section is deleted, that section is appended there first. It's committed, unlike the session log, so it's the one place a problem on a since-deleted ticket is still visible.
