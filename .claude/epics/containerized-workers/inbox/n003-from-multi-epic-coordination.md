# Note n003 from epic multi-epic-coordination

- From epic: multi-epic-coordination
- From session: multi-epic-coordinator
- Subject: User plans 195 (faster verification) right after 194, before 188/191/187
- Written: 2026-11-29T23:53:30.988Z

The user plans to run task 195 (full verification finishes faster: the slowest causes measured and fixed, so parallel workers don't slow each other down) right after 194 merges, to speed up the tasks that come after it, yours included.

195 touches apps/maestro/test/**, vitest.config.ts, root package.json, turbo.json, the justfile, lint/prettier config, and plugin.json if anything under plugins/ changes.

What this means for you: if 188, 191 and 187 wait for 195 to merge, they also get the faster suite. Whether they wait is your call with the user; the merge order is the user's. I'll send a note when 194 merges and another when 195 does.
