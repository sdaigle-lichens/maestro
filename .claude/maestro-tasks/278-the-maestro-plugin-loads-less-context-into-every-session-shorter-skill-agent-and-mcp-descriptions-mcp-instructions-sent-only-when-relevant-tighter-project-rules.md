# The maestro plugin loads less context into every session: shorter skill, agent and MCP descriptions, MCP instructions sent only when relevant, tighter project rules

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Reduce the context the maestro plugin (plugins/maestro, the only plugin in this repo) loads into every session, without losing behaviour.

First audit everything that loads every session and report its size in characters, biggest first, before changing anything: (1) the frontmatter description of each skill Claude can trigger itself (skip skills with disable-model-invocation: true); (2) agent descriptions (agents/*.md) and any command descriptions; (3) the epic MCP server the plugin starts (.mcp.json, scripts/maestro-epic-channel.cjs): its instructions string and its tool and parameter descriptions; (4) rules or CLAUDE.md text the plugin's skills or scripts write into projects (for example .claude/rules files the install or update flows write), noting which have paths: frontmatter; (5) also any text the plugin's hooks inject into every session or every prompt (SessionStart, UserPromptSubmit and similar additionalContext), since it loads the same way.

Then cut. Descriptions: one or two sentences, what it does plus "Use when..." with the key trigger phrases; move argument parsing, step lists and long example lists into the skill body after checking the body already covers them; keep any instruction the caller needs at invocation time; fix descriptions that over-trigger. Agents called only by a skill or the orchestrator: a one-line description naming who calls them. MCP instructions: shorten them, and send them only when relevant (for example skip them in initialize when the project has no epics or is not set up for the server), with a test for that. MCP tool descriptions: keep the rules the tool enforces (hashes, required call order, path limits, which version is which) and cut explanations and repetition. Rules written into projects: tighten wording only; do not drop a rule that prevents a real mistake, and ask the user before cutting actual rule content or changing paths: frontmatter.

Edit plugin sources, never generated or synced copies (the scripts/lib bundles come from apps/maestro/src/core/plugin-entries; this repo's .claude/ copies are refreshed with pnpm refresh:runtime). Includes skill and agent markdown, the MCP server code and its tests, and any rule templates in source; bump the plugin's version (patch). Run the tests, lint and typecheck of the code changed, and the parity test after the refresh. Commit with a docs: or fix: prefix; never push.

## Acceptance criteria

- [ ] The report has a before/after table of character sizes per item (each skill description, agent description, MCP instructions, each MCP tool's descriptions, each project rule, each injected hook text), sorted by before size
- [ ] The report lists every trigger phrase dropped from a description, and every item deliberately not cut with the reason
- [ ] The MCP server sends its instructions only when the project is set up for it, and a test proves both cases
- [ ] No project rule loses content or changes paths: frontmatter without the user's recorded approval
- [ ] plugins/maestro/.claude-plugin/plugin.json version is bumped (patch)
- [ ] Tests, lint and typecheck of the changed code pass, and the parity test passes after pnpm refresh:runtime

## Touched surfaces

- plugins/maestro/skills/*/SKILL.md (frontmatter)
- plugins/maestro/agents/*.md
- plugins/maestro/scripts/maestro-epic-channel.cjs and its source/tests
- rule templates the install/update flows write (source)
- plugins/maestro/.claude-plugin/plugin.json (version: shared, whoever merges later rebases and re-bumps)
- .claude/scripts mirrors and rendered orchestrator via pnpm refresh:runtime (generated)
- overlaps any ready task editing the same skill or agent files: merge order by readiness, the later rebases

## Blocked by

None — can start immediately
