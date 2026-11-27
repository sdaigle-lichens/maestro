# A HANDOFF label tolerates surrounding quotes and punctuation, and test edits scribe cannot make get routed to @test

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Two handoff-routing gaps found in code-graph task 078's post-mortem, both confirmed in current Maestro (0.15.17).

**Quoted labels.** The SubagentStop handoff check reads the label of an agent's last `HANDOFF:` line. A line such as `HANDOFF: success"` (a trailing JSON quote) is read as the label `success"`, which matches no route and is flagged unrouted, so the user has to route it by hand. The label must be read without surrounding quotes (straight or curly, single or double) and trailing punctuation (`. , ; : !`), so `HANDOFF: success"`, `"HANDOFF: success"` and `HANDOFF: success.` all route as `success`, and a condition label keeps its inner text unchanged. The same normalisation applies wherever a HANDOFF label is matched against a route (the stop hook's check, payload routing and any recovery from a hand-back tool call), so they never disagree.

**Scribe's leftover test work.** The scribe agent may not edit tests or run the toolchain, so when a documentation change needs a test pin widened or updated, the work is described in prose under `HANDOFF: partial` and nothing routes it; in 078 it was left undone. Give that work an owner: scribe names it as a follow-up for the test agent with a dedicated condition label, and the shipped default workflows route that label from scribe to @test, which makes the change, runs the suite and hands back on the workflow's normal path. The orchestrator template and scribe's agent prompt say when to use it. This repo's own workflows in .claude/maestro.json get the same route. Projects with their own workflows are not changed by the update; the update or install flow says once that the route is available to add.

This needs core logic (label normalisation), the generated plugin libs and their .claude/scripts mirrors, the scribe agent prompt and orchestrator template wording, the shipped default workflows (the seed the app and install use), this repo's maestro.json workflows, tests, and a plugin patch version bump.

## Acceptance criteria

- [ ] `HANDOFF: success"`, `"HANDOFF: success"`, `HANDOFF: success.` and a curly-quoted label all route as `success` and are not flagged unrouted; a condition label's inner text is unchanged
- [ ] The stop hook's check, payload routing and hand-back recovery use the same normalised label
- [ ] Scribe has a condition label for test changes it cannot make; the shipped default workflows route it from scribe to @test, and @test's result continues on the normal path
- [ ] This repo's .claude/maestro.json workflows that contain scribe and test get the same route; other projects' custom workflows are not rewritten
- [ ] Tests cover the quoted and punctuated labels and the scribe-to-test route; the full suite is green
- [ ] plugins/maestro/.claude-plugin/plugin.json gets a patch bump, the generated libs are rebuilt and the .claude/scripts mirrors refreshed

## Touched surfaces

- apps/maestro/src/core/handoff-label.ts, handoff-check.ts, handoff-payload.ts (label normalisation)
- apps/maestro/src/core/seed.ts or wherever the shipped default workflows live (scribe -> test route)
- plugins/maestro/agents/scribe.md, plugins/maestro/templates/maestro/SKILL.md (when to use the label)
- .claude/maestro.json workflows (this repo) and the rendered orchestrator (user runs `pnpm refresh:runtime`)
- generated libs and .claude/scripts mirrors
- plugins/maestro/.claude-plugin/plugin.json (version, patch)

## Blocked by

- `184-a-containerized-epic-worker-runs-without-read-block-prompts-always-in-its-own-worktree-and-a-missing-worker-image-names-what-changed.md`
- `186-a-containerized-worker-can-create-its-task-worktree-and-its-read-block-override-actually-takes-effect.md`

The Docker trial needs 184's and 186's fixes first. The second attempt stopped before any edit: the launcher's mount pre-created the worktree path, and a read-block prompt still appeared.
