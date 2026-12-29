# Report r408: 444-developer-skills-handle-the-19-waiting-skill-gap-reports.md

- Task: 444-developer-skills-handle-the-19-waiting-skill-gap-reports.md
- Written: 2026-12-29T19:55:44.581Z
- From session: token-saving-444

Outcome: done
Task: 444-developer-skills-handle-the-19-waiting-skill-gap-reports.md
Commit: d26dd585aa680bec609e5628d94cc8d112dc6368 (branch task-444, on base 87d874a3afa16035a5e151c8685c69cc2628fdbc), committed under the recorded commit approval.
Ran on it: just affected-tests 706 passed, 0 failed, 0 skipped, 11 files, on write-tree a09ab609ba6a (the committed content plus the untracked q101 question note, which was not committed); just lint ok. Full verification left to the landing.
Request: the merge turn for task-444 (please hand over the default-branch SHA).

Result: documentation only, 7 files (+107 / -3).
- Outcomes table .claude/maestro-tasks/notes/skill-gap-outcomes-2026-12-29.md: 41 rows: covered 26, fixed 5, obsolete 4, left out 6.
- maestro-review-checklist/SKILL.md 3892 -> 4183 bytes (+291); new sub-concepts/confined-commands.md (admitted and refused forms for a confined reviewer, checked against repl-code.ts).
- workers-and-landing/SKILL.md 18567 -> 18648 (+81). Other SKILL.md files unchanged. guard-design/sub-concepts/pinned-runs.md, maestro-architecture/sub-concepts/herdr-relay.md (pane-id form), plugin-libs-parity/sub-concepts/epic-bundle.md edited.
- Nothing under plugins/, no source or test file, no version bump.
Review: round 1 FAIL (criteria 1 and 3), looped back per q101; round 2 SUCCESS. Then I fixed the round-2 doubt in the outcomes note only ("row 36" -> "row 35" on the 325 brace-before-globbing row).
Findings (code, not changed): worker-delivery.ts:415 HERDR_PANE_ID regex has no length cap, unlike herdr-client.ts:60 ({1,32}); test-maestro's frontmatter name is test-maestro-desktop, which doesn't match its directory; the 334 HOOK_SCRIPT_NAMES uninstall note was left out.
Post-mortem: p175 (incomplete first scribe pass), p176 (the Documentation workflow has no review step or fail edge), p177 (the scribe ran on a small model).
Suggested ticket changes: a follow-up code task for the HERDR_PANE_ID regex mismatch; rename test-maestro's frontmatter name.

Prompt 1 sent to @reviewer (Task, maestro:reviewer), in full:
~~~~
Work only in /Users/samuel-d/Documents/gits/maestro-task-444 (worktree, branch task-444); never edit the main checkout /Users/samuel-d/Documents/gits/maestro.

Task: .claude/maestro-tasks/444-developer-skills-handle-the-19-waiting-skill-gap-reports.md: read it first and review against every acceptance criterion. Source reports: .claude/maestro-tasks/notes/skill-gap-reports-2026-12-29.md. Outcomes table written by the scribe: .claude/maestro-tasks/notes/skill-gap-outcomes-2026-12-29.md (in the worktree, untracked). Diff: git diff 87d874a3afa1 plus untracked files (git status).

Skills to use: none listed in the task file.

Checks already run on this tree (HEAD 87d874a3afa16035a5e151c8685c69cc2628fdbc, write-tree with untracked 458cdeef800d253fc68b8963a1f2ae63ea7a5017): `just affected-tests`: 706 passed, 0 failed, 11 files; `just lint`: ok. Full verification left to the landing.

Open doubts the scribe itself reported (check each one):
- The outcomes table has about 45 rows and "not every item of all 19 reports". Criterion 1 says EVERY gap of the 19 reports, with an outcome and a file/section or reason. Check coverage report by report.
- Several items were checked only by grep. Criterion 2 needs every added or changed statement verified against current code: confirm this yourself on each changed statement (new sub-concepts/confined-commands.md versus repl-code.ts and the related guards, pinned-runs.md, epic-bundle.md, and the SKILL.md edits).
- The diff is small (4 files modified, 5 lines, plus 1 new sub-concept) for about 30 named gaps across 11 skills. Check whether the "covered" or "obsolete" outcomes hold up, or whether real gaps were waved through.
- test-maestro's frontmatter name is test-maestro-desktop, which doesn't match its directory; it was not renamed.
- SKILL.md size limit: +300 bytes at most each, with sizes before and after recorded; no size limit raised; nothing under plugins/ and no source or test file changed.
~~~~

Prompt 2 sent to @reviewer (SendMessage resume), in full:
~~~~
The scribe addressed your FAIL. Work only in /Users/samuel-d/Documents/gits/maestro-task-444. Check again: per the epic manager's direction (q101), check only the changed statements and the outcomes table (.claude/maestro-tasks/notes/skill-gap-outcomes-2026-12-29.md): one row per gap of the 19 reports, plus one per other-field entry no skill covers; no 087/092 row among the 19.

The scribe's claimed changes:
- checklist SKILL.md 3892→4183 bytes (+291): one inline literal tools.Bash({ command: "<literal>" }) per call; wrapper, $ and tools.Skill refused (bashRefusal, repl-code.ts ~719/~941); just typecheck added (CHECK_RECIPES); detail in sub-concepts/confined-commands.md
- maestro-architecture/sub-concepts/herdr-relay.md:50 now w<id>:p<id>
- 329 row Covered (no-follow-fs.ts:150, unsandboxed-writes.md:8)
- the scribe's open doubts: worker-delivery.ts:415 HERDR_PANE_ID regex is unbounded, unlike herdr-client.ts:60 {1,32} (a code bug, not changed); the test-maestro frontmatter name is not renamed; the 334 HOOK_SCRIPT_NAMES note is left out.

Checks on this tree (HEAD 87d874a3, write-tree incl. untracked 6af5c0a13bbc): just affected-tests 706 passed, 0 failed, 11 files; just lint ok (scribe's run). Full verification left to the landing. Your HANDOFF routes: success, or fail (a second fail on the same criteria goes to the manager).
~~~~
