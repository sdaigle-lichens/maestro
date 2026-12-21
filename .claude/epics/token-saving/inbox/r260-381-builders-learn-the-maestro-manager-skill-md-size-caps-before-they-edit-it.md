# Report r260: 381-builders-learn-the-maestro-manager-skill-md-size-caps-before-they-edit-it.md

- Task: 381-builders-learn-the-maestro-manager-skill-md-size-caps-before-they-edit-it.md
- Written: 2026-12-21T16:17:52.168Z
- From session: token-saving-381

# 381 done report

Outcome: done. Builders now learn the maestro-manager SKILL.md size caps before they edit it.
Commit: 60cc4f52c7e7b746c9e534e6683230aa74f06d19 on task-381 (user-approved commit, record at 1743468b).
Run on it: both size tests (launch-failed-355, containerized-merge-wording-189), 19/19 passed, plus just typecheck, which passed (run by @test and @reviewer on the identical uncommitted tree). full verification left to the landing.

Findings:
- New path-scoped rule .claude/rules/maestro-manager-size-caps.md. A fresh subagent that read SKILL.md was seen to load it, so the file-size.md fallback was not used. Only @backend verified this. Its own session saw no reminder on the same read, and the cause was not looked into.
- Both size tests' failure messages name the cap, the current size and the headroom.
- updating-maestro has a new size-caps section (stamped 2.34, AST regenerated).
- No move to references/. SKILL.md, the base commits and plugins/ are unchanged, so there is no version bump and no refresh:runtime.
- Host-run change: .claude/rules/** and .claude/skills/** are touched, so the merge needs the user's recorded answer.

Post-mortem: clean session, except that the first approval-request was refused (epic state.json out of date in the container) until the worker was resumed.
Suggested ticket changes: the rule's headroom one-liner reads BASE_SKILL_COMMIT with a regex, so a rename breaks it silently. A follow-up could export the constant.
