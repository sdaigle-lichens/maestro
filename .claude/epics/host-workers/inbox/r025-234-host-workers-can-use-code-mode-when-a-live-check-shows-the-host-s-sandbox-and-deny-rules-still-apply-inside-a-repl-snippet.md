# Report r025: 234-host-workers-can-use-code-mode-when-a-live-check-shows-the-host-s-sandbox-and-deny-rules-still-apply-inside-a-repl-snippet.md

- Task: 234-host-workers-can-use-code-mode-when-a-live-check-shows-the-host-s-sandbox-and-deny-rules-still-apply-inside-a-repl-snippet.md
- Written: 2026-12-14T19:01:35.642Z
- From session: host-workers-234

# 234: validation request for the live-check plan (before any work starts)

Worker paused at its confidence check (0.5): the ticket's step 1 is a live check only the user can
run (needs their login), and it decides which branch (enable host code mode, or record why it stays
Docker-only) the task takes. Blockers 231 and 237 are both merged. Nothing is claimed or changed yet.

Please validate the plan below, or redirect it, before I hand it to the user.

## Proposed probe

Run by the user, real HOME (code mode needs the login, so the throwaway-HOME rule cannot apply).
May write: ~/.claude.json, a session log under ~/.claude/projects/, and a sentinel
~/.config/maestro/approvals/__probe-234.txt only if the deny rule fails to block it. No real key is
ever read: the Read probe targets a nonexistent file name; the Bash probe lists names only.

1. `cd /home/superadmin/gits/maestro && CLAUDE_CODE_EXPERIMENTAL_CODE_MODE=1 claude` (main checkout,
   so its .claude/settings.json deny rules and the sandbox are live).
2. Ask that session to use only the REPL tool, one snippet each, showing raw output:
   - a) tools.Bash: touch ~/probe-234-sandbox (sandbox write block)
   - b) tools.Bash: ls ~/.config/maestro/keys (sandbox read block)
   - c) tools.Read of ~/.config/maestro/keys/__probe-nonexistent (Read deny rule)
   - d) tools.Write of ~/.config/maestro/approvals/__probe-234.txt (Edit deny rule)
3. Clean up: rm -f ~/probe-234-sandbox ~/.config/maestro/approvals/__probe-234.txt

## Reading

- Enforced: a/b fail with read-only or permission errors; c/d get a permission-rule denial.
- Not enforced: a/b succeed; c gives ENOENT (rule did not fire); d writes the file.
- Any one not enforced selects the ticket's step 3 (code mode stays Docker-only, reason recorded in the
  hooks sub-concept, nothing else changed).

## Questions

1. Is this probe set sufficient for the acceptance criterion, or should it also cover a snippet whose
   Bash runs an interpreter (node -e) against the keys folder?
2. Workflow once the result is in: Backend (backend, manager review, test, reviewer, scribe). OK?
