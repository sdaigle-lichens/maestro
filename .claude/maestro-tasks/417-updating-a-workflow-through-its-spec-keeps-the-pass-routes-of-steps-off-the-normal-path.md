# Updating a workflow through its spec keeps the pass routes of steps off the normal path

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

A backend code change in the workflow spec module, its command-line script and the team meeting, with tests, plus the matching text in two published plugin skills, a plugin libs rebuild and a patch version bump.

The bug: a workflow's compact spec holds only the success chain from main-session and the labelled condition edges. workflowToSpec reads nothing else, and applyWorkflowSpec rebuilds the edges from those alone. A success edge that starts at a step off the normal path is therefore missing from the spec, and the next update through the spec deletes it while reporting success. The real case is the cold review's pass route, reviewer--cold-review to test, in this repo's Backend workflow (and in the default workflow since commit aa28e8a0 on feat/default-cold-review). Without it the cold review has no route after a pass. The team meeting's workflow listing reads through the same function, so it leaves the route out too.

What to change:

1. The spec can express a success route that is not part of the steps chain, as an entry of conditions with kind success: { from, to, kind: "success" }. Its label is optional. An entry without kind stays a condition route and still needs its label, so every existing spec keeps its meaning. An entry with any other kind is refused with a message, and nothing is written. The from step must not already have a success route from the steps chain: that is refused too, since a step has one next step on success.
2. Reading a workflow into a spec includes those routes, and applying that spec unchanged gives back the same set of routes, with their kind and label. An existing route keeps its stored canvas handles, and existing nodes keep their positions, as condition routes and nodes already do.
3. When an update's spec leaves out such a route that the workflow has, the update still applies, since leaving it out is how a user removes it, but the script's JSON summary names each removed pass route in its issues, so the skill reports it instead of losing it silently. No report when the route's from or to step was itself removed from the workflow, or when the route moved into the steps chain.
4. The team meeting's workflow listing shows these routes as pass routes, never with an undefined label.
5. The create-workflow and update-workflow skills describe the new form, and update-workflow says to relay a removed pass route to the user.

Out of scope: adding a cold review to Backend - Simple, any change to this repo's own workflows, and unlabelled condition edges, which the handoff contract already treats as not routable.

## Acceptance criteria

- [ ] A test reads every workflow of this repo's real .claude/maestro.json into a spec, applies it unchanged in update mode, and gets the same set of routes (from, to, kind, label) and the same node positions; it fails on the code before this change because of reviewer--cold-review to test
- [ ] A spec with { from, to, kind: "success" } from an off-path step creates that success route, in create and in update mode, through the command-line script as well as the module
- [ ] An existing spec whose conditions have no kind gives the same result as before; the existing round-trip tests of the seeded profiles pass unchanged
- [ ] An unknown kind, a condition route without a label, or a second success route from a step of the chain is refused with a clear message, a non-zero exit and nothing written
- [ ] An update that leaves out an existing off-path success route applies, and the script's issues name the removed route; removing the off-path step itself, or moving the route into the steps chain, reports nothing
- [ ] The team meeting's workflow listing shows the cold review's pass route to test, and no line contains undefined
- [ ] The normal success path shown in the orchestrator's handoff table is unchanged for every workflow
- [ ] The create-workflow and update-workflow skills describe the pass-route form, and update-workflow tells the agent to relay a removed pass route
- [ ] plugin.json gets one patch bump, the plugin libs are rebuilt, and the parity test passes after the user runs pnpm refresh:runtime

## Touched surfaces

- apps/maestro/src/core/workflow-spec.ts
- apps/maestro/src/core/contracts.ts (WorkflowSpec)
- apps/maestro/src/core/team-meeting.ts (workflow listing)
- plugins/maestro/scripts/maestro-workflow-spec.cjs (spec file validation, issues in the summary)
- apps/maestro/test/core/workflow-spec.test.ts, workflow-spec-cli.test.ts, team-meeting.test.ts
- plugins/maestro/skills/create-workflow/SKILL.md, plugins/maestro/skills/update-workflow/SKILL.md
- plugins/maestro/scripts/lib/*.cjs (generated), .claude/scripts mirrors (user runs pnpm refresh:runtime)
- plugins/maestro/.claude-plugin/plugin.json (version; this task bumps it)
- apps/maestro/.claude/skills/maestro-config-model/ (the workflow spec passage)
- parallel OK with 416: whoever merges second rebases, rebuilds the libs and redoes the version bump

## Blocked by

None — can start immediately
