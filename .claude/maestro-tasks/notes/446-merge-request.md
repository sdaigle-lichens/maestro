# Merge request: 446 (managers compact at 140k, watch_epic reminder)

Merge task-446 at c8cf0ff52f33fc11848aa3ff4960d1d95f10c8e8 into the default branch.

- Contents: the task commit a0661574, a merge of base bf54770d (conflicts resolved by taking the default branch's side in .claude/skills/workers-and-landing/SKILL.md last-update and scribe-output/workers-and-landing.ast.json), and the red-suite fix c8cf0ff5 (one test expectation).
- Full verification green on it: `tested --base bf54770d` (pnpm verify) on c8cf0ff5 passed, recorded GREEN. Log: .claude/logs/verify-20261230T170316.log. An earlier run on c7e5250f was red on one outdated test, which the fix addressed (r412).
- Host-run files changed (they need the user's recorded answer): .claude/scripts/** (runtime refresh), .claude/skills/** (concept skills, workers-and-landing stamp), .claude/maestro.json and .claude/agent-forks.json (refresh version stamps).
- Version rule: plugins/maestro patch bump; the branch has 0.16.188. Confirm it is still above the default branch's.
- Known gap: scribe-output/workers-and-landing.ast.json is the default branch's copy. It was not regenerated (code-graph is not installed in the container), so the next `code-graph extract --all` refreshes it.
- Not checked live: /clear still sending session_title.
- Live check for the user after the plugin update: restart a manager from the app and confirm its command has --autocompact 140k and that it calls watch_epic unprompted. Also /clear a manager and confirm the reminder appears.
