# Report r001: 334-the-maestro-install-update-and-uninstall-skills-are-tightened-without-losing-any-path.md

- Task: 334-the-maestro-install-update-and-uninstall-skills-are-tightened-without-losing-any-path.md
- Written: 2026-12-17T20:38:52.046Z
- From session: token-saving-334

Approval request: commit stop for 334-the-maestro-install-update-and-uninstall-skills-are-tightened-without-losing-any-path.md
Commit: on top of 752334099f870f993815c0f6a3c5baf68ea1792a (HEAD before the commit), branch task-334, worktree /Users/samueldaigle/Documents/gits/maestro-task-334.
Review file: /Users/samueldaigle/Documents/gits/maestro/.claude/maestro-tasks/334-the-maestro-install-update-and-uninstall-skills-are-tightened-without-losing-any-path.review.md. Report: /Users/samueldaigle/Documents/gits/maestro/.claude/maestro-tasks/notes/334-report.md

Files to stage (by path):
- .claude/skills/installing-maestro/SKILL.md
- apps/maestro/test/core/protected-copy-floor-319.test.ts
- plugins/maestro/.claude-plugin/plugin.json
- plugins/maestro/skills/maestro-install/SKILL.md
- plugins/maestro/skills/maestro-install/references/formatter-ignore.md
- plugins/maestro/skills/maestro-install/references/sandbox.md
- plugins/maestro/skills/maestro-uninstall/SKILL.md
- plugins/maestro/skills/maestro-update/SKILL.md
- plugins/maestro/skills/maestro-update/references/frontmatter-trap.md
- plugins/maestro/skills/maestro-update/references/workflow-drift.md
- scribe-output/installing-maestro.ast.json
- plugins/maestro/skills/maestro-install/references/installer-writes.md

Proposed commit message:
docs(plugin): tighten maestro install, update and uninstall skills (task 334)

Shrink the three skill bodies from 77,508 to 50,783 bytes without losing any
install, update, migration or removal path, user prompt or edge case. Move the
installer-writes detail into maestro-install/references/installer-writes.md,
linked with an exact read-when condition. Pin the not-an-editor guidance in
protected-copy-floor-319.test.ts, update the installing-maestro concept skill,
and bump the plugin to 0.16.109.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

Verified:
- 36 skill and installer test files: 1,011 tests passed (@reviewer re-review).
- 16 skill-text test files: 462 tests passed (@test).
- eslint and prettier clean on the changed test file.
- Frontmatter unchanged; plugin.json bumped by patch.
- The full verification is left to the landing (the tested run in the merge turn).

Note:
- This changes .claude/skills/installing-maestro/SKILL.md (a project skill), which counts as a host-run change and as a change to skills, so it may need the user's own answer.
- plugin.json is bumped to 0.16.109 on a base where it is 0.16.108. If 278 lands first, the version rule applies in the merge turn: the next patch over the default branch.
- No refresh:runtime is needed: no plugin-entries, lib or script changed.
