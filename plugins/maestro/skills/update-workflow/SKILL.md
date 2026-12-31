---
name: update-workflow
description: "Changes an existing workflow in maestro.json. Use when the user asks to change, edit or rewire a Maestro workflow, or add or remove a step."
---

# Update Workflow

Edit the workflow's spec, `{ name, steps, conditions? }`; `maestro-workflow-spec.cjs` handles the
geometry. Existing nodes keep their canvas positions (including hand-moved ones); only new nodes get
laid out.

Step tokens: `"human_review-1"`, `"skill:<id>"`, or a `workflow_instances` name. A condition
`{ from, to, label }` whose target isn't in `steps` creates that node off the success path, in a
side column.

A **pass route** is an entry of `conditions` with `kind: "success"`: `{ from, to, kind: "success" }`,
label optional. It says where a step outside `steps` goes when it passes, e.g. a cold review that
passes on to `test`. Keep every one the current spec has unless the user wants it gone: leaving it out
removes it. A step has one next step on success, so `from` can't be a step that `steps` already leads
onward. Never set `kind` on a condition route.

## Workflow

1. **Identify the workflow.** If the user didn't name it, ask, or infer it from context.

2. **Read its CURRENT spec**, so the request reads as a diff:

   ```bash
   node "${CLAUDE_SKILL_DIR}/../../scripts/maestro-workflow-spec.cjs" to-spec --name "<workflow name>" .
   ```

   On a name mismatch it lists the workflows that DO exist — maybe they meant `/create-workflow`.
   Also read `.claude/maestro.json`'s `agents_available` and `workflow_instances`; build the edit
   against what the project offers.

3. **Concrete or vague?**
   - **Concrete** — the user named the change ("remove the testing step", "route reviewer failures
     to `@refactor` instead of `@backend`"). Apply it to the current spec, show the diff as a brief
     sanity check, and on their go-ahead go to step 4.
   - **Vague** — the user described a situation ("no testing steps needed"). Work out from the
     current spec and `agents_available` which steps bear on it, then propose the change against
     the current spec — e.g. remove `@test` and re-point any condition that routed to it. **Wait for
     explicit confirmation before writing.**
   - **A problem, not a change** — the user described something that went wrong in a run ("the
     reviewer keeps finding X") and named no change. Read
     [fix-placement.md](../maestro-post-mortem/references/fix-placement.md) first. If it points to
     another place, say so, propose that place with the one-line justification it asks for instead of
     a workflow change, and make that change only once the user confirms; the steps below are then
     not needed. If it points to the workflow, go on as for Vague. Never open it for a Concrete
     request.

4. **Write the new spec to a scratch file** and run:

   ```bash
   node "${CLAUDE_SKILL_DIR}/../../scripts/maestro-workflow-spec.cjs" update --spec-file <path-to-spec.json> .
   ```

   It re-reads `maestro.json` just before writing, then writes the config and re-renders the
   orchestrator's handoff table.

5. **On failure** (non-zero exit, stderr), nothing was written. Fix the spec and retry step 4:
   - *No such workflow* — the message names what does exist.
   - *Agent step names no existing instance and no available agent* — never substitute an agent on
     your own judgment; ask the user, or point them at `/create-subagent`.
   - *Two steps resolve to the same agent* — an agent is placed at most once per workflow.
   - *A route has an unknown kind, no label, or is a second success route* — the message names the
     route; correct that entry of `conditions`.

6. **On success** the script prints `{ ok, mode, workflow, createdInstances, issues, render }`.
   Report which steps and conditions were added or removed (against step 2's spec), any newly
   created instances, and any `issues` / `render.issues` as non-blocking warnings. An issue of kind
   `removed-pass-route` names a pass route this update removed: always tell the user which one, and if
   they did not ask for that, offer to put it back with the entry the message gives. If
   `render.reason` is `sandbox-blocked`, the workflow was saved but the sandbox refused the
   handoff-table write: run `render.command` once, exactly as printed (it works when the user has
   allowed it, see
   [`../maestro-install/references/sandbox.md`](../maestro-install/references/sandbox.md)). If
   that is refused too, give the user `! <render.command>` to run. Never retry the update.

## Notes

- Removing a step does not delete its `workflow_instances` entry; it stays reusable at no cost.
  Deleting the instance itself is a hand-edit or a desktop-app change; this spec format can't
  express it.
