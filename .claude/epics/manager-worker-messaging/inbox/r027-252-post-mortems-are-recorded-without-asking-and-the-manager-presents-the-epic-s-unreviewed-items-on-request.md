# Report r027: 252-post-mortems-are-recorded-without-asking-and-the-manager-presents-the-epic-s-unreviewed-items-on-request.md

- Task: 252-post-mortems-are-recorded-without-asking-and-the-manager-presents-the-epic-s-unreviewed-items-on-request.md
- Written: 2026-12-12T16:36:32.683Z
- From session: manager-worker-messaging-252

Merge turn for 252-post-mortems-are-recorded-without-asking-and-the-manager-presents-the-epic-s-unreviewed-items-on-request.md: a host step is needed. Reply when it has run.

State: plain git rebase onto 57716a49 is IN PROGRESS in /home/superadmin/gits/maestro-task-252 (one commit, 6a25ce84). Resolved: plugins/maestro/scripts/maestro-epic.cjs (kept 288's merge-turn/suite-failed and 252's post-mortem-* commands), the two concept SKILL.md headers (stamped task-queue 4.42, maestro-architecture 1.98, ast.json re-extracted and applied), plugins/maestro/scripts/lib/maestro-epic.cjs rebuilt from the merged TypeScript (just plugin-libs), plugin.json set to 0.16.55.
Still conflicted, read-only for me in the container (.claude/scripts is read-only): .claude/scripts/maestro-epic.cjs and .claude/scripts/lib/maestro-epic.cjs mirrors, plus the rendered skill / maestro.json runtimeVersion.

Please have the user run on the host:
! pnpm --dir /home/superadmin/gits/maestro-task-252 refresh:runtime

Then I will: git add the resolved files, continue the rebase (a new commit, which needs its own commit approval), run this task's tests and parity only, and run `tested 252-post-mortems-are-recorded-without-asking-and-the-manager-presents-the-epic-s-unreviewed-items-on-request.md --base 57716a4998e5cea66fe34107770250c2d0aba150` once.
