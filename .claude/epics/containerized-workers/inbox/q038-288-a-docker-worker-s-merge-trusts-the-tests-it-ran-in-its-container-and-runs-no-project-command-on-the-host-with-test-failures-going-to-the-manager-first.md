# Question q038: 288-a-docker-worker-s-merge-trusts-the-tests-it-ran-in-its-container-and-runs-no-project-command-on-the-host-with-test-failures-going-to-the-manager-first.md

- Task: 288-a-docker-worker-s-merge-trusts-the-tests-it-ran-in-its-container-and-runs-no-project-command-on-the-host-with-test-failures-going-to-the-manager-first.md
- Question file: /tmp/claude-1000/q288b.md
- Written: 2026-12-12T00:03:47.570Z
- From session: containerized-workers-288

# Design confirmation for task 288 (design-check brief)

Design: a pure `merge-trust` module (apps/maestro/src/core/merge-trust.ts, plugin-entries lib) with: `tested` (worker runs verify_command in the container itself and records {commit, base, result, runtime} in status.json), `merge-turn <task> --base <sha>` (manager gives one worker the turn and the host default-branch SHA), `planTrust` (git-only | refuse+next step | needs-user), `classifyHostRun`, `decideFailure` (worker | rerun | user), attempt count per task in the epic state.json. `merge` keeps one sequence; the recorded runtime picks the git-only path (hooks and fsmonitor off, no verify_command, no landing.regenerate). Rejected: a --docker flag, a separate merge-docker command, host-side sandbox reruns, per-commit attempt counts.

Please confirm or correct:
1. Where is a task's worker runtime recorded today (claim, status.json)? If nowhere host-trusted, I add it to the record the host writes at launch, not the worker.
2. Attempt count in the epic state.json next to the redirect count: ok?
3. Workflow: I plan "Backend" (@backend, manager review, @test, @reviewer, @scribe). Right choice?
4. Task 252 overlaps the same files; I will rebase and re-bump if it lands first.
5. I will first verify in my worktree that a host commit newer than my launch base is readable by SHA and that my branch can take it in, and stop and ask if not.

I would otherwise assume: yes to all.
