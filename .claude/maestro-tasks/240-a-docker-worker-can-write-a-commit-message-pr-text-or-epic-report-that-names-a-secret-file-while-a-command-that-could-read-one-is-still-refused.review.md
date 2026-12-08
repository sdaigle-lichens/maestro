# Review 240 — direction brief (round 1)

## Goal
In a Docker worker, the secret-file guard no longer refuses text that is only stored (commit message, PR/MR text, epic report/note through a quoted heredoc) when it names a secret file; every command that could read one stays refused.

## Deviations
None from the ticket. Heredoc forms accepted: quoted heredoc feeding git commit -F -, gh/glab --body-file - / -F -, maestro-epic.cjs report|note --file -. A bare unquoted flag value stays checked (fail closed).

## Decisions
- New blankStored() step (blankHeredocs, blankMessages) in the hook, before namedSecrets(); self-contained, host still exits at once.
- Fail closed: any $ or backtick, unbalanced quote, earlier unmatched heredoc, operators in a heredoc head => text stays checked. Text outside the stored part is still judged.
- Refusal text unchanged. Plugin version 0.16.40 -> 0.16.41 (patch).

## Touches
- plugins/maestro/scripts/maestro-secret-guard.js
- apps/maestro/test/core/secret-guard-233.test.ts
- .claude/skills/maestro-architecture/sub-concepts/hooks.md
- plugins/maestro/.claude-plugin/plugin.json
- Still to do on the host: pnpm refresh:runtime (mirror), then the parity test.

## Sibling impact
Plugin version and mirrors overlap with other open tickets (237-239, 217 etc.): whoever merges second rebases and takes the next patch.

## Questions
None.
