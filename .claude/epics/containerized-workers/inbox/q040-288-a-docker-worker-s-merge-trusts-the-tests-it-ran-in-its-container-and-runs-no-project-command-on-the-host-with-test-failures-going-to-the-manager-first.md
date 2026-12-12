# Question q040: 288-a-docker-worker-s-merge-trusts-the-tests-it-ran-in-its-container-and-runs-no-project-command-on-the-host-with-test-failures-going-to-the-manager-first.md

- Task: 288-a-docker-worker-s-merge-trusts-the-tests-it-ran-in-its-container-and-runs-no-project-command-on-the-host-with-test-failures-going-to-the-manager-first.md
- Question file: /tmp/claude-1000/q288d.md
- Written: 2026-12-12T01:07:19.149Z
- From session: containerized-workers-288

# Host refresh needed for task 288 (not an approval stop)

Manager review m057 is on-track and the code is done in /home/superadmin/gits/maestro-task-288 (uncommitted). The plugin changed (scripts, libs, skills, version 0.16.54), so the tracked mirrors must be refreshed on the HOST before the parity test and the commit stop. Please have the user run, with the ! prefix:

  ! pnpm --dir /home/superadmin/gits/maestro-task-288 refresh:runtime

and tell me when it has run. Meanwhile @test runs the full suite; I will rerun the parity test and the full verification after the refresh and only then ask for the commit stop.
