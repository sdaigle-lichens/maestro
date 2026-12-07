# Report r130: 261-the-docker-worker-image-installs-just-1-46-or-later-proven-by-a-real-image-build.md

- Task: 261-the-docker-worker-image-installs-just-1-46-or-later-proven-by-a-real-image-build.md
- Written: 2026-12-07T18:13:45.867Z
- From session: containerized-workers-261

Done report: 261-the-docker-worker-image-installs-just-1-46-or-later-proven-by-a-real-image-build.md
Outcome: committed c882b9fa6fd8b3f79e0ca72cb9f211c485b2aa12 on task-261.
Verified: full suite (just verify) green on the tree before the 0.16.34 bump: 6099 passed, 14 expected fail, 0 failed. After the bump and the user's host refresh:runtime: parity 44/44 and worker-modules-216 17 passed. The commit is the same tree, without .claude/maestro.json (left out per the manager).
Change: JUST_NPM_PACKAGE rust-just@1.40.0 -> rust-just@1.59.0 (npm latest 2026-12-07, read by @backend with npm view), exact-pin tests, plugin 0.16.34, lib + mirror, two docs.
NOT PROVEN YET (criteria 1 and 2): the real image build. The user's run (from the installed app, old code) built with rust-just@1.40.0 from cache and printed no just --version. The pin comment still says "to be verified". Follow-up after the host merge: the user rebuilds the worker image from main and runs just --version in it; I then update the comment to verified and rebuild the lib.
Post-mortem: the task's first review request and one empty report (r127) were my errors; no code rework.
