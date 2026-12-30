# Commit request: task 444 (developer skills: handle the 19 skill-gap reports)

Branch task-444, worktree /Users/samuel-d/Documents/gits/maestro-task-444, HEAD before commit 87d874a3afa16035a5e151c8685c69cc2628fdbc.

Message:
docs(skills): handle the 19 waiting skill-gap reports (task 444)

Files (staged by path):
- .claude/skills/maestro-review-checklist/SKILL.md (3892 -> 4183 bytes, +291)
- .claude/skills/maestro-review-checklist/sub-concepts/confined-commands.md (new)
- .claude/skills/workers-and-landing/SKILL.md (18567 -> 18648, +81)
- .claude/skills/guard-design/sub-concepts/pinned-runs.md
- .claude/skills/maestro-architecture/sub-concepts/herdr-relay.md
- apps/maestro/.claude/skills/plugin-libs-parity/sub-concepts/epic-bundle.md
- .claude/maestro-tasks/notes/skill-gap-outcomes-2026-12-29.md (new, outcome table)
Not committed: the q101 question side note.

This changes skills (.claude/skills/**): per the approval rules a change to skills needs the user, not the manager alone.

Checks:
- just affected-tests on the FINAL tree: 706 passed, 0 failed, 0 skipped, 11 files. HEAD 87d874a3afa16035a5e151c8685c69cc2628fdbc + working tree, write-tree a09ab609ba6a44c23324f3a39c2ed874949247e8 (git add -A on a copied index, untracked files included). This is after the last edit (the outcomes-note pointer fix "row 36" -> "row 35"). That tree also holds the q101 question side note, which won't be committed. The earlier runs on write-trees 458cdeef and 6af5c0a1 are superseded.
- just lint: ok (scribe's run after round 2).
- Review round 1: FAIL (criteria 1 and 3; findings in channels/task-444/scribe/reviewer.md). Fixed per q101.
- Review round 2: verdict SUCCESS. It checked every changed statement against the code (rg/sed). It checked the outcomes table for one row per gap of the 19 reports and no 087/092 row, the SKILL.md sizes (checklist 3892->4183, workers-and-landing 18567->18648), and that nothing under plugins/ or in source changed. Its one doubt: a wrong row pointer in the 325 brace row ("row 36" should be row 35); I corrected it in the outcomes note afterwards (a note-only change, no skill text).
- Outcomes table, 41 rows: covered 26, fixed 5, obsolete 4, left out 6.
- No file under plugins/, no source or test file changed; no version bump. Full verification left to the landing.

Found, not changed (code, outside this docs task): worker-delivery.ts:415 HERDR_PANE_ID regex has no length cap, unlike herdr-client.ts:60 ({1,32}). test-maestro frontmatter name is test-maestro-desktop (doesn't match its directory). 334 HOOK_SCRIPT_NAMES note left out.
Post-mortem: p175, p176, p177.
