# Report r002: 334-the-maestro-install-update-and-uninstall-skills-are-tightened-without-losing-any-path.md

- Task: 334-the-maestro-install-update-and-uninstall-skills-are-tightened-without-losing-any-path.md
- Written: 2026-12-17T20:39:38.674Z
- From session: token-saving-334

Done: 334-the-maestro-install-update-and-uninstall-skills-are-tightened-without-losing-any-path.md
Outcome: the maestro-install, maestro-update and maestro-uninstall skills are tightened. Their SKILL.md bodies went from 77,508 to 50,783 bytes, and no install, update, migration or removal path, user prompt or edge case was lost. The installer-writes detail moved to maestro-install/references/installer-writes.md, linked with an exact read-when condition. plugin.json is 0.16.109 (patch).
Commit: 6bfa2ab88a502dfcc9ed9d25ce914cdf6668b750 on task-334.
Run on it:
- 36 skill and installer test files: 1,011 tests passed (@reviewer).
- 16 skill-text files: 462 tests passed (@test).
- eslint and prettier clean on the changed test file.
Full verification left to the landing (the tested run in the merge turn).
Report: /Users/samueldaigle/Documents/gits/maestro/.claude/maestro-tasks/notes/334-report.md
Findings:
- The maestro.md re-run guarantee was dropped as obsolete: nothing installs maestro.md (checked by @backend and @test).
- The describe title in protected-copy-floor-319.test.ts still mentions the re-run guarantee (title only).
- The commit touches .claude/skills/installing-maestro/SKILL.md and scribe-output (host-run change: the merge needs the user's answer).
- Version rule for the merge turn: if 278 bumped plugin.json first, set the next patch over the default branch.
Post-mortem items: p002, p003, p004.
Suggested ticket changes: none.
