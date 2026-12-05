# A Docker worker can write a commit message, PR text or epic report that names a secret file, while a command that could read one is still refused

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

The Docker worker's secret-file guard (task 233, the plugin's maestro-secret-guard hook) refuses any Bash, Monitor or REPL call whose text names a secret file (.env and its variants, .credentials.json, *.pem, id_rsa*, .npmrc). It scans the whole command, so text that is only stored is refused too: a worker running git commit -m "tests no longer read .env", a gh pr create body that mentions .env, or an epic report written through a quoted heredoc to maestro-epic.cjs report --file - that names the file. Wanted: text that is only stored is left out of the check, using the same rule the host guardrails hook already applies (its blankMessages step): the text is skipped only when it cannot expand (no $ and no backtick) and is either the value of a flag that takes message text, never a file name, or a quoted heredoc that feeds such a command's stdin. Covered: git commit, tag, merge, stash and notes with -m/--message; gh and glab --title, --body, --notes, --description and their short forms; maestro-epic.cjs report and note with --file - (quoted heredoc) and note --subject. Not covered and still checked: echo and printf (they can redirect into a file or feed a pipe), any text with $ or backticks (so git commit -m "$(cat .env)" stays refused), a piped heredoc, and every other command. Unchanged and still accepted as limits: names built at run time, globs, .envrc and the Grep tool. The hook stays self-contained (no lib) and acts only in a Docker worker. Includes code in the hook script, user-facing messages in source if the refusal text changes, tests (each covered form allowed; $(...), backtick, unquoted heredoc with $, piped heredoc, echo and a plain cat still refused; a file tool on a secret file still refused), the hooks sub-concept of the maestro-architecture skill, the plugin version bump (patch), refresh:runtime mirrors and the parity test.

## Acceptance criteria

- [ ] In a Docker worker, git commit -m, gh pr create --body and an epic report through a quoted heredoc that name a secret file are not refused (tests)
- [ ] git commit -m "$(cat .env)", a backtick form, an unquoted heredoc containing $, a piped heredoc, echo and cat naming a secret file are still refused, as is a file tool aimed at one (tests)
- [ ] On the host the hook still exits at once without judging
- [ ] The maestro-architecture hooks sub-concept describes what is skipped and what is still checked
- [ ] Full suite green; plugin version bumped (patch), refresh:runtime run and the parity test passes

## Touched surfaces

- plugins/maestro/scripts/maestro-secret-guard.js and its .claude/scripts mirror
- tests under apps/maestro/test (secret guard)
- .claude/skills/maestro-architecture (hooks sub-concept)
- plugins/maestro/.claude-plugin/plugin.json (version)
- parallel OK with 237, 238, 239 and with 217, 218, 222, 224, 225, 230, 232 and 234 on the plugin version and mirrors: whoever merges second rebases and takes the next patch version

## Blocked by

None — can start immediately
