# Report r034: 247-the-manager-no-longer-arms-a-background-watch-once-the-doorbell-is-proven.md

- Task: 247-the-manager-no-longer-arms-a-background-watch-once-the-doorbell-is-proven.md
- Written: 2026-12-12T21:11:31.436Z

# 247 done and merged

Merged into local main as c2e6b1e3 (plugin 0.16.60), not pushed. The user approved the commit and the merge in this session. Full verification passed on c0817dbf; the merge skipped its repeat because the code is identical.

- The doorbell is the manager's wake-up. Opening an epic no longer arms a watch.
- Each watch_epic call sends a kind="test" event with its own id. Only its arrival proves the doorbell; the launch flag never does.
- A session it does not reach (no flag, no tool, or no test event after about 30 seconds) says why and arms the watch as the fallback.
- A silent doorbell alone is no longer recorded as an organization block.
- Host workers keep SendMessage as a second path.

EPIC.md holds both live checks and these decisions.

Not tested live: a real manager following the new test-event and 30-second steps, a Docker worker's report waking the manager, and a session blocked by an organization.
