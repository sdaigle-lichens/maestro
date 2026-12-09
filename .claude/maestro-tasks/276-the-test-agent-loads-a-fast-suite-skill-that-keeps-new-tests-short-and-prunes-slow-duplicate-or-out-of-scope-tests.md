# The test agent loads a fast-suite skill that keeps new tests short and prunes slow, duplicate or out-of-scope tests

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

The unit suite and `just verify` have become slow again after tasks 195 and 214 cut them (apps/maestro/CLAUDE.md records about 75 s wall for the unit suite after 214). Nothing tells the test agent to keep the suite short: its only skill, test-maestro-desktop (apps/maestro/.claude/skills/test-maestro/), covers the Electron CDP harness, fixtures and timeouts but has no speed guidance, and it is only referenced, not loaded, for the `test` instance in .claude/maestro.json.

Write a new, short project skill (a developer skill in this repo, never under plugins/) and load it for the `test` instance (add it to that instance's loaded_skills in .claude/maestro.json; test-maestro-desktop stays in referenced_skills). The skill tells the test agent to: aim for a short suite, near the wall time recorded in apps/maestro/CLAUDE.md, and report the wall time and the slowest new test files' durations in its handoff; test the pure function in-process first, and keep at most one spawned-process or real-git test per behaviour (the rule task 214 applied); reuse fixtures (beforeAll, shared temp projects) instead of rebuilding per test; never use fixed sleeps, waiting on a condition instead; drop long tests whose value is small next to their cost; look for tests that no longer match the scope of the code they cover, and for duplicate tests, and remove them; measure the suite's wall time before and after its changes. Keep the skill short: it is loaded into every test-agent run, so it states rules, not explanations, and points at task 214's approach rather than restating it.

This is a change to a skill and to maestro.json (agent configuration), so the commit needs the user's approval. Re-render or refresh whatever maestro.json feeds (run `pnpm refresh:runtime`, or hand the user `! pnpm refresh:runtime` from a sandbox) and prove parity with the parity test. Sibling 225 (ready) adds a rule to this project's test agent about narrow batches: keep the two consistent and do not duplicate its rule.

## Acceptance criteria

- [ ] A new project skill (outside plugins/) holds the fast-suite rules listed in What to build, each in one or two lines
- [ ] The `test` instance in .claude/maestro.json lists the new skill in loaded_skills; test-maestro-desktop is still in referenced_skills
- [ ] A test-agent run started after the change shows the skill loaded in its context (checked through the SubagentStart injection or its log), or the report says why it could not be checked
- [ ] The parity test passes after the refresh
- [ ] The skill does not repeat task 225's narrow-batch rule and does not contradict test-maestro-desktop

## Touched surfaces

- new skill folder under apps/maestro/.claude/skills/ or .claude/skills/ (protected path: the commit needs user approval)
- .claude/maestro.json (test instance loaded_skills)
- rendered orchestrator skill / runtime mirrors via pnpm refresh:runtime (generated)
- parallel OK with 225 (ready, touches the test agent text): merge order either way, the later rebases

## Blocked by

None — can start immediately
