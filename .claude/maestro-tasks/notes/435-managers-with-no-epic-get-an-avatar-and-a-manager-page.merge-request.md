# 435 merge request

Merge request: task 435, branch task-435 at 996e8dd2c63d2857e353eeef463b56896cbd010c (merge of handed main 432ea2c0 into e62b1aef).

- Merge conflict: only in the import list of apps/maestro/src/renderer/src/routes/manager.$key.tsx. Resolved by keeping both sides' imports; 434's question and options imports and behaviour kept. SKILL.md and utils/manager-page.ts merged automatically.
- After the merge: just typecheck passed and the manager tests passed.
- Full verification: `tested --base 432ea2c0` ran pnpm verify on 996e8dd2c63d2857e353eeef463b56896cbd010c: VERIFY PASSED, 550/550 test files, no SANDBOX SKIPS. Full verification green on it.
- Plugin libs and plugin version unchanged; no version rule applies (nothing under plugins/).
- Host command: node .claude/scripts/maestro-task-status.cjs excluded merge "435-managers-with-no-epic-get-an-avatar-and-a-manager-page.md"
- Manual check for the user after landing: each live non-epic manager shows one avatar; a reply from its page reaches the session.
