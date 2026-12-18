# Report r083: 348-after-each-hand-back-the-orchestrator-gets-its-next-action-from-code-instead-of-looking-it-up.md

- Task: 348-after-each-hand-back-the-orchestrator-gets-its-next-action-from-code-instead-of-looking-it-up.md
- Written: 2026-12-18T18:38:15.798Z
- From session: token-saving-348

Outcome: 348 done. Option B of the 347 sizing is built: the plan comes from code when the workflow is recorded, and a UserPromptSubmit hook (maestro-next-action) gives one NEXT/STOP/RUN/WAIT/ASK line after each hand-back, with `maestro-task-status.cjs next` as the fallback.

Commit: a83e0e14b8d6940c93e36a5c5d37ac2583f98189 on task-348.
Run on it: type check passes. Parity plus affected tests pass (7 files / 227 tests), and so do the template/STEPS test files (6 files / 170 tests), after the user's host refresh:runtime. Full verification left to the landing.

Path: backend → manager review (on-track, m014) → reviewer-cold (2 rounds, FAIL: quoted report envelopes and a lossy session write) → test (FAIL: same-kind envelope cut) → backend → test → reviewer (SUCCESS) → scribe. .claude/settings.json was excluded per the user's answer to q014.

For the merge turn (manager direction): keep 343's mark-task-done refusal in `plan`, its done/plan-show skips, its tests in orchestrator-robustness.test.ts and its STEPS line in the code-built plan (plan.ts, next). Version rule: every change under plugins/maestro bumps plugin.json patch. The branch has 0.16.120, equal to main's, so it goes to 0.16.121 (or the next free patch) at the merge.

Findings and follow-ups:
- Consider adding plan.ts, next-action.ts and maestro-next-action.js to guarded-files.txt: they write the plan the review gates read.
- The turn measurement after the change (the 347 note, against 344's 18 turns) needs a real Backend run after landing.
- The host refresh:runtime writes every Maestro hook into the tracked .claude/settings.json (the manager is recording this).
Post-mortem items: p029, p030, p031.
Ticket changes suggested: none.
