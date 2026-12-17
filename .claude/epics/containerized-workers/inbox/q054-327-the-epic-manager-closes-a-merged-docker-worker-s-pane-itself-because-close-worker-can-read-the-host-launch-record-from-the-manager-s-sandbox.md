# Question q054: 327-the-epic-manager-closes-a-merged-docker-worker-s-pane-itself-because-close-worker-can-read-the-host-launch-record-from-the-manager-s-sandbox.md

- Task: 327-the-epic-manager-closes-a-merged-docker-worker-s-pane-itself-because-close-worker-can-read-the-host-launch-record-from-the-manager-s-sandbox.md
- Question file: /tmp/claude-501/q327-missing.md
- Written: 2026-12-17T15:13:21.179Z
- From session: containerized-workers-327

# Task 327: wording of acceptance criterion 4 against the existing behaviour

Criterion 4 says: "A missing launch record, or one that says host, still makes close-worker refuse; existing tests for these stay green."

The code before this task (worker-delivery.ts closeWorkerPane) and the existing green test in worker-close-280 ("closes the recorded pane by its id") do something else. With NO launch record and an epic that records the worker as Docker, close-worker CLOSES the pane. Only a host record, or an unreadable one, refuses. Task 327 did not change this.

What I need decided: is the current behaviour (no record plus a Docker epic means close) intended, so that criterion 4 reads as "a host record, or an unreadable one, still refuses; the existing tests stay green"? Or must a missing record now refuse too, which would change the 280 test and the code?

What I would otherwise assume: the current behaviour is intended. I would keep it, read criterion 4 as above, and say so in the done report.
