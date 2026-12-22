# 395 — merge approval request for 8a8c39b0368c14d3179ef1ce6f080dc7d628aeef

Merge request: task-395 at 8a8c39b0368c14d3179ef1ce6f080dc7d628aeef (= cbc751c4, the approved task commit, merged with the handed default-branch commit 7f02d73d; clean merge, no conflict) into the default branch.

## Verified
- 8a8c39b0368c14d3179ef1ce6f080dc7d628aeef: `pnpm verify` (verify_command) exit 0, VERIFY PASSED, recorded GREEN by `tested --base 7f02d73d`. Log: /Users/samueldaigle/Documents/gits/maestro/.claude/logs/verify-20261222T165101.log
- full verification green on it.

## For the host merge
- Version rule (.claude/rules/plugin-publishing.md): every change under plugins/maestro/ bumps plugins/maestro/.claude-plugin/plugin.json; this is a PATCH bump (behaviour change, no new skill/agent/command/hook event), from the version on the default branch at merge time. Not bumped on the branch, per the ticket ("whoever merges bumps").
- Host-run change: the branch changes .claude/scripts/** (mirrors), .claude/skills/** (rendered STEPS and skill docs) and .claude/maestro.json (runtimeVersion 0.16.147 -> 0.16.150 only); it needs the user's recorded answer for this commit.
- Open gap stated in report r304: a plain-text HANDOFF with no hand-back call never reaches the gate.
