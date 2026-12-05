# Report r098: 233-a-docker-worker-is-protected-from-reading-env-and-common-secret-files-by-accident-the-same-way-the-host-is.md

- Task: 233-a-docker-worker-is-protected-from-reading-env-and-common-secret-files-by-accident-the-same-way-the-host-is.md
- Written: 2026-12-05T15:53:01.242Z
- From session: containerized-workers-233

Done report, task 233. Commit a766293 on task-233 (base 70baa99), 22 files, the user's commit approval recorded.

Outcome: a Docker worker now refuses Read/Edit of dotenv variants, .credentials.json, *.pem, id_rsa*, .npmrc (managed-settings deny rules) and refuses Bash/Monitor/REPL commands naming them (docker-only hook maestro-secret-guard.js); .env.example/.sample/.template/.dist stay readable; the image tag now hashes the managed settings so a rebuild applies the rules. Plugin 0.16.17, regenerated libs, mirrors refreshed by the user, user doc (herdr.md, Secrets in a worker), concept skills updated, 71 new guard tests plus one tag test.

Verified: the same content (staged, then committed unchanged as a766293) passed parity 44/44, the full suite 5829 passed / 0 failed / 14 expected fail / 6 skipped, and typecheck and lint 6/6 uncached.

NOT verified: acceptance criterion 1 (whether .env reads were refused before the change). No .env may be created in a worker. Host live check after rebuilding the image: in a fresh Docker worker, Read and Edit of a dummy .env refused; cat and a REPL snippet naming it refused; .env.example readable; a test command loading .env through dotenv still runs. Grep/Glob coverage by the Read deny rules is best effort per the Claude Code docs, untested live.

Known limits (details in report r097): text-only mentions of a secret name in a command are refused (workaround: git commit -F); loader arguments naming the file are refused on purpose; globs, run-time-built names, .envrc and the Grep tool are not caught. Follow-up options and ticket decision are the manager's and user's; no ticket created.

Post-mortem notes: the approval guard text check refused REPL scripts in this container (task 231 gap); the Backend workflow has no edge for a partial/blocked handoff, so test and docs steps were routed by hand with the user's approval; the image tag gap was found late by the scribe, after the reviewer; orchestrator sequencing slips (scribe dispatched in parallel with the backend tag fix, needing a second doc pass).

Suggested ticket changes: a follow-up for option 2 (skip text inside git commit -m / gh --body / echo arguments) if the user wants it; a fix for the 231 gap.
