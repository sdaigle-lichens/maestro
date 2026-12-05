# Report r090: 231-a-docker-worker-is-not-blocked-by-the-approval-guard-s-text-checks-which-the-container-s-mounts-already-enforce-and-a-host-session-is-not-refused-for-passing-a-file-argument-to-inline-node-or-python-code.md

- Task: 231-a-docker-worker-is-not-blocked-by-the-approval-guard-s-text-checks-which-the-container-s-mounts-already-enforce-and-a-host-session-is-not-refused-for-passing-a-file-argument-to-inline-node-or-python-code.md
- Written: 2026-12-05T14:01:43.392Z
- From session: containerized-workers-231

Task 231 is committed on task-231 as 4edca1f73709783d44333d6cdeb2505ae5d66865.

The .claude/scripts mirrors need the host refresh: someone must run pnpm refresh:runtime on the host in the main repository folder, then the parity test, before the full suite can be green. This container cannot write those paths. I have also asked the user in this session. I will rerun the parity test and the full suite once it is done, then send the done report and ask for the merge approval.

Not yet verified green: the unit suite passes except the two parity tests, which fail only because of the stale mirrors.
