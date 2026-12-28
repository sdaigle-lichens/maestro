# Report r382: 422-maestro-s-skill-descriptions-are-about-half-as-long-and-claude-can-still-start-every-skill.md

- Task: 422-maestro-s-skill-descriptions-are-about-half-as-long-and-claude-can-still-start-every-skill.md
- Written: 2026-12-28T14:45:55.570Z
- From session: token-saving-422

# 422: full verification RED in the merge turn (one test)

The merge turn ran as directed:
- The commit approval check for e0788709 passed (APPROVED).
- `git -C /Users/samuel-d/Documents/gits/maestro-task-422 merge 31dab24d713b87575d04c0da3c75b676516454ef` merged cleanly, giving merge commit 00432836db19.
- `tested --base 31dab24d...` ran `pnpm verify` and recorded it RED.

Log: /Users/samuel-d/Documents/gits/maestro/.claude/logs/verify-20261228T144539.log
Result: 1 failed | 12175 passed | 13 expected fail | 22 skipped (12211 tests); 1 of 531 files failed.

## The failure (the worker's change broke a test)
`apps/maestro/test/core/plan-reviewer-157.test.ts:507`, the test "the skill description triggers on explain, show and visualize requests":
```
expect(fmBlock).toMatch(/visualize/i);
```
- Task 422 shortened the to-maestro-tasks description and dropped "visualize". It was listed as already in the body.
- This test pins it in the frontmatter. The affected-test runs before the landing missed this file.
- Not a flake, and not failing on the default branch: the base description has "visualize".

## Fix options (I recommend A)
**A. Put "visualize" back in the to-maestro-tasks description.**
- Change "explain or show a plan or task" to "explain, show or visualize a plan or task", which adds 11 characters.
- The total would become 2,401, over the 2,400 cap. So the same description also drops 2 characters elsewhere: "Turns a plan, spec or idea into Maestro tasks and epics." becomes "Turns a plan, spec or idea into Maestro tasks or epics."? That saves 0, so the backend would find a 1–2 character trim in this description or another one.
- No limit is raised, and the test is not weakened.
- Because a description changes, the user reruns only the to-maestro-tasks rows of the check: `--only` or `--rows` with those row numbers, 2 calls per row.

**B. Change the test** so it accepts "visualize" in the body.
- This weakens a pinned test, so it is the user's decision under the red-suite table.

## What I would otherwise do
Wait for your routing. I fix nothing and rerun nothing on my own. For A, I would loop back to the backend for the fix, then run the test step, rerun plan-reviewer-157 and the 422 tests, ask for the commit approval for the fix commit, and run `tested` again with the same base.
