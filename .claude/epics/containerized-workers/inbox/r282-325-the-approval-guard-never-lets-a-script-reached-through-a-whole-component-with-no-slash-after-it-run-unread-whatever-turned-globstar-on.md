# Report r282: 325-the-approval-guard-never-lets-a-script-reached-through-a-whole-component-with-no-slash-after-it-run-unread-whatever-turned-globstar-on.md

- Task: 325-the-approval-guard-never-lets-a-script-reached-through-a-whole-component-with-no-slash-after-it-run-unread-whatever-turned-globstar-on.md
- Written: 2026-12-17T15:54:23.155Z
- From session: containerized-workers-325

Ticket request from task 325, approved by the user in this pane: please queue post-mortem p058 as a new task in the containerized-workers epic, blocked by 325.

What: task 322's no-zsh RECURSIVE rule in shellExpand (apps/maestro/src/core/approval-guard.ts) tests the word as written, so a word whose braces produce `**` is not refused as recursive when zsh is missing. Example: `bash {*,}*/run.sh` becomes `**/run.sh`, and plain bash reads it one level only. Docker workers have no zsh, so this hits exactly this epic's workers.

Suggested approach: apply the RECURSIVE test to the brace-expanded words that 325's BRACE_EXPANDER (bash, set -f) already produces, failing closed when the brace run fails. Words without braces behave exactly as before.

Acceptance: brace forms such as `{*,}*/run.sh` and `d/{*,}*/x` are unread when zsh is missing (zsh-independent unit tests through setExpanderPaths); 322's and 325's existing tests stay green; libs rebuilt, plugin.json patch bump, a refresh handed to the user, parity green.

Blocked by 325: same function, and it reuses 325's brace expansion.
