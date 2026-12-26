# The context report names the files behind shell reads, counts skill loads and says what queued messages are

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

On a real manager session `just context-report` put about 166,000 of 383,000 tokens of growth under commands, but only as `cat`, `sed`, `node` or `for`, and on a Docker worker about 14,800 under `queued_command`, with no way to tell what they were. Both outputs are summarised in the `## Measured outputs` part below. Extend the existing report script (built by 405) and its tests:

- Commands that read files (`cat`, `sed`, `head`, `tail`, `grep` and similar, from a fixed list) are broken down by file path.
- `node` is split into the script's file name, `node (inline)` and `node (stdin)`.
- A `for` loop is labelled by the program it runs.
- Queued messages and meta messages are split by kind, from a closed list (for example channel event, task notification, teammate message, typed user text, other).
- Each skill row shows how many times the skill was loaded, so a reload after a compaction is visible.
- For a Code Mode session, the inner Bash calls are also listed by safe command label with a count and no token figure. Their output reaches the context through `REPL`/`Poll`, so its size stays there; the script's header says so.

The report stays sizes and names only. Exactly two things are relaxed: (1) a plain file path given to a listed read command may be printed, as Read results already are; (2) the bare file name, never the folder or the arguments, of a plain unquoted script operand of `node` may be printed. When a command is not plainly understood, only the program name is printed, as today.

A skill load is one Skill call or one typed skill command whose text entered the context. It counts once even when it produced two arrivals (the tool result and the skill text as a meta message) and even when a compaction discards its size. `/name` and the Skill row are merged only when they are the same full name.

When a command line has several parts, the transcript gives one size for the whole call. Paths are printed only when every part that produces output is a listed read command (pipe filters after it are fine); the size is then shared equally over all their files and marked as an estimate. Otherwise the program name is kept and the row is marked as mixed.

Update the script's header (method, privacy, limits) and the just-commands rule line if it changes. This is a code and test change in this repository only: no plugin change and no version bump.

## Measured outputs

Manager (host, 165 requests, 3 compactions): commands ~166,075, of which `cat` ~52,439, `sed` ~21,615, `node` ~12,222, `for` ~7,793, `head` ~2,617; skill `maestro:maestro-manager` ~71,139; `meta message` ~9,881; `queued_command` ~2,952. Worker (Docker, Code Mode, 61 requests): `Poll` ~22,844, `queued_command` ~14,826, inner calls listed only as `Bash 55`.

## Acceptance criteria

- [ ] Groups plus unattributed still equal the measured growth, and the group totals of the existing fixtures do not change
- [ ] A path is printed only when it is a plain operand of a listed read command. A sed script, a grep pattern, a heredoc, a redirect target, a substitution, a variable, an environment assignment or a quoted operand with spaces is never printed; a test plants a secret in each of these places and in every new label, the inner Code Mode labels included
- [ ] `node` prints only the bare file name of a plain unquoted script operand, else `node`, `node (inline)` or `node (stdin)`. The done report lists each pinned test case that changed: expected are `node /tmp/evil.js run`, `node lib/x.cjs run` and `node lib/x.js sub`; `node scripts/my tool.mjs` stays `node`
- [ ] Several files in one command share its size equally, marked as an estimate. Tests cover a line made only of read commands, a read command followed by another command (marked as mixed, no path printed), and a read command with a pipe filter
- [ ] Queued and meta message kinds come from a closed list; an unknown shape shows as `other`, never text from the message
- [ ] Each skill row shows its number of loads as defined above. Tests cover one call with both arrivals, a typed command, and a load just before a compaction
- [ ] A Code Mode session lists its inner Bash calls by safe label with counts and no token figure, and the header states that their output is counted under REPL/Poll
- [ ] File rows under 1,000 tokens fold into one `other files` row per program, so the default output stays short
- [ ] The shapes of queued and meta messages are checked on a real transcript the worker can read (its own), and the done report says which kinds were seen for real and which only on fixtures
- [ ] The done report gives the exact `!` command for the user to run the new report on a manager transcript after landing

## Touched surfaces

- scripts/context-report.mjs
- apps/maestro/test/core/context-report-script.test.ts
- .claude/rules/use-just-commands.md (its one context-report line, only if needed)
- No version bump, no generated files. parallel OK with 403 and 408: no shared files

## Blocked by

None — can start immediately
