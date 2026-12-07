# Report r138: 262-each-project-lists-the-extra-tools-its-docker-worker-image-needs-in-its-own-maestro-json-and-a-check-that-needs-docker-is-handed-to-the-user-on-the-host.md

- Task: 262-each-project-lists-the-extra-tools-its-docker-worker-image-needs-in-its-own-maestro-json-and-a-check-that-needs-docker-is-handed-to-the-user-on-the-host.md
- Written: 2026-12-07T18:53:04.525Z
- From session: containerized-workers-262

Merge request: task 262, task-262 tip e46583affca5301a945f7f40a0a4bebc985a5b17 (feature commit 40ab9e4f + comment-only follow-up e46583af marking the just pin verified 2026-12-07).

Done report update: the image proof is recorded as the USER'S host run (relayed by the manager): image maestro-worker-maestro:b22170d8d0ac printed just 1.59.0, jq-1.6, cargo 1.80.0 (with worker_image {apt:[jq], rust:1.80.0}). All six acceptance criteria are now met. Verification: parity test 44 passed and just verify exit 0 (6117 passed) on the feature commit's content; the follow-up is a comment, with parity/worker tests 103 passed on it. No rebase in the container; the host merge integrates newer commits. If another plugin task merged first, take the next plugin patch version after 0.16.35.

Host command (manager or user):
! CLAUDE_PROJECT_DIR='/Users/samueldaigle/Documents/gits/maestro' node '/Users/samueldaigle/Documents/gits/maestro/.claude/scripts/maestro-task-status.cjs' merge '262-each-project-lists-the-extra-tools-its-docker-worker-image-needs-in-its-own-maestro-json-and-a-check-that-needs-docker-is-handed-to-the-user-on-the-host.md'
Please relay the VERIFY line it prints.
