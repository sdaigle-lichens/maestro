## Goal

A renamed session is recorded under its new name, and an explicit set-manager / create --manager name beats a stored name that is only the generated one.

## Deviations

- The ticket's stated cause is wrong for the general case. Live check: an interactive /rename mid-session reached session.json on the next prompt, and the existing code already replaced a differing title. The user chose "fix the gaps and investigate".
- The cause of the originally reported bug is NOT proven.
- Added beyond the ticket: the name hook now finds the session's record when its cwd is a subfolder, another checkout or outside the project (the drop was reproduced on the old code; nothing shows it is what happened in the report).
- The AC "after /rename, set-manager with no name records the new name" was not checked live after the change; the exact user steps go in the result.

## Decisions

- Only this session's own generated names are barred from replacing a stored custom name.
- A stored custom name still wins over a typed one, and the output now says so.
- The explicit-name exception applies to set-manager and create --manager only.
- Left unfixed: set-manager before any hook has carried the rename (no name given); a title set before a model-invoked Skill entrance with no later prompt; a SessionStart payload without a title re-emitting the old name (unverified it ever happens); a rename back to the own generated name; a fork carrying the parent's generated title counts as custom.
- Also seen, unfixed: add-worker run by a generated-name worker session that is recorded under a typed manager name records its own name instead of the typed one.

## Touches

- apps/maestro/src/core/session-name.ts
- apps/maestro/src/core/plugin-entries/maestro-session.ts
- apps/maestro/test/core/session-name-hook.test.ts
- plugins/maestro/scripts/maestro-session-name.js
- plugins/maestro/scripts/maestro-epic.cjs
- plugins/maestro/scripts/lib/maestro-session.cjs (rebuilt)
- plugins/maestro/skills/maestro-manager/SKILL.md
- plugins/maestro/.claude-plugin/plugin.json (0.15.22)

## Sibling impact

- Merge order: 185, then 190. 190 also concerns sessions run from a subfolder; CLIs run from a subfolder with CLAUDE_PROJECT_DIR unset still find no stored name.
- .claude/scripts mirrors need pnpm refresh:runtime (user).

## Questions

- Is the added cwd resolution acceptable here, or does it belong with 190?
- Can the code-graph manager say what happened between /rename and set-manager (turn running, cwd, runtime copy)?
