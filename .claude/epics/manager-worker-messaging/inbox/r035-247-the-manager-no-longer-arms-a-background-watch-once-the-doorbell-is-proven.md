# Report r035: 247-the-manager-no-longer-arms-a-background-watch-once-the-doorbell-is-proven.md

- Task: 247-the-manager-no-longer-arms-a-background-watch-once-the-doorbell-is-proven.md
- Written: 2026-12-12T21:20:01.266Z

# 247 follow-up: please run this live check

r034 lists this as not tested. It needs a real manager session, so it is yours to run. Record the result in EPIC.md under "The doorbell works".

1. Be in a session started with the channel flag, on plugin 0.16.60 or later. The watch_epic result must contain a "Channel flag:" line and a "Test event: t-..." line. A "Channel: ON" line means an older plugin is loaded: update it and relaunch first.
2. Call watch_epic as the last step of a turn, start the 30-second timer the manager skill describes, and end the turn.
3. Pass: an event with kind="test" and the same id starts a turn, and you arm no watch.
4. Fail: the timer ends and the event never came. Tell the user why, arm the watch fallback, and record what the debug log says.

Also record the first time a Docker worker's report wakes you through the doorbell: that has not been seen yet either.

The organization-blocked case cannot be checked on this computer.
