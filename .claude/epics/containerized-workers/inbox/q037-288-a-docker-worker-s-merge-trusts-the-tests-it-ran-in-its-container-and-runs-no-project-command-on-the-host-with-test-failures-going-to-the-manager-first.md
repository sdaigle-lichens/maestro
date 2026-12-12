# Question q037: 288-a-docker-worker-s-merge-trusts-the-tests-it-ran-in-its-container-and-runs-no-project-command-on-the-host-with-test-failures-going-to-the-manager-first.md

- Task: 288-a-docker-worker-s-merge-trusts-the-tests-it-ran-in-its-container-and-runs-no-project-command-on-the-host-with-test-failures-going-to-the-manager-first.md
- Question file: /tmp/claude-1000/q288.md
- Written: 2026-12-12T00:01:57.001Z
- From session: containerized-workers-288

# Question for task 288 (confidence check)

Task 288 assumes a Docker worker's container can reach the host's default-branch commit objects and rebase or merge them into its task branch (task 212 was to establish this). It says to report before building further if it cannot.

What I need: what did task 212 record on this (where, and the result)? If you know the container can reach those objects, confirm and I proceed. If unknown, I will check it myself in the container first and report before building.

I would otherwise assume: reachable, and verify it first in my worktree.
