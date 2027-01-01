# 460: post-mortem items and follow-up ideas, for review

Task 460 is merged into local main (`9f5a3279`, plugin 0.16.196), not pushed. No fix below is chosen, applied or approved by the user.

## Post-mortem items

Same four as the `## Post-Mortem` section of the 460 task file, with evidence.

1. Replacing the old list of places in `explore-fixes.md` with a pointer dropped its instructions for editing orchestrator text and for running `/maestro-update` after a hand edit of `maestro.json`. Found by the code review, after three test rounds had passed. Cost: one more build, test and review round, and a second `refresh:runtime` (also needed because 457 took 0.16.195).
2. The replay report failed the review. A rewrite lost the list of what was removed from the copy; pointer sizes counted one physical line; the search size was measured with absolute paths (28,146 bytes instead of 23,037). Cost: part of the same extra round.
3. The first test hand-off said "pass" although the check of the replay agents' logs, an acceptance criterion, was not done. The sandbox blocks Bash from reading subagent transcripts, so the user ran the check twice.
4. Sharpening the guide's "Nothing" entry made it win too often (a regression test of the bug just fixed counted as "already covered"). Cost: one more build and test round.

## Follow-up ideas

1. The guide's second past-fix search grows by about 470 bytes per decided item (23,037 bytes in total at 38 items). After about 25 more it may pass the Bash tool's output limit; that limit was not tested. Idea: narrow the search.
2. The team meeting's last step names agent, skill and workflow changes for `/maestro-update`, not a change to the start or end skills. Older than 460; `apply-kinds.md` now has the general rule.
3. Weak evidence in the replay: no screenshots (456), 399 and p054 were not replayed on the final guide text, and the p054 copy lacked the route and held a hint. The reviewer found no proof of a guide weakness. Idea: watch the guide's first real uses instead of replaying again.

Details: `460-replay.md`, `460-log-check.txt` and `460-log-check-2.txt` in this folder.
