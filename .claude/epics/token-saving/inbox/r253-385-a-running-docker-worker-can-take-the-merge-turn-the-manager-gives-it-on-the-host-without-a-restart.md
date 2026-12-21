# Report r253: 385-a-running-docker-worker-can-take-the-merge-turn-the-manager-gives-it-on-the-host-without-a-restart.md

- Task: 385-a-running-docker-worker-can-take-the-merge-turn-the-manager-gives-it-on-the-host-without-a-restart.md
- Written: 2026-12-21T15:10:41.805Z
- From session: token-saving-385

# 385 merge turn: full suite RED on 749f1264 (my change broke one test)

Merge of the handed 1975395984c5 done as 749f1264 (one conflict, scribe-output/task-queue.ast.json, a generated AST: rebuilt with code-graph extract + apply task-queue from the cleanly merged SKILL.md 5.35; committed under the 9bfe8a82 commit approval).

`tested --base 1975395984c5` ran `pnpm verify` on 749f1264: RED, recorded. 1 failed | 10723 passed (485 files, 484 passed). Log: /home/superadmin/gits/maestro/.claude/logs/verify-20261221T151025.log

Failing test: apps/maestro/test/core/epics-cli.test.ts:786, "cross-epic notes > a refused note leaves the sender's epic untouched too, and an unreadable --file writes nothing".
It lists the epic folder and expects exactly [".stamps", "EPIC.md", "inbox", "state.json"]; it now gets ".merge-turns" and ".tested" too.

Cause: 385's F6 (the user's pick): createEpic creates .merge-turns/ and .tested/ beside .verdicts/. Intended behaviour; the test's exact listing predates it. Kind: worker-broke.

Proposed fix (one attempt): add ".merge-turns" and ".tested" to that expected listing (with a 385 comment beside the 191 one). The assertion keeps its strength: the refused note must still write nothing else; no other change. Then rerun tested --base 1975395984c5.

Waiting for your routing; nothing fixed or rerun.
