# Report r128: 261-the-docker-worker-image-installs-just-1-46-or-later-proven-by-a-real-image-build.md

- Task: 261-the-docker-worker-image-installs-just-1-46-or-later-proven-by-a-real-image-build.md
- Written: 2026-12-07T18:12:36.721Z
- From session: containerized-workers-261

Approval request: commit stop for 261-the-docker-worker-image-installs-just-1-46-or-later-proven-by-a-real-image-build.md, on top of 2928f4819f115bcdf068239e9f32efd5feafcf87 (branch task-261). (An empty report r127 went out first by my mistake; this one replaces it.)
Review file: .claude/maestro-tasks/261-the-docker-worker-image-installs-just-1-46-or-later-proven-by-a-real-image-build.review.md

Proposed commit message: "fix(worker): pin the image's rust-just to 1.59.0 (task 261)". Body: raises JUST_NPM_PACKAGE from 1.40.0 to the newest on npm, adds exact-pin tests, plugin 0.16.34, regenerated lib and mirror, docs; the comment says the pin is pending a host image build.
Files: apps/maestro/src/core/worker-runtime.ts, apps/maestro/test/core/worker-modules-216.test.ts, plugins/maestro/scripts/lib/maestro-worker-runtime.cjs and its .claude/scripts mirror, plugins/maestro/.claude-plugin/plugin.json (0.16.34, per your message), .claude/maestro.json (runtimeVersion only), .claude/skills/maestro-architecture/SKILL.md, .claude/skills/task-queue/sub-concepts/epics.md.
Verified: full suite green before the 0.16.34 bump (just verify: 6099 passed, 14 expected fail, 0 failed). After the bump and the user's host refresh:runtime: parity 44/44 and worker-modules-216 pass.
Not yet proven: the real image build. The user's first build ran from the installed app (old pin, cached 1.40.0 layer), so there is no just --version yet. The user wants this merged so the installed app picks up the pin; after their rebuild I will update the comment to verified in a follow-up.
