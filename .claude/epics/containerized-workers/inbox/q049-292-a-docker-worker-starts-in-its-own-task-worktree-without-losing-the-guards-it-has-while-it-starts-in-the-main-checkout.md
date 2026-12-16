# Question q049: 292-a-docker-worker-starts-in-its-own-task-worktree-without-losing-the-guards-it-has-while-it-starts-in-the-main-checkout.md

- Task: 292-a-docker-worker-starts-in-its-own-task-worktree-without-losing-the-guards-it-has-while-it-starts-in-the-main-checkout.md
- Question file: /tmp/claude-501/292-q-partial.md
- Written: 2026-12-16T20:38:49.056Z
- From session: containerized-workers-292

# Question for task 292: @backend ended with a label that has no route

@backend ended `HANDOFF: PARTIAL: parity test needs the host's ! pnpm refresh:runtime, and 3 landing-212 failures (git author identity, unrelated code) were not checked against a baseline`. No edge in the Backend workflow matches PARTIAL.

What is behind it: the build is done (typecheck, lint, check green; 1736 affected tests pass). Open: (1) parity.test.ts is red until the host runs `! pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-292 refresh:runtime` (expected, host step); (2) 3 failures in landing-212.test.ts ("merge REFUSED, could not commit the bookkeeping (Author identity unknown)"). The test sets its own identity, so this looks environmental to this container; I reran it and it still fails the same way. @backend only touched merge-trust.ts for the launch_dir field; I have not run the test against the base commit.

What I plan unless you say otherwise: treat PARTIAL as success for routing (nothing is a code defect I know of), go to the manager review now with a brief, and have @test confirm whether landing-212 also fails on the base commit. Please confirm or redirect.
