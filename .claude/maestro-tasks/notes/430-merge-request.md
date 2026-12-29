Merge request: task 430, doubts, failures and skipped checks no longer count toward the 500-character reply limit.

Branch task-430 at 5566c452790485b700d80ffd84f7a6deb259af63. It contains main at 6134306b (merged in the merge turn, bookkeeping only) and the red-suite fix.
Full verification: pnpm verify passed on 5566c452. Log: /Users/samuel-d/Documents/gits/maestro/.claude/logs/verify-20261229T014631.log. full verification green on it.

What lands:
- The 500-character reply limit no longer counts doubts, failures, and failed or skipped checks. Each takes one short line, only when it could change a decision. A failed or skipped check is always named. The refused-write and blocked/unrouted-partial exceptions stay.
- The 428 reply formats are kept as a prior version. An unedited copy upgrades, trailing whitespace included, on the app, sync and installer paths.
- The agent line is 191 characters and the 200 bound is back.
- Plugin 0.16.180. The libs and .claude/scripts/lib mirrors are refreshed, and the docs are updated.

Behaviour change: unedited JSON-era report copies no longer upgrade by themselves. Only the 425 and 428 bodies are kept as priors (rule 340: 2 per agent).

Version rule: any change under plugins/maestro/ bumps plugin.json (patch). It is at 0.16.180 on this branch. If 427 or 429 merges first, bump again and rebuild.

Host-run paths changed: .claude/agents/**, .claude/skills/**, .claude/scripts/lib/**, .claude/maestro.json. The merge needs the user's recorded answer.

Host command, run in the main checkout /Users/samuel-d/Documents/gits/maestro, prints the ! line:
  node .claude/scripts/maestro-task-status.cjs excluded docker-merge '430-doubts-failures-and-skipped-checks-no-longer-count-toward-the-500-character-reply-limit.md'
