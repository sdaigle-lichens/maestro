# The workers-and-landing skill tells builders to list failure modes of state shared between worktrees, and states the stale-container rule after the container fixes

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Task 388's stash handling took seven review rounds; each found one more failure mode of a stash shared across worktrees (a foreign stash popped after a no-op push, a restore that exited 0 when nothing was found, refusals without the restore command in three places, a substring --grep-reflog match) (p106). Add a short rule, about 50 tokens, to the workers-and-landing project skill (not to any agent file): a change that creates, reads or removes state shared between worktrees (a stash, a ref, a lock, a shared file) lists in its first round each way that state can already exist, be missing or belong to another task, and what the code does in each, with 388 as the example. Also apply the stale-container rule text from the done report of the task that fixes the container refusals. This is the only task in the batch that edits that skill. After the edit, run the code-graph scribe re-extract for workers-and-landing and commit scribe-output/workers-and-landing.*.json. Skill text and its derived files only; no plugin change and no version bump.

## Acceptance criteria

- [ ] workers-and-landing holds the shared-state rule in one or two sentences with 388 as its example
- [ ] The stale-container rule matches what the container-refusal task shipped
- [ ] scribe-output/workers-and-landing.*.json are re-extracted and committed
- [ ] No agent file or plugin file changes

## Touched surfaces

- .claude/skills/workers-and-landing/SKILL.md, scribe-output/workers-and-landing.*.json (only this task edits them)

## Blocked by

- `391-a-running-docker-worker-s-done-post-mortem-add-and-unreachable-marking-succeed-after-the-host-changes-its-task-file-the-tracker-or-the-post-mortem-list.md`
