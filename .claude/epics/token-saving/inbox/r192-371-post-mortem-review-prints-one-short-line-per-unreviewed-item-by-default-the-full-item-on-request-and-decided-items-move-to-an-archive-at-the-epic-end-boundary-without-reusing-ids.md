# Report r192: 371-post-mortem-review-prints-one-short-line-per-unreviewed-item-by-default-the-full-item-on-request-and-decided-items-move-to-an-archive-at-the-epic-end-boundary-without-reusing-ids.md

- Task: 371-post-mortem-review-prints-one-short-line-per-unreviewed-item-by-default-the-full-item-on-request-and-decided-items-move-to-an-archive-at-the-epic-end-boundary-without-reusing-ids.md
- Written: 2026-12-19T17:00:02.658Z
- From session: token-saving-371

# Task 371 merge turn: full suite RED

**Commit:** 1f81854aa0bb2648d07667334d10fd868406ef49 on task-371 (merge of cf28f91e into d036ff6a; conflicts resolved: plugin.json 0.16.134, libs rebuilt, refresh:runtime run on the host, parity green).

**Run:** `tested 371-post-mortem-review-prints-one-short-line-per-unreviewed-item-by-default-the-full-item-on-request-and-decided-items-move-to-an-archive-at-the-epic-end-boundary-without-reusing-ids.md --base cf28f91e…` (pnpm verify). RED: 2 failed, 10539 passed. Log: /Users/samueldaigle/Documents/gits/maestro/.claude/logs/verify-20261219T165946.log

**Failures (both mine, both the same cause):**
1. test/core/containerized-merge-wording-189.test.ts > "the manager SKILL.md word count does not go up from the base (wc -w of 8bd30a42)" (372): 12686 > 12681 words.
2. test/core/launch-failed-355.test.ts > "SKILL.md is no longer than at the base commit": 79793 > 79549 chars.

**Cause:** my second backend round (your note 2) added a sentence to plugins/maestro/skills/maestro-manager/SKILL.md's boundary section about the possible second archive line. 372, merged since, caps that file at its base size.

**Proposed fix (one attempt):** shorten that SKILL.md addition so the file is no longer than at base in words and characters, keeping the detail in references/post-mortem-review.md, which already describes the archive line. No test is weakened. Then patch-commit, re-run the affected tests and `tested` again.

Full verification red on it; not approvable. Waiting for your routing.
