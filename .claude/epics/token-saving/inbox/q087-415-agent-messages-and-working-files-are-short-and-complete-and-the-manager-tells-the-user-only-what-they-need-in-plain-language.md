# Question q087: 415-agent-messages-and-working-files-are-short-and-complete-and-the-manager-tells-the-user-only-what-they-need-in-plain-language.md

- Task: 415-agent-messages-and-working-files-are-short-and-complete-and-the-manager-tells-the-user-only-what-they-need-in-plain-language.md
- Question file: .claude/maestro-tasks/notes/415-agent-messages-and-working-files-are-short-and-complete-and-the-manager-tells-the-user-only-what-they-need-in-plain-language.question.md
- Written: 2026-12-27T13:37:11.541Z
- From session: token-saving-415

# 415: host refresh needed before the commit request

Blocked: land-the-task step 5. Container cannot write .claude/scripts; parity.test.ts fails on 3 stale mirrors only (lib/maestro-session.cjs, lib/maestro-stop-instructions.cjs, maestro-inject-agent-context.cjs).

Need: the host runs, exactly:
`! pnpm --dir /Users/samuel-d/Documents/gits/maestro-task-415 refresh:runtime`
then replies that it ran. I then re-run the parity test and affected tests and request the commit approval.

Options: (a) run it now (my pick); (b) commit without the refresh, leaving the mirrors stale on the branch (parity red; not acceptable for landing).
If unanswered: I wait; nothing is committed.
