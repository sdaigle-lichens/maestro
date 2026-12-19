# The pure worker-image and compose-services code moves out of worker-runtime.ts into named modules, and a note ranks other large files worth splitting and proposes a file-size rule

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

A code refactor with no behaviour change, plus a note; a lib rebuild and a plugin patch version bump. worker-runtime.ts is about 3,700 lines with about 220 exports. The docker-side modules worker-services.ts and worker-prune.ts already exist and deliberately hold no pure planning code; the pure parts still sit in worker-runtime.ts: the compose-services group (parseWorkerServices, servicesProjectName, checkWorkerServices, servicesOverrideYaml and their helpers), the image-record group, and planPrune and formatPrune. Move those pure groups into new pure modules (for example worker-services-config.ts and worker-image-record.ts, plus prune planning where it fits), with worker-services.ts and worker-prune.ts importing from them; keep the docker-side modules free of pure planning code and keep their injected runner. If another split is clearly better, record why in the done report. Update every importer, or re-export from worker-runtime only where a public entry needs it. The new modules carry guard logic (worker-runtime.ts is on the guard list): the done report proposes a guarded-files.txt line for each, which the user adds. Separately, write a note under .claude/maestro-tasks/notes/ that scans the repository's source for other large files (line count, export count, unrelated concerns), ranks the ones worth splitting with the expected token saving for an agent that reads them, and proposes the text of a short project rule against large files; rules are a user-only surface, so the user adds it. Rebuild the plugin libs, bump the plugin patch version, refresh the runtime mirrors.

## Acceptance criteria

- [ ] The pure compose-services, image-record and prune-planning code lives in named pure modules; worker-services.ts and worker-prune.ts import from them and still contain no pure planning code.
- [ ] Behaviour is unchanged: existing worker, prune, services, readiness and parity tests pass without edits to their assertions.
- [ ] The done report proposes a guarded-files.txt line for each new module.
- [ ] A note ranks other large source files worth splitting, with estimated token savings, and proposes the text of a file-size rule.
- [ ] plugin.json patch bumped; libs regenerated and mirrors refreshed.

## Touched surfaces

- apps/maestro/src/core/worker-runtime.ts, new pure modules (owner: this task), worker-services.ts, worker-prune.ts
- worker-runtime importers: plugin-entries/maestro-worker-runtime.ts, plugin-entries/maestro-epic.ts, epics.ts, install.ts, worker-delivery.ts, index.ts, worker-image-inputs.ts, worker-lock.ts, worker-launcher.ts, tasks.ts, worker-readiness.ts
- tests under apps/maestro/test/core
- .claude/skills/guard-design/guarded-files.txt (proposed lines, the user adds them); a proposed rule under .claude/rules (the user adds it)
- .claude/maestro-tasks/notes/ (new note)
- plugins/maestro/scripts/lib/*.cjs (generated), .claude/scripts mirrors, plugins/maestro/.claude-plugin/plugin.json (version)
- Blocked by the merge-request side-files task (both may touch epics.ts); parallel OK with the guard-helpers task and the 361 follow-up, whichever merges second re-bumps and reruns refresh:runtime

## Blocked by

- `365-a-merge-request-or-merge-approval-request-is-refused-while-the-task-worktree-still-has-uncommitted-task-files-such-as-the-review-brief.md`
