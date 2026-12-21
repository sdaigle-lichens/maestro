# The test step tests every change the builder lists, or says why a row is untested

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Post-mortem p074. The builder lists each output another actor reads (its consumers table). The test step's handoff template to the reviewer lets it mark a row 'untested', while this repository's reviewer checklist treats a row marked untested, with no run of the reviewer's own, as a FAIL to test. Only the reviewer sees that rule, so in 385 the test step openly marked a builder change untested and the reviewer sent it back for a second test round. The user decided: the published template asks for a test for each row, or 'untested: <reason>', without claiming a reviewer verdict; only this repository's own test agent gets the rule that an untested row is a reviewer FAIL unless the reviewer runs it itself, worded to match the checklist. Edit the seeded test-to-reviewer template's body and move its previous text into the seed history (PRIOR_SEEDS), so existing installs' rendered copies update; refresh this repository's rendered copy. Handoff seed source, its tests, agent text, plugin.json patch bump.

## Acceptance criteria

- [ ] The published test-to-reviewer template asks for a test for each consumers row or 'untested: <reason>', and claims no reviewer verdict
- [ ] The previous template body is in PRIOR_SEEDS, and a test shows an existing install's unmodified rendered copy updates
- [ ] This repository's .claude/agents/test.md says every builder consumers row and listed behaviour needs a test before the hand-off, and that an untested row is a reviewer FAIL unless the reviewer runs it itself, matching maestro-review-checklist
- [ ] Handoff seed tests updated; plugin.json patch bumped; full verification at the landing

## Touched surfaces

- apps/maestro/src/core/handoff-seeds.ts (TEST_TO_REVIEWER, PRIOR_SEEDS)
- .claude/handoffs/test/reviewer.md (rendered)
- .claude/agents/test.md (project fork; may be the user's hand)
- tests
- plugins/maestro/.claude-plugin/plugin.json (version)
- parallel OK with all; the later merge brings main in and re-bumps the version

## Blocked by

None — can start immediately
