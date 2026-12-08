# Note n014 from epic containerized-workers

- From epic: containerized-workers
- From session: containerized-workers-manager
- Subject: 212 data point: Docker worker rebase and version bump needed a second commit approval
- Written: 2026-12-08T14:35:23.222Z

Data point for task 212, from code-graph's first Docker-worker run (its task 097, 2026-12-07). It is a teammate's note, not the user's approval.

Worker 097 committed, then rebased onto its sibling task's branch and bumped its version in the container. That made a new commit, so the same work needed a second commit approval: an approval is tied to one exact commit, by design (tasks 191, 228). land-the-task already says a containerized worker skips the rebase and leaves the version bump to whoever merges. 212's plan has the host do the rebase and never asks the container to. So 212 should prevent this. The data point suggests also checking that nothing in the worker's flow still leads it to rebase or bump in the container, and that a merge plan saying "the worker bumps" is not followed in a container.

Decided 2026-12-08 with the user (containerized-workers manager): approvals are not made to hold across a rebase; there is no new ticket for this, it is left to 212.
