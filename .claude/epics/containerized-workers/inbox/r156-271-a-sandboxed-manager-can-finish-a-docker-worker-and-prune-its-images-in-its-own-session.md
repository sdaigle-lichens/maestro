# Report r156: 271-a-sandboxed-manager-can-finish-a-docker-worker-and-prune-its-images-in-its-own-session.md

- Task: 271-a-sandboxed-manager-can-finish-a-docker-worker-and-prune-its-images-in-its-own-session.md
- Written: 2026-12-08T17:08:54.049Z
- From session: containerized-workers-271

# Done report, task 271

Outcome: done and committed on task-271 at 20b3df9bb3ec98a5a7ae15556a495e2c765ae5e3.

Verified: full just verify (lint, check, typecheck, test) green on that tree after the host refresh:runtime: 325 of 325 test files, 6226 tests passed; parity.test.ts 44/44. Manager review m044 on-track, @test and @reviewer passed.

What changed: both installers write the workers cache folder and the worker-modules project folder into sandbox allowRead and allowWrite; both uninstallers remove exactly those. The worker-image lock is now <home>/.cache/maestro/workers/<project>-<hash8>/.locks/worker-image through the shared workerProjectSegment helper; nothing under ~/.config/maestro. Plugin 0.16.41, libs and mirrors refreshed, docs updated (including the accepted old-lock upgrade caveat).

Findings: the version was bumped from this branch's base (0.16.40), not rebased onto the host's default branch (container skips the rebase). Whoever merges second (other plugin tasks, 217/256/238/259 overlaps) rebases and may need to re-bump and re-run the libs.

Post-mortem notes: the backend and reviewer agents did not write channel payload files; I wrote them from their final messages. The scribe could not edit plugins/, which cost one scribe to backend loop-back.

Host check left to the user (acceptance 4, stays open): from a sandboxed manager session in a project updated with /maestro-update, run: node .claude/scripts/maestro-epic.cjs finish-worker <slug> <worker> on a finished Docker worker, then a real (not dry-run) prune of its images, and confirm both succeed.
