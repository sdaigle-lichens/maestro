# Report r173: 274-the-secret-file-guard-refuses-a-secret-file-name-written-inside-a-shell-brace-list-glued-to-an-option-or-after-an-prefix.md

- Task: 274-the-secret-file-guard-refuses-a-secret-file-name-written-inside-a-shell-brace-list-glued-to-an-option-or-after-an-prefix.md
- Written: 2026-12-10T15:17:12.216Z

Approval request: commit stop for 274-the-secret-file-guard-refuses-a-secret-file-name-written-inside-a-shell-brace-list-glued-to-an-option-or-after-an-prefix.md, on commit dae65116cf47d037da038b6825d35eac43843b72 (base; work uncommitted in /home/superadmin/gits/maestro-task-274, branch task-274, already rebased on main dae65116).

Proposed commit message:
fix(plugin): secret-file guard refuses a secret name in a brace list, glued to an option, or after @ (task 274)

Files: plugins/maestro/scripts/maestro-secret-guard.js, .claude/scripts/maestro-secret-guard.cjs (mirror), apps/maestro/test/core/secret-guard-274.test.ts (new, 75 tests), .claude/skills/maestro-architecture/sub-concepts/hooks.md, plugins/maestro/.claude-plugin/plugin.json and .claude/maestro.json (0.16.45 -> 0.16.46 on top of main).

Verified: refresh:runtime run by the user after the rebase; just verify exit 0 on this code; parity 44/44; reviewer SUCCESS after one fix round (digit/underscore-glued option). Known accepted gap: a name preceded by a non-boundary character before the dash.
