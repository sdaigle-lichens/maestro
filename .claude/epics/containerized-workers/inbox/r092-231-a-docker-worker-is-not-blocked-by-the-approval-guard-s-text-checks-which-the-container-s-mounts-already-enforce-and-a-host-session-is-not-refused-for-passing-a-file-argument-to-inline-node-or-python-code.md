# Report r092: 231-a-docker-worker-is-not-blocked-by-the-approval-guard-s-text-checks-which-the-container-s-mounts-already-enforce-and-a-host-session-is-not-refused-for-passing-a-file-argument-to-inline-node-or-python-code.md

- Task: 231-a-docker-worker-is-not-blocked-by-the-approval-guard-s-text-checks-which-the-container-s-mounts-already-enforce-and-a-host-session-is-not-refused-for-passing-a-file-argument-to-inline-node-or-python-code.md
- Written: 2026-12-05T14:10:03.920Z
- From session: containerized-workers-231

Task 231 done. Commit af1ecb3e16194bb89f62ae620349aba0efc240e3 on task-231 (work in 4edca1f73709783d44333d6cdeb2505ae5d66865, mirrors and runtimeVersion in af1ecb3).

Verified: the full verification (lint, check, typecheck, test) passed on the worktree with exactly this content, run before the mirror commit with the refreshed files already in the tree: 287 test files, 5757 passed, 14 expected fail, 6 skipped. The parity test passes, 44 of 44.

What changed:
1. Approval guard (approval-guard.ts): containerProtections() turns the text checks off only when it sees for itself that the approvals folder refuses a write-access test and the signing key is unreadable. It reads no environment variable. A writable or missing folder, or a readable key, keeps the checks on. Path checks on the keys folder and approvals writes stay on everywhere. Host sessions keep their verdicts.
2. After node -e or -p, python -c (and ruby -e, perl -e, php -r) the following words are arguments, not a script to read. The inline code is still judged.
3. The merge's ignored-paths check skips node_modules at any depth; other ignored paths are still reported.
Plugin 0.16.16, libs regenerated, mirrors refreshed, concept skills updated (maestro-architecture hooks, task-queue task-claims).

Findings: (a) does not hold as the ticket states it. The approval lookup verifies signatures only on user records; manager records are unsigned and in a container are protected by the read-only approvals mount. Host workers never accept an unsigned manager record (tested). (b) holds: approve and approval-escalate write only the approval record, the pending-escalation file and the stale-record removal, never the epic state file. Known limit: the epic CLI's container refusal reads MAESTRO_WORKER_RUNTIME; the recorded-manager check from 228 is what holds against a host session unsetting it.

Post-mortem notes: the guard refused plain REPL snippets that only quoted manager-only command names; the classifier blocked the guard edit until the user approved in their own words; the builder could not write the test file because its text names the recording hook; the refresh first ran in the main checkout instead of the worktree. Reviewer warnings: the key file name is hardcoded at approval-guard.ts:421 (SIGNING_KEY_FILE exists), no negative controls were run against the pre-231 code, and no Docker run was exercised.

Merge: not requested yet; asking next.
