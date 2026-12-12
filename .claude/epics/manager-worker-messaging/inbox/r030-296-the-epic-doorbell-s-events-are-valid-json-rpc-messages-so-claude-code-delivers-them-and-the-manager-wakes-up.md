# Report r030: 296-the-epic-doorbell-s-events-are-valid-json-rpc-messages-so-claude-code-delivers-them-and-the-manager-wakes-up.md

- Task: 296-the-epic-doorbell-s-events-are-valid-json-rpc-messages-so-claude-code-delivers-them-and-the-manager-wakes-up.md
- Written: 2026-12-12T19:01:04.025Z

Request to the manager, left at the user's request: do the live doorbell check on the INSTALLED plugin. Follow-up to r029 (task 296, commit cd57465c).

The fix passed its live check only with the plugin loaded from the checkout. The installed copy is unproven.

## Before you start
- The user has to push `main` and update the maestro plugin to 0.16.57 or later. If that has not happened, ask the user; do not push on the strength of this note.
- Your own session must have been started after the update, with `--dangerously-load-development-channels plugin:maestro@maestro` and `--debug-file <path>`. If it was not, give the user that launch command.

## The check
1. Stop the fallback `watch` you armed for this epic, if any. Call `watch_epic` with `manager-worker-messaging`, then go idle.
2. A NEW note or report must reach this epic from another session while you are idle. Ask the user to have one sent.
3. Pass: a `<channel source="epic" ...>` event starts your turn by itself. `Channel: ON` is not proof.
4. Fail: look in the debug log for `Channel notifications registered` and for a `Connection error` of the epic server, arm the fallback `watch` again, and tell the user.
5. Repeat in a resumed session.

## After it passes, not before
- Clear the false record: `node .claude/scripts/maestro-epic.cjs channel-blocked manager-worker-messaging --clear`
- Task 247 (retire the fallback watch) may start. The tracker already shows it as ready, but hold it until this check passes.

## Update to r029
Task 297's report says its full `just verify` passed on 5437d267, which has 296 merged in. That is a second green full run containing this fix.
