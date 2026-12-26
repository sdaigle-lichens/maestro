# 409 — round 2 (commit stop)

## Changed
- scripts/context-report.mjs: `readOperands` rejects assignment-shaped operands (NAME=value) of every listed read command, so only the program name prints. The header's privacy paragraph names this case.
- apps/maestro/test/core/context-report-script.test.ts: planted-secret tests for awk (plain and `-f`), cat, grep and head, in for loops and in inner Code Mode Bash calls.
 .../test/core/context-report-script.test.ts        | 47 ++++++++++++++++++++++
 scripts/context-report.mjs                         |  5 ++-
 2 files changed, 50 insertions(+), 2 deletions(-)
## Did
- @backend: the fix and its tests, as the manager asked after r341.
- @reviewer: re-review SUCCESS.
- @test and @scribe were skipped: the builder wrote the requested tests, and no doc changed.

## Deviations from the ticket
None. A real file named like NAME=value is no longer named (deliberate). The parser split and the older subcommand label stay out, as directed.

## Corrections since the last round
- The manager's fix: `cat /w/a.md X=SECRET` used to print a `cat X=SECRET` row and now prints only `cat`.

## Verified
Commit: on top of b7a71ed3 (uncommitted until approved). Run on the working tree: context-report-script.test.ts 157/157 pass, maestro typecheck clean, prettier --check and eslint clean on the script. No pinned test case changed in this round. Full verification left to the landing.

## Proposed commit
HEAD before commit: b7a71ed38f2e5150712618d2f75f74016bfc178c
Files: scripts/context-report.mjs, apps/maestro/test/core/context-report-script.test.ts
```
fix(context-report): never print an assignment-shaped read operand (409)

A NAME=value operand of any listed read command (awk reads it as an
assignment) now makes the command not plainly understood: only the
program name is printed. Tests plant a secret there for awk, cat, grep
and head, in for loops and in inner Code Mode Bash calls.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```

## Merge turn (commit stop for the merge of the handed base)
Branch HEAD: 39bfee3898e53f4942428d2f477c71c7a4d88f31 (round-2 fix committed under the b7a71ed3 approval).
Next: `git -C /Users/samuel-d/Documents/gits/maestro-task-409 merge 9f2d31f494876591ff0b3b63b118dc64b00ea7fd`, then `tested --base 9f2d31f4…` (full verification), then the merge approval.

## Merge approval
Merged commit: 0b82c65946faddaa7009bc41847dbdf455e27a24 (task-409 with 9f2d31f494876591ff0b3b63b118dc64b00ea7fd merged in, cleanly, no conflicts).
Full verification: `tested --base 9f2d31f4…` ran `pnpm verify` on 0b82c65946faddaa7009bc41847dbdf455e27a24 and exited 0. It is recorded GREEN. **Full verification green on it.**
Log: /Users/samuel-d/Documents/gits/maestro/.claude/logs/verify-20261226T215835.log
Host-run file touched: .claude/rules/use-just-commands.md (one line), so the merge needs the user's recorded answer (host-run-change).
Merge plan: the host runs `node .claude/scripts/maestro-task-status.cjs excluded docker-merge '409-the-context-report-names-the-files-behind-shell-reads-counts-skill-loads-and-says-what-queued-messages-are.md'` in /Users/samuel-d/Documents/gits/maestro.
