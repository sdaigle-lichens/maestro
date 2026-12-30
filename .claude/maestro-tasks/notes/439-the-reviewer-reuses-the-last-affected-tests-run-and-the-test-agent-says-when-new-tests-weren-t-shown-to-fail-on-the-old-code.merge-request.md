# Merge request: 439

Merge task-439 into the default branch at commit 2103bc78dd817fe73fe70428aa9a3ba3cb3a8c5f.

- Task commit a22e7128, plus a merge of the handed default-branch commit 5035f8c1. The merge was clean and brought in only task files (440, 441 and a note).
- Full verification green on 2103bc78: `pnpm verify` exited 0 (VERIFY PASSED, recorded GREEN by `tested --base 5035f8c1`), log /Users/samuel-d/Documents/gits/maestro/.claude/logs/verify-20261229T185657.log. No SANDBOX SKIPS.
- Plugin version 0.16.186. The default branch at 5035f8c1 has no newer bump. If 437 lands first, this branch takes the next patch.
- Host-run files changed: .claude/agents/test.md, .claude/skills/maestro-review-checklist/SKILL.md, .claude/rules/use-just-commands.md, .claude/maestro.json, .claude/agent-forks.json. The merge needs the user's recorded answer for this commit.
- After the approval, the host runs: node .claude/scripts/maestro-task-status.cjs excluded docker-merge '439-the-reviewer-reuses-the-last-affected-tests-run-and-the-test-agent-says-when-new-tests-weren-t-shown-to-fail-on-the-old-code.md' (from the main checkout; it prints the `!` line).
