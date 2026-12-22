# A running Docker worker's done, post-mortem-add and unreachable marking succeed after the host changes its task file, the tracker or the post-mortem list

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Today the host replaces several files by rename, and a running container keeps showing their old content, so a worker command refuses with 'out of date in this container' and the user must stop the worker, refresh and resume it. Seen in this epic: the manager's answer to a worker question is written into the task file's Manager answers section, so the worker's 'done' refuses (p104, p108); 'done' also refuses whenever the host rewrites status.json for any other task (a sibling's merge, mark-merged, a landing record, sync), which is common with parallel workers; a worker's post-mortem-add refuses because post-mortem.json changed on the host (p102, p088); approval-request --unreachable finds the escalation but then refuses on a strict state.json write (p085). Make each of these succeed from a stale container without weakening what the checks protect, reusing the method task 385 used for the merge turn (the host writes a separate per-entry file under the lock besides the replaced file; a stale container reads only those, fail closed) or a narrower fix per case. Manager answers stay in the task file (decision 250: a resumed worker reads them there). The refusing code is in the hand-written tracker library and its TypeScript twin, which change together. Separately, p098 reported that host-made commits on a worker's branch were not seen in its worktree; first try to reproduce it through the normal flow (merge turn and docker-merge). If it does not reproduce, the report says it was specific to the hand-run steps of p097 and nothing is added; if it does, name the file the container misses and either fix it or name it as still needing --resume. Every refusal that remains still writes nothing. Do not edit the workers-and-landing skill: give the stale-container rule text for it in the done report, for the later skill task to apply. Plugin code, the runtime instructions a worker reads, the manager's Docker reference, tests; generated libs rebuilt, mirrors refreshed, plugin.json patch bump by whoever merges.

## Acceptance criteria

- [ ] A running Docker worker's done succeeds after the manager answers one of its questions (the host writes into its task file), with no restart (test)
- [ ] A running Docker worker's done succeeds after the host rewrote status.json for another task (test)
- [ ] A resumed worker still reads every earlier manager answer for its task from the task file and does not ask again (test)
- [ ] A running Docker worker's post-mortem-add succeeds after the host changed post-mortem.json since the container started (test)
- [ ] approval-request --unreachable in a stale container completes and records the marker the host reads (test)
- [ ] Each fixed case has a test that replaces the host file by rename after the container's view was taken; a forged, missing or mismatched per-entry record fails closed
- [ ] p098 is reproduced through the normal flow or the report says it does not reproduce and why; no wording is added for a case that does not reproduce
- [ ] The 'restart with --resume' wording in the worker instructions and the manager's Docker reference names only the cases that still need it
- [ ] The done report holds the stale-container rule text for the workers-and-landing skill

## Touched surfaces

- plugins/maestro/scripts/lib/maestro-tasks.cjs (hand-written; edit with its twin apps/maestro/src/core/tasks.ts; test/core/shared-stamp-191.test.ts compares them)
- plugins/maestro/scripts/maestro-task-status.cjs, plugins/maestro/scripts/maestro-epic.cjs
- apps/maestro/src/core/epics.ts, shared-stamp.ts, merge-turn-files.ts or a sibling module, runtime-instructions.ts (guarded files: cold review)
- plugins/maestro/skills/maestro-manager/references/containerized-worker.md
- plugins/maestro/scripts/lib/*.cjs (generated), .claude/scripts mirrors, plugins/maestro/.claude-plugin/plugin.json (version; whoever merges bumps)
- merge order 1 of this batch

## Blocked by

None — can start immediately
