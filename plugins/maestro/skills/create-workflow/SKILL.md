---
name: create-workflow
description: "Adds a workflow to maestro.json. Use when the user asks to add, create or design a Maestro workflow, or the orchestrator finds none that fits."
---

# Create Workflow

You decide the spec; `maestro-workflow-spec.cjs` does all the geometry (node placement, handles,
label layout), and the result round-trips exactly through the desktop app's `/workflows` canvas.

A **spec** is `{ name, steps, conditions? }`:

- `steps` — the success path, in order. `"human_review-1"` is a human-review checkpoint;
  `"skill:<id>"` runs that skill inline (no subagent); anything else names a `workflow_instances`
  entry — an existing one is reused, a new name creates a fresh instance for that agent (only when
  the project offers that agent — nothing is invented).
- `conditions` — optional `{ from, to, label }` routes, naming step tokens the same way. A target
  already in `steps` wires onto that node; anything else creates the node OFF the success path, in a
  side column (how the seeded `refactor` agent sits in the default workflows).
- A **pass route** is an entry of `conditions` with `kind: "success"`: `{ from, to, kind: "success" }`,
  label optional. It says where a step outside `steps` goes when it passes, e.g. a cold review reached
  by a condition that passes on to `test`. Give each such step one, unless the run should end there. A
  step has one next step on success, so `from` can't be a step that `steps` already leads onward.
  Never set `kind` on a condition route.

## Workflow

1. **Read `.claude/maestro.json`**: `agents_available`, `skills_available`, and `workflow_instances`
   (reusable by name). Build the spec against these; don't guess agent names.

2. **Concrete or vague?**
   - **Concrete** — the user named the agents/skills/human-review steps and (usually) their order
     ("backend, then human review, then reviewer, with reviewer failures back to backend"). Map it
     onto tokens and conditions, show the spec as a brief sanity check, and on their go-ahead go to
     step 3.
   - **Vague** — the user described a situation ("a workflow for when no testing steps are
     needed"). Work out from `agents_available` and the existing workflows which steps bear on it,
     then propose a grounded spec — e.g. "no testing" → omit `@test` and point the reviewer's FAIL
     routes at the implementation agent. **Wait for explicit confirmation before writing** — these
     steps were inferred, not stated.
   - **A problem, not a change** — the user described something that went wrong in a run ("the
     reviewer keeps finding X") and named no change. Read
     [fix-placement.md](../maestro-post-mortem/references/fix-placement.md) first. If it points to
     another place, say so, propose that place with the one-line justification it asks for instead of
     a workflow change, and make that change only once the user confirms; the steps below are then
     not needed. If it points to the workflow, go on as for Vague. Never open it for a Concrete
     request.

3. **Write the spec to a scratch file** (inline JSON isn't reliably shell-quotable) and run:

   ```bash
   node "${CLAUDE_SKILL_DIR}/../../scripts/maestro-workflow-spec.cjs" create --spec-file <path-to-spec.json> .
   ```

   It re-reads `maestro.json` just before writing, then writes the config and re-renders the
   orchestrator's handoff table in one step.

4. **On failure** (non-zero exit, stderr), nothing was written. Fix the spec and retry step 3:
   - *Workflow name already exists* — pick another name, or use `/update-workflow` to change it.
   - *Agent step names no existing instance and no available agent* — the message lists what is
     available. Never substitute an agent on your own judgment; ask the user, or point them at
     `/create-subagent`.
   - *Two steps resolve to the same agent* — an agent is placed at most once per workflow; rename
     one instance or drop the duplicate.
   - *A route has an unknown kind, no label, or is a second success route* — the message names the
     route; correct that entry of `conditions`.

5. **On success** the script prints `{ ok, mode, workflow, createdInstances, issues, render }`.
   Report the workflow and any newly created instances; relay non-empty `issues` or
   `render.issues` as warnings (the workflow was written regardless). If `render.ok` is false, the
   handoff table wasn't re-rendered:
   - `render.reason` is `sandbox-blocked`: the sandbox refused the write to
     `.claude/skills/maestro/SKILL.md`. Run `render.command` once, exactly as printed (it works when
     the user has allowed it, see
     [`../maestro-install/references/sandbox.md`](../maestro-install/references/sandbox.md)). If
     that is refused too, give the user `! <render.command>` to run. Never re-run the create, which
     would fail on the now-existing name.
   - Any other reason (usually the orchestrator isn't installed yet): suggest the user run
     `/maestro-install`.
