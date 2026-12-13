# maestro-epic of fails loudly when the task tracker cannot be read, instead of answering 'no epic'

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Today `maestro-epic.cjs of <task>` prints nothing and exits 0 when the task tracker (status.json) is missing or is not valid JSON, because the tracker reader swallows every read and parse error and returns an empty map. A worker that asks which epic its task belongs to then gets the same answer as for a task in no epic, and silently falls back to running its manager review as a human review, with nothing saying why. Task 225 measured this (its notes, Part 9: task in no epic, unknown task, missing or corrupt tracker, wrong project folder all print nothing with exit 0).

Make `of` tell an unreadable tracker apart from a task in no epic: when the tracker is missing or cannot be parsed, `of` prints a one-line reason on stderr naming the tracker path and exits non-zero. A task that is in the tracker but in no epic keeps printing nothing with exit 0. Decide, and record in the done report, whether a task the tracker does not list at all is also an error; if it becomes one, its message names the task. Other callers of the shared tracker reader keep their current behaviour: change only what `of` sees, not every reader.

The orchestrator's manager-review fallback (the step that runs `of` to find the epic's manager) must treat a non-zero exit as a fallback too, and the human review it runs must say why (the tracker could not be read), not present it as 'no epic'. Update the developer skill maestro-architecture where it says the fallback runs when '`of` prints nothing', so it covers the non-zero exit. This includes the code change, tests, the template or skill text the orchestrator reads, a patch bump of the plugin version, regenerated plugin libs if a generated source changes, and the user's `pnpm refresh:runtime` then the parity test.

## Acceptance criteria

- [ ] With status.json missing, `of <task>` exits non-zero and prints one stderr line naming the tracker path; stdout is empty
- [ ] With status.json present but not valid JSON, `of <task>` exits non-zero and prints one stderr line naming the tracker path and that it could not be parsed
- [ ] A task listed in the tracker with no epic still prints nothing and exits 0; a task in an epic still prints the slug and exits 0
- [ ] The done report states the chosen behaviour for a task the tracker does not list, and a test pins it
- [ ] The orchestrator's manager-review fallback treats a non-zero `of` as a fallback, and the human review it runs names the unreadable tracker as the reason
- [ ] The maestro-architecture skill's fallback line covers the non-zero exit, not only 'prints nothing'
- [ ] Plugin version bumped (patch); parity test green after `pnpm refresh:runtime`; full verification green at the landing

## Touched surfaces

- plugins/maestro/scripts/maestro-epic.cjs (the of subcommand) and its .claude/scripts mirror
- possibly apps/maestro/src/core/tasks.ts or the epics plugin-entry source (a tracker read that reports its error) and the generated plugins/maestro/scripts/lib bundles
- the orchestrator template or maestro skill text for the manager-review fallback, and the rendered orchestrator in this repo
- .claude/skills/maestro-architecture/SKILL.md (fallback check line)
- tests under apps/maestro/test/core
- plugins/maestro/.claude-plugin/plugin.json (version): shared, whoever merges second rebases and takes the next patch
- Parallel OK with containerized-workers 213 (also edits apps/maestro/src/core/tasks.ts, a different function): whoever merges second rebases
- Follow-up of 225 (its notes, Follow-ups 1 and 4); blocked by 225 because 225 rewrote the orchestrator text this task updates

## Blocked by

- `225-the-orchestrator-dispatches-the-test-agent-in-narrow-batches-and-treats-a-stop-without-a-handoff-line-as-missing-not-done.md`
