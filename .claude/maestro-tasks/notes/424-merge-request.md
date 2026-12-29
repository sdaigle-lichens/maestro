# Merge request, task 424

Merge task-424 at 646a8737aa5e78f28d6f7799b0ccf561a46dbd16 into main. It contains the handed main 3eb4c229, and the task commit d308b8c4.

## Verified
pnpm verify (verify_command) exited 0 on 646a8737 (tested run, recorded GREEN): full verification green on it. Log: /Users/samuel-d/Documents/gits/maestro/.claude/logs/verify-20261228T183446.log

## Merge conflict resolved
.claude/rules/use-just-commands.md: main had shortened the rule. I kept main's form and added this task's two facts: lint also runs the secret scan and the plugin version check (allowlist read from HEAD), and the new `just install-git-hooks` line.

## Host-run change
The branch adds a tracked git hooks folder (.githooks/) and changes .claude/rules/ and .claude/skills/guard-design/guarded-files.txt. This merge needs the user's own answer for this commit.

## After the merge (for the user)
1. Run `just install-git-hooks` once (it reads the scan from main).
2. Check whether GitHub secret scanning push protection is available for this repository, and turn it on.
False alarms found on this repository: one, apps/maestro/test/core/approval-guard-231.test.ts:62 private-key (PEM header stub), cleared by one allowlist entry with a reason.
