# A resumed Docker worker starts with the Code Mode its kept conversation was launched with, even after a fresh relaunch changed it

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Observed 2026-12-07 in acces-portail-email (worker for task 046): resuming a Docker worker failed on the first try. Its kept conversation had run in Code Mode, but the epic's worker record said code_mode false, so the launcher resumed without Code Mode and Claude refused to resume. Deleting the worker record let the launcher fall back to the current maestro.json and the resume worked.

Cause, confirmed by the manager by reading the code: on --resume the launcher (plugins/maestro/scripts/maestro-worker-runtime.cjs, the `run` command, around the `187` Code Mode comment) takes Code Mode from the epic's worker record (recordedWorker). That record is first-write-wins (apps/maestro/src/core/epics.ts addWorker: `existing.code_mode ??= launch.code_mode`), so a worker first launched with Code Mode off and later relaunched fresh with it on keeps code_mode false. Assumed, not verified: that is the sequence that happened for 046.

Wanted: a resume always uses the Code Mode that the kept conversation it resumes was actually started with. Suggested design (the builder may choose another that meets the criteria): every launch that starts a NEW conversation saves its Code Mode beside the kept conversation (the worker's transcript directory, which the resume already reads to find the session id), and --resume reads it from there; the epic worker record keeps its first-write-wins approval settings (manager_approval, approvals_in_manager are deliberately fixed at first launch and must not change) and only displays code_mode. A resume with no saved value (conversations kept before this change) falls back to the worker record, then to maestro.json, as today. When the resolved Code Mode needs a full model id, the existing model resolution still applies.

Also: a refused resume whose cause is a Code Mode mismatch should say so in one line naming where the launcher took the value from, instead of leaving the user to delete the record.

Includes code in the launcher and its generated lib source (apps/maestro/src/core plugin-entries / worker-runtime.ts, epics.ts as needed), tests, the generated libs and .claude/scripts mirrors refreshed (pnpm refresh:runtime, handed to the user from a sandbox), the docker-workers / maestro-architecture docs that describe resume and Code Mode, and a plugin.json patch bump.

## Acceptance criteria

- [ ] A test: a worker launched fresh with Code Mode off, then relaunched fresh (new conversation) with Code Mode on, then resumed, resumes with Code Mode on.
- [ ] A test: a worker launched with Code Mode on and resumed after maestro.json turned Code Mode off still resumes with Code Mode on (the conversation's own value wins over the current config).
- [ ] A resume of a conversation kept before this change falls back to the worker record, then to maestro.json, and says which source it used.
- [ ] manager_approval and approvals_in_manager in the worker record stay first-write-wins; a test shows a fresh relaunch does not change them.
- [ ] The docs that describe resume and Code Mode state where the resumed Code Mode comes from.
- [ ] Plugin patch bump; libs and .claude/scripts mirrors refreshed and the parity test passes; just verify green.

## Touched surfaces

- plugins/maestro/scripts/maestro-worker-runtime.cjs and its .claude/scripts mirror
- apps/maestro/src/core/worker-runtime.ts, apps/maestro/src/core/epics.ts, plugin-entries sources and generated plugins/maestro/scripts/lib/*.cjs (generated)
- docker-workers / maestro-architecture docs on resume and Code Mode
- plugins/maestro/.claude-plugin/plugin.json and .claude/maestro.json runtimeVersion (version)
- Overlaps 263 (launcher script, generated libs, plugin.json): merge order 263 then 264; 264 rebases

## Blocked by

None — can start immediately
