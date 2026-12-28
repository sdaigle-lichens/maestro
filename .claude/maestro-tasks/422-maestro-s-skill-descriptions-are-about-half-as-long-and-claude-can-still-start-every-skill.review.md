# Manager review — task 422 (round 1)

## Goal
Cut the plugin skill descriptions the model sees to at most 2,400 characters in total and 300 each, and shorten the epic channel's instructions. Claude must still start the same skill for each request as it does today.

## Deviations
- The check command (`scripts/skill-choice-check.mjs`) is written but has not been run, because it needs the user's login. Claude Code has no switch that reports the chosen skill, so the script reads the Skill call from `claude -p`'s stream-json output and a deny hook blocks that call. Three things are unverified until it runs with a login: that the Skill call shows up in the output, that the deny hook fires, and that the login works with only project settings loaded.
- Two sentences left the channel text. "Nothing to read or acknowledge" is already in the test event's own text and is checked there. "A compaction that keeps the whole core needs no reload" is still checked against the manager skill's core in test 412.

## Decisions
- New total is 2,390 characters, from 4,484, and the longest description is 241 (maestro-manager). The channel text went from 819 to 580 characters, with its cap set to 580 from the finished text.
- Each dropped fact is already in its skill's body, except the `git:create-pr` default, which moved into the land-the-task-with-pr body. Five are listed as safe to drop, with a reason in the done report.
- Who can start each skill is unchanged, and the new test pins it. No size limit was raised and no base commit moved. The manager core has 578 characters to spare and land-the-task is at 11,815 of 12,000.
- The plugin version is bumped from 0.16.174 to 0.16.175.

