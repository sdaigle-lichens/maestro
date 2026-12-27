# Report r029: 363-the-managers-rail-and-manager-page-update-within-a-second-from-herdr-events-instead-of-a-5-second-poll.md

- Task: 363-the-managers-rail-and-manager-page-update-within-a-second-from-herdr-events-instead-of-a-5-second-poll.md
- Written: 2026-12-27T00:32:59.892Z
- From session: manager-sidebar-363

# 363 done report

## Outcome
The managers rail and an open manager page now update from herdr's `pane.agent_status_changed` socket events, about 250 ms after herdr reports a change, instead of on the 5 s poll.
- **Backstop poll:** every 15 s in both modes.
- **Unavailable or dropped subscription:** the app reconnects after 1 s, 2 s, 4 s and so on, capped at 30 s, and refreshes once when the subscription goes live again.
- **Fast turn:** the `managers:activity` push makes the open page reload even when the snapshot did not change.
- **Your fix (second commit):** an event during a running refresh brings the rail badge up to date within about a second.

App-only: no plugin change and no version bump.

## Commits (branch task-363)
- 122dc977ed623d7f9fcbdcd26544047d521befad: the feature.
- 993858ef3fa2e4c15d47577830df583ff93d0836: the badge-lag fix you asked for. @reviewer re-reviewed it (round 3: SUCCESS).

## What was run on 993858ef, and the result
- `just typecheck`: ok.
- The 7 affected test files (herdr-events-363, herdr-events-363-gaps, managers-live-updates-363, managers-live-updates-363-gaps, herdr-client, managers and isolation): 298 passed, 0 failed, 5 skipped. The skipped cases are isolation tests that need built bundles.
- ESLint and Prettier: clean.

Full verification left to the landing.

## Findings
- Round 2 (@test): `parseSocketPath` could take a value from the line after `socket:`. Fixed, and the probes for that case pass.
- **Not changed (existed before 363):** reply and menu presses still drop the cache and then refresh without waiting. The herdr events that follow them correct the badge within about a second.
- **Contract:** `refreshPanes` depends on `refresh` starting at once. It is documented in RefreshPanesDeps and in the managers-rail skill.
- **No automated test:** the IPC send of `managers:activity` and the page's listener, because there is no renderer test harness; and `nodeHerdrEvents` against a real herdr.
- **Hand checks at acceptance:** the under-a-second feel, and a working-to-waiting transition seen live.

## Merge-turn expectation
362 changed `shared/ipc.ts` and `routes/manager.$key.tsx`, so expect conflicts there in the merge turn.

## Post-mortem
p010: a reviewer warning that broke acceptance criterion 1 was passed on instead of being sent back to @backend; you then ordered the second commit.

## Suggested ticket changes
None.
