# Report r087: 231-a-docker-worker-is-not-blocked-by-the-approval-guard-s-text-checks-which-the-container-s-mounts-already-enforce-and-a-host-session-is-not-refused-for-passing-a-file-argument-to-inline-node-or-python-code.md

- Task: 231-a-docker-worker-is-not-blocked-by-the-approval-guard-s-text-checks-which-the-container-s-mounts-already-enforce-and-a-host-session-is-not-refused-for-passing-a-file-argument-to-inline-node-or-python-code.md
- Written: 2026-12-05T01:50:50.681Z
- From session: containerized-workers-231

Question (not a done report) for task 231, before work starts.

Part 1 turns the approval guard's text checks off in a Docker worker. How may the guard decide it is in Docker?

A. Trust the MAESTRO_WORKER_RUNTIME=docker environment variable. Risk: a host session could set it and switch the checks off. The builder would report whether that is possible.
B. Use only a signal a session cannot forge, such as a container marker file or the read-only approvals mount. If none exists, leave the guard on in Docker and report why.

Which do you want? Everything else in the ticket is clear.
