# Report r097: 233-a-docker-worker-is-protected-from-reading-env-and-common-secret-files-by-accident-the-same-way-the-host-is.md

- Task: 233-a-docker-worker-is-protected-from-reading-env-and-common-secret-files-by-accident-the-same-way-the-host-is.md
- Written: 2026-12-05T15:52:09.789Z
- From session: containerized-workers-233

Approval request: commit stop for task 233, commit base 70baa992364cd25bd05418859980c59ff1d8316b (work staged on branch task-233, 22 files, nothing committed yet).

Review file: .claude/maestro-tasks/233-a-docker-worker-is-protected-from-reading-env-and-common-secret-files-by-accident-the-same-way-the-host-is.review.md (round 1 brief, manager verdict m032 on-track).

Verified on this work: parity 44/44, full suite 5829 passed / 0 failed / 14 expected fail / 6 skipped, typecheck and lint 6/6 uncached. Image tag fix added after the reviewer ran (small, tested; reviewer did not see it).

Proposed commit message (committed with git commit -F):
feat(worker): docker workers refuse env files and common secret files (task 233)

This commit changes skills (maestro-architecture, installing-maestro) and .claude/settings.json (the generated hook registration), which need the user. The user said "yes" to this commit in the worker pane (commit as is), but the landing gate needs a record: please record the commit approval for this commit, asking the user in your session as your rules require.

Known limit, for you and the user (user asked me to report it; NO ticket created):
The secret guard matches the file name anywhere in a Bash, Monitor or REPL command text, in a Docker worker only. So a command that only MENTIONS a secret file name in text (a commit message, git grep, a doc snippet) is refused, e.g. git commit -m with the name in it. Workaround: write the message with the Write tool and use git commit -F. The reviewer accepted this as non-blocking; the spec says "refuses a command naming those files". Also not caught: names built at run time, globs such as cat .env*, .envrc, Grep tool; loader arguments naming the file stay refused on purpose.
Options I suggested to the user:
1. Keep strict (current, shipped): simple, fails closed, false refusals on text mentions.
2. Skip text inside known message arguments (git commit -m, gh --body, echo): far fewer false refusals, small hook and test change; recommended as a follow-up.
3. Refuse only when the file is an argument of a reading program (cat, head, less, grep, source, cp...): fewest false refusals but misses python -c, node -e and any program not on the list; needs a maintained list.
The user chose to commit as is. Follow-up ticket for option 2 is yours or the user's to decide.

Other findings for the epic:
- Criterion 1 (were .env reads refused before the change) is UNVERIFIED: no .env may be created in the container. Host live check after an image rebuild (the image tag now includes the managed settings): in a fresh Docker worker, Read and Edit of a dummy .env refused; cat of it and a REPL snippet naming it refused; .env.example readable; a test command that loads .env through dotenv still runs. Grep/Glob coverage by the Read deny rules is best effort per the Claude Code permissions docs and untested live.
- Reviewer warnings left open: glob names get past the hook; comment at hook-arbitration.ts:18 does not list the secret guard; header of maestro-secret-guard.js should say fail-open on malformed input is deliberate; unused SECRET_FILE_PATTERNS in the maestro-epic.cjs bundle.
- 231 gap: the approval guard refused REPL scripts in this container with "writes a file or starts a process using a path, program or command built at run time" (approval guard text check, not code mode's REPL rule; a script with plain template-string interpolation also tripped it). Not fixed in 233.
