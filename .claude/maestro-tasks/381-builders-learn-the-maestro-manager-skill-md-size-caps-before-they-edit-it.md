# Builders learn the maestro-manager SKILL.md size caps before they edit it

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

The maestro-manager skill file may not grow: one test caps its character count against a fixed base commit (launch-failed-355.test.ts, BASE_SKILL_COMMIT), and another caps its word count against commit 8bd30a42 (containerized-merge-wording-189.test.ts). Builders have found these caps only when the tests failed at review, which cost a whole extra round (post-mortem p052, p064, p066). Add a new path-scoped rule under .claude/rules/ (paths frontmatter matching plugins/maestro/skills/maestro-manager/SKILL.md). It names both caps and their tests and says how to check the headroom before editing, so it loads when a session reads that file. Check that such a rule loads in a builder subagent that reads the file; if it does not, put the same line in the always-loaded .claude/rules/file-size.md instead. Change the failure messages of both size tests (code) so they name the cap, the current size and the headroom. Add a short reference note in this repo's own developer skill (updating-maestro or maestro-architecture under .claude/skills/, never under plugins/) that the rule points to. Optionally, move edge cases or leftover host-only and Docker-only passages from maestro-manager SKILL.md into its references/ to win back room, keeping every rule, as task 374 did. The fixed base commits are not moved unless the user agrees at the commit stop. Any change under plugins/ bumps the plugin patch version and needs the libs refresh only if a lib changes. The new rule and any skill change are the user's to approve at the commit stop.

## Acceptance criteria

- [ ] A path-scoped rule under .claude/rules/ names both caps, their tests and how to check the headroom; the report states whether it was seen to load in a subagent that read the skill file, or that the fallback line in file-size.md was used
- [ ] A size-cap test failure message names the cap, the current size and the headroom
- [ ] The developer skill under .claude/skills/ says where the caps live and how to check them before editing
- [ ] Any passage moved to references/ keeps its rule, with no dangling reference
- [ ] maestro-manager SKILL.md does not grow, and the fixed bases are unchanged unless the user agreed
- [ ] A change under plugins/ bumps the plugin patch version

## Touched surfaces

- .claude/rules/ (new path-scoped rule; or .claude/rules/file-size.md as the fallback)
- apps/maestro/test/core/launch-failed-355.test.ts
- apps/maestro/test/core/containerized-merge-wording-189.test.ts
- .claude/skills/updating-maestro or .claude/skills/maestro-architecture
- plugins/maestro/skills/maestro-manager/SKILL.md and references/ (optional)
- plugins/maestro/.claude-plugin/plugin.json (version, only if plugins/ changes)
- parallel OK with the 353 hook-strip task; if both change plugins/, whoever merges second merges main in, re-bumps and reruns refresh:runtime

## Blocked by

None — can start immediately
