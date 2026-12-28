# Question q090: 420-a-landing-in-a-sandboxed-session-verifies-once-and-needs-no-improvised-script.md

- Task: 420-a-landing-in-a-sandboxed-session-verifies-once-and-needs-no-improvised-script.md
- Question file: .claude/maestro-tasks/notes/420-a-landing-in-a-sandboxed-session-verifies-once-and-needs-no-improvised-script.question.md
- Written: 2026-12-28T12:58:26.088Z
- From session: token-saving-420

# 420: two landing-skill rules shortened, loop back or continue?

Blocked: routing after @reviewer (verdict SUCCESS) to @scribe.

The ticket says "No rule is dropped" for the shorter land-the-task core. The reviewer flagged two non-blocking warnings:
1. Step 6 no longer lists which lockfile means which package manager; it now says only "the lockfile's package manager".
2. Step 9 no longer says the host `merge` is never a sandbox exclusion; the reviewer says "run as printed" (merge-plan prints the command) still covers it.

Options:
- A: loop back to @backend to restore both (into the core if it stays <= 12,000 chars, else into a named reference), then re-review, then @scribe.
- B: accept as is, continue to @scribe; the done report names both.

My pick: A. It is a small change, and the ticket explicitly says no rule is dropped. If unanswered, I assume A.
