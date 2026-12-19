# update-skill-tags is hidden from the model and started by its slash command from the app button, and manage-marketplace becomes user-only

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Two plugin skill descriptions load into every session although only a button or a user runs them. (1) update-skill-tags gets `disable-model-invocation: true`. Today the app's "Update skill tags" button appends a seed without starting a turn and the model picks the skill from "Follow the update-skill-tags skill" (pane only); the pane flow changes to send `/maestro:update-skill-tags` as a real user turn, with the seed's context kept. (2) manage-marketplace gets `disable-model-invocation: true` with no app change (no app entry uses it). create-plugin and create-marketplace are NOT changed: task 026's rule that a create prompt names the skill and never sends a slash command stays, with create-preview.test.ts (user's decision). Precondition: before the change, a live probe with a throwaway HOME (per the probes-use-throwaway-home rule) confirms that a plugin skill with `disable-model-invocation: true` starts from a slash command under the pane's SDK options (settingSources [], skills allowlist); if the probe needs the user's login, the user runs the check in the app instead. Frontmatter edits, app code changes in the pane session start, tests, and a plugin.json patch bump.

## Acceptance criteria

- [ ] The probe (or the user's app check) result is in the done report; without a pass, nothing is hidden
- [ ] Clicking "Update skill tags" still runs the skill, now from a sent slash-command turn; the task says the pane flow changed from a seed with no turn to a sent turn
- [ ] update-skill-tags and manage-marketplace descriptions no longer load into sessions
- [ ] create-plugin and create-marketplace, their prose prompts and create-preview.test.ts are unchanged
- [ ] Tests that pin the update-skill-tags seed follow the new flow

## Touched surfaces

- plugins/maestro/skills/update-skill-tags/SKILL.md and plugins/maestro/skills/manage-marketplace/SKILL.md (frontmatter)
- apps/maestro/src/core/session-handoff.ts, claude-preview.ts, agent-sdk.ts (PANE_SKILLS) and their tests
- plugins/maestro/.claude-plugin/plugin.json (version, patch)

## Blocked by

None — can start immediately
