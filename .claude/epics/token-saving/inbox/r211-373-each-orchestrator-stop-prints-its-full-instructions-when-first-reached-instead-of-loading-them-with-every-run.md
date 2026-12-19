# Report r211: 373-each-orchestrator-stop-prints-its-full-instructions-when-first-reached-instead-of-loading-them-with-every-run.md

- Task: 373-each-orchestrator-stop-prints-its-full-instructions-when-first-reached-instead-of-loading-them-with-every-run.md
- Written: 2026-12-19T18:48:28.479Z
- From session: token-saving-373

Merge request: task 373-each-orchestrator-stop-prints-its-full-instructions-when-first-reached-instead-of-loading-them-with-every-run.md, commit 4b40a0cebdf04f17969d9e67d1436f8840d24988 (branch task-373; contains base 36901c09).

Merge approval: APPROVED (user's recorded answer, approval-check on 4b40a0ce). tested --base 36901c09: GREEN on 4b40a0ce (full verification green on it; first run red on the flaky verify-runs.test.ts:855, rerun once as routed, passed unchanged).

Host command (run in /Users/samueldaigle/Documents/gits/maestro; it prints the exact ! line):
  node .claude/scripts/maestro-task-status.cjs excluded merge '373-each-orchestrator-stop-prints-its-full-instructions-when-first-reached-instead-of-loading-them-with-every-run.md'

Version rule: every change under plugins/maestro/ bumps .claude-plugin/plugin.json; already applied on the branch as 0.16.137 (patch over main's 0.16.136). Host-run files touched: .claude/scripts/**, .claude/skills/**, .claude/maestro.json.
Please send back the VERIFY line the host prints.
