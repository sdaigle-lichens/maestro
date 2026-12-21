# Question q047: 385-a-running-docker-worker-can-take-the-merge-turn-the-manager-gives-it-on-the-host-without-a-restart.md

- Task: 385-a-running-docker-worker-can-take-the-merge-turn-the-manager-gives-it-on-the-host-without-a-restart.md
- Question file: /tmp/claude-1000/q385-shape.md
- Written: 2026-12-21T02:33:07.291Z
- From session: token-saving-385

# 385: build shape for the merge turn on a stale Docker view (guard trade-off; user-only per the ticket)

The ticket asks for a shape to be picked by the user before anything is built. The container cannot see a state.json the host rewrites by rename, but a NEW file is always visible (191/221). Hard rules apply to every option: host commands keep reading only the host's state.json for the turn and base; a stale view never writes state.json; the test record stays the worker's claim (newest wins); a release supersedes the turn file before state.json changes; new folders beside .verdicts/ with their own .gitignore.

If unanswered, I build option A.

## Options

A) Turn files + test-record files, folded in like .verdicts/ (the ticket's leading candidate; recommended)
- merge-turn (host) writes a new file .merge-turns/<seq>-<task>.json {task, base, at} BEFORE updating state.json; --release (and a turn that is over) writes a new tombstone file {task, released:true} first. Names only grow, never rewritten, so the newest file is always the current turn.
- Only the container-side gate (landingVerdict) and `tested` fold the newest turn file in, and only when the view is stale; a tombstone, another task's turn or another commit is refused. Host commands never read these files.
- `tested` on a stale view writes .tested/<task>-<seq>.json instead of state.json; the host's readTestRecord (trustPlanFor / hostVerifySkip) takes the newest of state.json and these files by `at`.
- Trade-off: two more file folders to keep in sync with state.json; forging is unchanged (a container can already write state.json's merge_turn and tested via the bind mount; the gate still only lets it merge into its OWN branch, and landing still needs the merge approval record).

B) Turn files only; `tested` hands its record back through the epic inbox (a report-like entry the host folds in when merging)
- Same gate fix as A, but the test record travels as an inbox file the host reads.
- Trade-off: reuses the inbox, but the inbox is a message lane, not a record; trustPlanFor would read messages, which mixes concepts and widens what the host trusts by location.

C) Keep the restart (no code change), but make the gate's refusal and the manager references say it up front
- Trade-off: no guard change at all, zero new forge surface, but every Docker merge turn still pays a stop + --resume (what the ticket wants to remove).