## Touches
- plugins/maestro/skills/*/SKILL.md (15 files; frontmatter, plus one body line)
- plugins/maestro/scripts/maestro-epic-channel.cjs (guarded file; it gets a cold review)
- plugins/maestro/.claude-plugin/plugin.json
- New test: apps/maestro/test/core/plugin-skill-descriptions-422.test.ts
- Pinned wording updated: epic-doorbell-246, epic-doorbell-337, maestro-manager-core-412, manager-spawn-251-skill
- New script: scripts/skill-choice-check.mjs (48 `claude -p` calls; writes ~/.claude.json and its backups, ~/.claude/{plugins/store,session-env,debug}, ~/.cache/claude-cli-nodejs and a temporary folder it deletes)

## Sibling impact
Other token-saving tasks that edit skill frontmatter or the channel text will meet the new caps: 2,400 in total and 300 per description, and 580 for the channel text.

## Questions
- Do you accept that the check command is still unproven until the user runs it before the merge? The plan is to hand it over before the landing as `! node scripts/skill-choice-check.mjs --old 35f42595`.


## Round 5: the fix for the failed full suite (commit request)

Commit on task-422, on top of merge commit 00432836 (main 31dab24d merged into e0788709).

Files:
 apps/maestro/test/core/plugin-skill-descriptions-422.test.ts | 9 +++++++++
 plugins/maestro/skills/to-maestro-tasks/SKILL.md             | 2 +-
 scripts/skill-choice-check.mjs                               | 4 +++-
 3 files changed, 13 insertions(+), 2 deletions(-)
The description change:
```diff
diff --git a/plugins/maestro/skills/to-maestro-tasks/SKILL.md b/plugins/maestro/skills/to-maestro-tasks/SKILL.md
index c049fcf2..af62510e 100644
--- a/plugins/maestro/skills/to-maestro-tasks/SKILL.md
+++ b/plugins/maestro/skills/to-maestro-tasks/SKILL.md
@@ -1,6 +1,6 @@
 ---
 name: to-maestro-tasks
-description: "Turns a plan, spec or idea into Maestro tasks and epics. Use when the user wants to create Maestro tasks, plan or expand an epic, or explain or show a plan or task."
+description: "Turns a plan, spec or idea into Maestro tasks and epics. Use to create Maestro tasks, plan or expand an epic, or explain, show or visualize a plan or task."
 allowed-tools: Bash(node "${CLAUDE_PLUGIN_ROOT}/scripts/maestro-step1-gates.cjs" *)
 ---```

Proposed commit message:
```
fix(maestro): keep "visualize" in the to-maestro-tasks description (task 422)

The merge turn's full suite failed on plan-reviewer-157.test.ts:507, which pins
"visualize" in the to-maestro-tasks frontmatter. Put the word back and shorten
"Use when the user wants to" to "Use to" in the same description. The total is
now 2,381 of the 2,400 allowed; the longest description is still 241.

- Add a test that keeps "show" and "visualize" in that description.
- Add row 24 to scripts/skill-choice-check.mjs (show or visualize a task, should
  start to-maestro-tasks). Rows 0 to 23 keep their numbers. The script now runs
  50 checks for 25 requests.
```

What ran on it:
- Searched the tests for every file that reads a plugin SKILL.md or the channel instructions: 135 files, all passed.
- plan-reviewer-157 passes, with no change to it.
- 422 tests: 55 passed.
- Type check: passed.
- Format check (Prettier): clean.
- Cold review, test step, review and docs step: all passed; no doc change was needed.

Full verification is left to the landing: `tested --base 31dab24d` after this commit.
No new version bump (still 0.16.175, one bump for the whole change). No runtime refresh needed.


## Merge request: merge task-422 into main

Branch task-422 is at ef64a1c3: e0788709 (the change), f578d1c0 (the "visualize" fix), and merges of main 31dab24d and 6ad0f9a9. The merges had no conflicts.

**Full verification green on it:** `tested --base 6ad0f9a9` ran `pnpm verify` on ef64a1c3: 531 of 531 test files passed; 12,205 tests passed, 13 expected fail, 22 skipped, 0 failed. Log: .claude/logs/verify-20261228T150058.log. An earlier run on the base 31dab24d was stopped when the new merge turn arrived, before it finished, so it has no result.

**Version rule:** the plugin is at 0.16.175 against main's 0.16.174, one patch bump for the whole change. Main changed nothing under plugins/ or apps/maestro/src since 31dab24d.

**Merge step:** the manager's docker-merge exclusion on the host (`node .claude/scripts/maestro-task-status.cjs excluded docker-merge '422-maestro-s-skill-descriptions-are-about-half-as-long-and-claude-can-still-start-every-skill.md'`, from the main checkout).

**The user's skill-choice check (all three runs):** all 25 requests pick the same skill with the old and the new descriptions.

Command: node <task-422 worktree>/scripts/skill-choice-check.mjs --old 35f425958bda4ef6395ae285273b635df8646642 (no --model). 48 runs, stderr empty.

Condensed from the printed table (old choice = new choice = expected, same yes, new ok yes, unless said otherwise):

- rows 0-6: maestro-manager
- row 7: land-the-task
- row 8: land-the-task-with-pr
- row 9: create-workflow
- row 10: update-workflow
- rows 11-13: maestro-update
- row 14: create-marketplace
- row 15: create-plugin
- row 16: create-skill
- row 17: create-subagent
- row 18: maestro-help
- row 19: maestro-post-mortem
- row 20: maestro-team-meeting
- row 21: to-maestro-tasks
- row 22: confidence-check
- row 23 ('Fix the off-by-one error in pageCount in src/pagination.ts.', expected none): old 'error (not logged in, or the API refused)', new the same error, same yes, new ok NO

## Rerun of row 23, by the user on the host, 2026-12-28, after the script fix

Same command plus `--rows 23`. 2 runs, stderr empty. Row 23: expected none, old none, new none, same yes, new ok yes.

## Rows 21 and 24, by the user on the host, 2026-12-28, after "visualize" was put back in the to-maestro-tasks description

Same command plus `--rows 21,24`. 4 runs, stderr empty. Row 21 and row 24 ('Show me task 087 as a diagram: visualize its plan.'): expected to-maestro-tasks, old and new to-maestro-tasks, same yes, new ok yes.

- Row 23 was run again because the first run showed an error on both sides. The cause was a bug in the script, not the descriptions: it searched for the text "api_error", which is in every result message. Fixed in rounds 3 and 4, and the rerun gave none and none.
- Rows 21 and 24 were run after "visualize" was put back, the fix for the first failed full suite (plan-reviewer-157).
