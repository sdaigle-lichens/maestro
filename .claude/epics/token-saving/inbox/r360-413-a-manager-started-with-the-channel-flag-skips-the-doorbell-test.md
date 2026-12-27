# Report r360: 413-a-manager-started-with-the-channel-flag-skips-the-doorbell-test.md

- Task: 413-a-manager-started-with-the-channel-flag-skips-the-doorbell-test.md
- Written: 2026-12-27T12:12:26.969Z
- From session: token-saving-413

# 413 done: a manager started with the channel flag skips the doorbell test

## Outcome
Done. `watch_epic` follows the ticket's table:
- **No test event, no timer, no `watch`:** flag ON, no `channel-blocked` record in the main checkout, first call for the scope in this server run.
- **One test event with a named id, plus the timed proof:** a recorded block, flag UNKNOWN, or a repeated call (the recovery path).
- **No test event, the launch command and the `watch` fallback:** flag OFF.

Waiting entries are still listed and announced, and the safety line is in every result.

The manager skill (core and references/opening.md), the server's texts and the `watch` end line follow the new rule. The developer skills state the rule and the accepted risk. Plugin libs are regenerated, the host ran `pnpm refresh:runtime`, and the plugin is bumped from 0.16.164 to 0.16.165.

## Commit
23bf5bab2ef2373a8c7555986edaf018ae042721 on task-413. Base: 549fc7ab.

## What was run on it
These ran on the committed tree, before the commit:
- `just typecheck`: pass.
- The 8 affected vitest files (epic-doorbell-246, 246-qa, 247, 337, epics-cli, maestro-manager-core-412, launch-failed-355, containerized-merge-wording-189): 144/144 pass.
- `parity.test.ts`: 44/44 pass, after the host refresh.
- `just lint` and `just check`: pass (reviewer's run).

Full verification left to the landing: the `tested` run in the merge turn.

## Findings
- Reviewer warning, not blocking and not fixed: the fallback section of references/opening.md lists "a recorded organization block" as a reason to arm `watch`. In that same case the server runs the test and timer, so a manager could arm `watch` beside a test that then arrives. Suggest a one-line follow-up.
- Wording vs. ticket: the ticket says an arriving test "clears the record". The server cannot see the event arrive, so the manager still clears it with `channel-blocked <slug> --clear`, as before. The result for flag ON with a recorded block names that step. A repeated call with a recorded block does not repeat it; opening.md covers that case.
- Code-graph: scribe's `extract` for maestro-architecture and task-queue was refused (exit 15). The ast was written by code-graph 0.3.78, and this container runs 0.3.75. `apply` ran on the existing ast, so treat the graph as provisional. Re-run extract and apply after updating code-graph; task-queue also has 2 stale entries.
- The merge needs the user's recorded answer: the branch changes `.claude/skills/**`, `.claude/maestro.json` and `.claude/scripts/lib/maestro-epic.cjs`, files the host runs.
- Version rule: every change under plugins/maestro/ bumps plugin.json's patch version. It is 0.16.165 on this branch; if the default branch has moved past 0.16.164, re-apply the bump in the merge turn.

## Post-mortem
- p152: the test agent's round 1 wrote no independent test and left the linked-worktree block-record case untested. The reviewer failed it, which cost one loop-back. Round 2 added 3 tests: flag OFF with a block, a linked worktree, and a record that exists only in the worktree.

## Live check for the user, after landing and updating the plugin
1. Open an epic with the channel flag: `claude "/maestro-manager <slug>" --dangerously-load-development-channels plugin:maestro@<marketplace>`, and confirm the dialog.
2. Check that the `watch_epic` result says the doorbell is taken as working, that no `kind="test"` event arrives, and that no `watch --for 30` timer or `watch` starts.
3. Let the manager go idle, then have a worker file a report (`maestro-epic.cjs report --task <task>`).
4. The report's event should wake the manager within seconds, and it should run `reports <slug>`.

## Suggested ticket changes
None for 413. Possible follow-up: the opening.md fallback wording above.
