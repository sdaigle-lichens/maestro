---
name: maestro-review-checklist
description: "The reviewer's checklist for a Maestro change: relay checks, the builder's consumers table, the brief's deviations, and the recurring mechanical FAILs. Use when reviewing a task's diff before the verdict."
---

# Maestro review checklist

Work through every item before the verdict. A test name in `acceptance_coverage` is not evidence for an item: run the branch.

A confined reviewer (channel-only: `reviewer`, or a fork of it) cannot load a skill with the Skill tool. Its refused call's text, and its injected skill list, name each skill's `SKILL.md` path: Read each one before the checks it covers (`358`). Its checks run as one inline `tools.Bash({ command: "<literal>" })` per call. Admitted: literal `git diff|log|show|grep`, `rg`, `grep`, `sed -n`, `wc`, `ls`, `just test|lint|typecheck|check|verify`, `pnpm exec` of vitest, eslint, prettier or tsc. Refused: `cd x && cmd`, `just lint-file`, `sed -i`, `node`, a helper wrapper, `$`, `tools.Skill`, unquoted `\ $ \` ( ) { } < >`. Details: `sub-concepts/confined-commands.md`. Compare a mirror with Read.

1. **Relay changes.** When the diff touches the approval relay, a guard or a hook, apply guard-design's "Review checks for a relay change" (repeat call after each recorded outcome, branch label from the branch's own condition, cross-session paths absolute). These three caught `338`'s B1, S1 and S2 only after the review.
2. **The builder's consumers table.** For every row of `builder_consumers` (the printed line or stored value another actor reads), run that branch yourself, with one CLI or hook call on a temp project, and check the text, the reader's location and the reader's next action against the code. A row marked `untested` with no run of your own is a FAIL to test. The same holds for every entry of `builder_behaviors` (each behaviour the builder lists): it needs a test, or a run of your own; `untested` without one is a FAIL to test.
3. **The brief's deviations.** Read `review_inputs`: each deviation in the direction brief (`.review.md`) and each plan-review finding the task names gets one targeted check. A dropped plan item (for example "the planned REJECTED short-cut dropped") is where a defect hides.
4. **Claimed run conditions.** For every condition a result or an acceptance criterion depends on (a tool's version, no network, an empty HOME), look in `commands_run` for proof from inside that run. A condition with no proof is not met: prove it with a run of your own, or it is a FAIL to test. The same holds for the conditions you claim yourself (`399`: "offline" runs had network access, and a "12.30.1" run used another pnpm).
5. **The affected tests ran.** A complete, passing `just affected-tests` run on the tree under review counts, whoever ran it (`commands_run` in the payload, or the dispatch prompt's command, result and tree: commit plus the `git write-tree` id of a copied index after `git add -A`, untracked files included): cite it, and rerun neither those tests nor the full suite (`438`, `439`). A failed, `INCOMPLETE` or older run never counts; with no run that counts, run what you can, as before. Each test the builder's `brokenTests` lists was adapted by @test, or the failure is explained.
6. **New report fields reach the app.** When core adds a field or line meant for the user to a report or plan (`InstallReport`, `UninstallReport`, `UninstallPlan`), check that the app's renderer cards and dialogs show it, not only the terminal skills: search `apps/maestro/src/renderer` for the field. A field the app drops is a FAIL (`432`: the scan's install and removal lines never showed in the app).
7. **Recurring mechanical FAILs.**
   - Prettier: the root `just check` covers `plugins/`; `pnpm --filter maestro check` does not.
   - One `plugin.json` version bump per change, not one per round.
   - After a `plugin-entries/*.ts` change: the libs rebuilt and the parity test green (`plugin-libs-parity`).
   - After moving prose into `references/`: grep the always-loaded text for the moved section names and for "above"/"below" pointers to what moved, and check that each reference a runtime reads alone is self-contained.
