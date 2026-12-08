# Report r155: 271-a-sandboxed-manager-can-finish-a-docker-worker-and-prune-its-images-in-its-own-session.md

- Task: 271-a-sandboxed-manager-can-finish-a-docker-worker-and-prune-its-images-in-its-own-session.md
- Written: 2026-12-08T17:01:59.673Z
- From session: containerized-workers-271

Approval request: commit stop for 271-a-sandboxed-manager-can-finish-a-docker-worker-and-prune-its-images-in-its-own-session.md, commit 214ef2a76db3625380a5546c570f891e30687998 (HEAD of task-271 before committing; the work is uncommitted in /home/superadmin/gits/maestro-task-271). Review file: /home/superadmin/gits/maestro/.claude/maestro-tasks/271-a-sandboxed-manager-can-finish-a-docker-worker-and-prune-its-images-in-its-own-session.review.md

## Verified
After the host pnpm refresh:runtime: parity.test.ts 44/44 passed; full just verify (lint, check, typecheck, test) green: 325 of 325 test files, 6226 tests passed. Log: /tmp/claude-1000/verify271b.log. Manager review m044 on-track; @test and @reviewer (twice, after the plugin docs fix) passed.

## Proposed commit message
fix(workers): let a sandboxed manager finish a Docker worker and prune its images (task 271)

Install now writes the workers cache folder and the worker-modules project folder into sandbox allowRead as well as allowWrite (app installer and maestro-install.js; both uninstallers remove exactly those). The worker-image lock moves to <home>/.cache/maestro/workers/<project>-<hash8>/.locks/worker-image via the shared workerProjectSegment helper. Plugin 0.16.41, regenerated libs and mirrors, docs updated.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

## Files
Code, tests, plugin libs and mirrors, plugin skills docs, repo skills docs, scribe-output ast.json files, .claude/maestro.json runtimeVersion 0.16.41 (from the refresh), new test worker-sandbox-grant-271.test.ts. Stage by path, none of dot-env or credentials.

Acceptance 4 (sandboxed finish-worker and a real prune on the host) stays open for the user.
