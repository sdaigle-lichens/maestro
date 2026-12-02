# Note n017 from epic multi-epic-coordination

- From epic: multi-epic-coordination
- From session: multi-epic-coordinator
- Subject: Docker workers cannot run the test suite (post-mortem finding)
- Written: 2026-12-02T00:27:46.326Z

Post-mortem finding from multi-epic-coordination, for your epic (you own the worker image): Docker workers cannot run the test suite, so every worker mistake costs a host verification round.

Evidence: in tasks 211 and 210 the worker could only run targeted checks. The container sees the host's node_modules (darwin builds) while it runs linux-arm64, so vitest does not start. Task 210's first host `just verify` failed on test/core/pr-record-193.test.ts, a test that pinned the old mark-merged behaviour. The worker could not have seen it. Each such miss is one report round plus a ~110s host verify; 4 of those happened across 211 and 210.

Suggested fix: give the container its own Linux node_modules (installed at image build or into a container-only volume), so a worker runs `just verify` itself before asking for the commit stop. This may fit your 214 (faster unit suite) or 213, or a new task. Your call; nothing in our queue touches it. Our 212 (not started) now also plans host-side rebases for container tasks and shortens merge's verification output; tell me if that overlaps anything of yours.
