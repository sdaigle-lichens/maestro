# Exploring fixes (step 5 of a user-run retro)

Read this only in a user-run retro (the user asked for `/maestro-post-mortem`), after step 4's list, or the problems of a task file the user asked to review, are shown. An epic worker's orchestrator Step 5 never reads it: a worker runs steps 2 to 4 only and applies no fix. The manager's post-mortem review applies the same fix check (the three bullets under "Offer to explore fixes") from `maestro-manager`'s `references/post-mortem-review.md`.

## Offer to explore fixes

Ask the user which snags they want to address; don't fix unprompted. For each one they pick, **check the fix before proposing it**: a fix drawn from the digest alone can undo a deliberate choice or add something that already exists.
- Read the skill that covers the affected area (under `.claude/skills`), and search the earlier task files (under `.claude/maestro-tasks`) and the project's docs for the behaviour. If an earlier task or a skill documents a deliberate opposite choice, say so and propose finding out why the existing fix did not hold instead of reversing that decision.
- Ask whether the project's own skills or the runtime already handle the behaviour the fix would add. If so, drop the proposal and report it as "already covered by <skill>".
- If the project has no skill for the area, mark the proposal "unchecked" rather than presenting it as verified.

Then **choose where the fix goes with [`fix-placement.md`](fix-placement.md)**, read once before the first proposal. Show each proposal with the one-line justification it asks for, and **apply it once they confirm**.

If the snag matches a bullet in a task file's `## Post-Mortem` section (the active task's, or the file the user asked to review), also update that bullet's `Fix:` line in place, the changed file first and then what changed, so a later run (or `postmortems.log`, once the ticket is deleted) shows whether the fix held. When the user agrees that nothing should change, write `none needed` and why.

Leave snags the user doesn't pick at the proposal stage.

## Notes for a user-run retro

- The session log is **ephemeral and gitignored**: the whole `.claude/maestro_sessions/<session_id>/` directory is deleted at `SessionEnd`. Run this mid-session, while the evidence still exists.
- **Each Claude Code session has its own log**, so another session on the same project has its own digest. With no argument you always get your own; `--session <id>` picks another.
- The helper is **read-only**: it touches only the current project's `.claude/` and never deletes or rewrites anything.
- `.claude/postmortems.log` is written by the app's "Delete task" action, not by this skill: when a `.claude/maestro-tasks/NNN-*.md` file with a `## Post-Mortem` section is deleted, that section is appended there first. It's committed, unlike the session log, so it's the one place a problem on a since-deleted ticket is still visible.
