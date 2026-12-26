# Report r341: 409-the-context-report-names-the-files-behind-shell-reads-counts-skill-loads-and-says-what-queued-messages-are.md

- Task: 409-the-context-report-names-the-files-behind-shell-reads-counts-skill-loads-and-says-what-queued-messages-are.md
- Written: 2026-12-26T21:51:07.279Z
- From session: token-saving-409

# 409 done report

Outcome: done. Backend path: @backend → manager review (m055, on-track) → @test → @reviewer → @scribe. No handoff problems.

Commit: b7a71ed38f2e5150712618d2f75f74016bfc178c on task-409. It changes scripts/context-report.mjs, apps/maestro/test/core/context-report-script.test.ts and .claude/rules/use-just-commands.md.

Run on it: pnpm --filter maestro exec vitest run test/core/context-report-script.test.ts, 151/151 pass. pnpm --filter maestro typecheck is clean, and just lint-file is clean on both code files. The reviewer passed it.
full verification left to the landing (the merge turn's tested run).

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

Post-mortem: none recorded (clean session).
Suggested ticket changes: none. Possible follow-ups: reject assignment-shaped operands such as X=SECRET after a read command; split the command parser out of context-report.mjs (now ~1,084 lines).
