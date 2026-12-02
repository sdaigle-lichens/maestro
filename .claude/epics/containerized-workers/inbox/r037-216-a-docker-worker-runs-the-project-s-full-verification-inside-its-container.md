# Report r037: 216-a-docker-worker-runs-the-project-s-full-verification-inside-its-container.md

- Task: 216-a-docker-worker-runs-the-project-s-full-verification-inside-its-container.md
- Written: 2026-12-02T00:46:10.769Z
- From session: containerized-workers-216

Question (task 216, not a done report): docker is not on PATH in this worker session, so I cannot measure worker start time before/after or run a real-Docker check. Is there a docker binary or host path I should use, or should I implement by design, record the measurements as unverified, and have you or the user measure on the host? I am proceeding with the by-design option meanwhile.
