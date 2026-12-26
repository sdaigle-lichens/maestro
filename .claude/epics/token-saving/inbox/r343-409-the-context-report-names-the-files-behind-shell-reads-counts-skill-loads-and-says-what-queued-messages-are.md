# Report r343: 409-the-context-report-names-the-files-behind-shell-reads-counts-skill-loads-and-says-what-queued-messages-are.md

- Task: 409-the-context-report-names-the-files-behind-shell-reads-counts-skill-loads-and-says-what-queued-messages-are.md
- Written: 2026-12-26T21:54:53.997Z
- From session: token-saving-409

# 409 done report (round 2)

Outcome: done. The manager's fix after r341 is in. Path for this round: @backend (fix) → @reviewer re-review SUCCESS. @test and @scribe were skipped as moot: the builder wrote the requested tests, and no doc changed.

Commit: 39bfee3898e53f4942428d2f477c71c7a4d88f31 on task-409 (on top of b7a71ed3). Branch task-409 now holds b7a71ed3 and 39bfee38.

Change: an assignment-shaped operand (NAME=value) of every listed read command now makes the command not plainly understood, so only the program name prints. `cat /w/a.md X=SECRET` prints `cat`. Tests plant a secret there for awk (plain and -f), cat, grep and head, in for loops and in inner Code Mode Bash calls. No pinned test case changed in this round. The parser split and the older subcommand label stay out, as directed.

Run on it: context-report-script.test.ts 157/157 pass, maestro typecheck clean, prettier --check and eslint clean on the script.
full verification left to the landing (the merge turn's tested run).

The four items from r341 are unchanged and still apply (pinned cases, message kinds real vs fixture, the ! command, the rule-line change):

## Items the manager asked for (r339 follow-up)

**(1) Pinned test cases that changed (old → new label):**
| Command / case | Old | New |
|---|---|---|
| `node /tmp/evil.js run` | `node` | `evil.js` (ticket-expected) |
| `node lib/x.cjs run` | `node` | `x.cjs` (ticket-expected) |
| `node lib/x.js sub` | `node` | `x.js` (ticket-expected) |
| `node lib/x.mjs sub` | `node` | `x.mjs` (not listed in the ticket; same rule) |
| plain meta message row | `meta message` | `meta message: other` |
| Code Mode skill row (`pdf`) | no `loads` | `loads: 1` |
`node scripts/my tool.mjs` stays `node`; the group totals of the existing fixtures don't change.

**(2) Message kinds, real vs fixture** (worker's own transcripts, shapes only):
- Seen for real: meta `skill text` (from a Skill call and from a typed command), queued `typed user text`, queued `task notification`.
- Fixtures only: channel event, teammate message, system reminder, local command, typed command, other. (`Code Mode event` was seen only inside queue-operation lines, which the report doesn't count.)

**(3) After landing, on a manager transcript (host):**
`! just context-report ~/.claude/projects/-Users-samuel-d-Documents-gits-maestro/<manager-session-id>.jsonl`
(or the newest one: `! just context-report "$(ls -t ~/.claude/projects/-Users-samuel-d-Documents-gits-maestro/*.jsonl | head -1)"`)

**(4) Rule line changed:** `.claude/rules/use-just-commands.md`, the `just context-report` line now reads "read-only, sizes and names only, plus the plain file paths of listed read commands and node's bare script file name". This is a `.claude/rules/**` file, so the merge needs the user's recorded answer.

**Open follow-ups (reviewer warnings, not blocking):** `cat a.md X=SECRET` prints `X=SECRET` as a path (the shell reads it as a file operand; rejecting assignment-shaped operands is cheap hardening). A project script's lowercase subcommand (`node scripts/x.mjs sub` → `x.mjs sub`) already printed before this change, from an older pinned test.

Post-mortem: none recorded.
