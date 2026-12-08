# The secret-file guard refuses a secret file name written inside a shell brace list, glued to an option, or after an @ prefix

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

The secret-file guard (the PreToolUse hook added by task 233 and loosened for stored text by task 240) decides whether a command names a secret file by matching the name between boundary characters. Worker 240's tests found three ways a command can still name a secret file without being refused, because the boundary sets do not cover them: the name as one item of a shell brace list (after an opening brace or a comma, before a comma or closing brace), the name glued directly to a short option (a -F immediately followed by the name), and the name directly after an @ prefix (the curl and gh style that reads a file). Widen the matching so all three are refused, on the host and in a Docker worker alike, failing closed. Keep the stored-text exemptions from task 240 working (a commit message, PR text or epic report that only names a secret file still passes) and avoid new false refusals on ordinary commands: add regression tests for each of the three forms plus negative tests for common look-alikes (brace lists of ordinary files, options glued to ordinary paths, @ mentions in message text). Update the hooks sub-concept of the maestro-architecture skill, removing these three cases from its list of known gaps. Includes a code change in the hand-written guard script, tests, the developer skill doc, and a plugin patch version bump.

## Acceptance criteria

- [ ] A command naming a secret file as an item of a shell brace list is refused, on the host and in a Docker worker.
- [ ] A command naming a secret file glued to a short option, with no space, is refused.
- [ ] A command naming a secret file directly after an @ prefix is refused.
- [ ] The stored-text cases task 240 allows (commit message, PR or MR text, epic report or note through a quoted heredoc) still pass, proven by the existing 240 tests staying green.
- [ ] Negative tests show brace lists, glued options and @ prefixes over ordinary file names are not refused.
- [ ] The hooks sub-concept no longer lists these three cases as known gaps, and the plugin version gets a patch bump.
- [ ] The full verification is green.

## Touched surfaces

- plugins/maestro/scripts/maestro-secret-guard.js and its .claude/scripts mirror
- apps/maestro/test/core/secret-guard tests
- .claude/skills/maestro-architecture/sub-concepts/hooks.md
- plugins/maestro/.claude-plugin/plugin.json (version, patch)
- same guard file and doc as 240: blocked by 240; version overlaps every open plugin task, whoever merges second rebases and takes the next patch

## Blocked by

- `240-a-docker-worker-can-write-a-commit-message-pr-text-or-epic-report-that-names-a-secret-file-while-a-command-that-could-read-one-is-still-refused.md`
