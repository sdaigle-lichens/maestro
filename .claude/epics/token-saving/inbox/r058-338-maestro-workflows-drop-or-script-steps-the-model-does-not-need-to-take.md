# Report r058: 338-maestro-workflows-drop-or-script-steps-the-model-does-not-need-to-take.md

- Task: 338-maestro-workflows-drop-or-script-steps-the-model-does-not-need-to-take.md
- Written: 2026-12-18T03:03:32.684Z
- From session: token-saving-338

Done (updated): 338-maestro-workflows-drop-or-script-steps-the-model-does-not-need-to-take.md

Commit: ce647946affd09b7d431644c902fa7899ab71eb4 on task-338 (parent 7c105552, base 262acdc9), committed under the user's recorded commit approval (r055).

The branch now holds:
- 7c105552: the relay cuts (P0, #7, 1a, 4a, 4b, 1c, #3, #5, O1, #2 + template line)
- ce647946: the code-review fixes the user chose (option A): B1 (the rejection notice tells the worker to wait, never to ask again), S1 (the hook line starts RECORDED (approved|rejected):), S2 (approval-request --file stores the absolute path)

Run on this commit's code and result:
- after the host's second refresh:runtime: parity + relay-338 + relay-338-hooks + manager-review-protocol, 141/141 green
- typecheck, Prettier check and lint green
- full verification left to the landing (the merge turn's tested run)

Version rule: plugin.json is 0.16.116 (patch) on a 262acdc9 base; re-check it against the default branch in the merge turn.
Host-run files changed (.claude/scripts/**, .claude/skills/**, .claude/maestro.json): the merge needs the user's host-run-change answer.
Deferred: the known gaps and S3, S4, S5, M1-M4 are in task 342; the evaluation and deferred cuts are in task 343.
After the landing, the user wants a team meeting on the reviewer subagent's performance (the plan-reviewer found B1, S1 and S2, which @reviewer missed) and on improvements in general.
