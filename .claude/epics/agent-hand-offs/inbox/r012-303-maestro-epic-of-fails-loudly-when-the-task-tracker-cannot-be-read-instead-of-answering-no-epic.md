# Report r012: 303-maestro-epic-of-fails-loudly-when-the-task-tracker-cannot-be-read-instead-of-answering-no-epic.md

- Task: 303-maestro-epic-of-fails-loudly-when-the-task-tracker-cannot-be-read-instead-of-answering-no-epic.md
- Written: 2026-12-14T00:03:02.250Z
- From session: agent-hand-offs-303

# 303 done report

**Outcome:** done. `maestro-epic.cjs of` now tells an unreadable tracker apart from "no epic".

**Commit:** 9cbbe2028507 on task-303 (rebased onto main f26646e07b86). On it: `pnpm verify` (verify_command), exit 0. **Full verification green on it** (recorded with `tested`, log .claude/logs/verify-20261214T000124.log). Before that: affected tests, parity (green after `pnpm refresh:runtime`), typecheck, lint-file, Prettier all clean.

## Behaviour of `of <task>`

| Case | stdout | stderr | exit |
|---|---|---|---|
| status.json missing | empty | one line naming the tracker path, "does not exist" | 1 |
| status.json not valid JSON / not an object | empty | one line naming the path, "could not be parsed" | 1 |
| task listed, no epic | empty | none | 0 |
| task listed in an epic | slug | none | 0 |
| task the tracker does not list | empty | one line naming the task and the tracker, "does not list it" | 1 |

**Unlisted-task decision (agreed in m004): it is an error**, not "no epic". With a readable tracker, an unlisted task means a wrong project folder, a typo or a stale tracker. Pinned by `apps/maestro/test/core/epic-of-tracker-303.test.ts`.

Other tracker readers are unchanged: a strict `readTaskTrackerStrict` / `epicOfTaskStrict` is used only by `of`. The lenient `epicOfTask` is pinned as still lenient.

## Callers of `of` checked (manager direction 2)

- Template manager-review fallback: fixed. A non-zero exit, after one retry, starts the fallback, and its `## Fallback to human review` quotes the stderr line and says the tracker could not be read, never "no epic". A refused call still stops.
- Template `blocked` bullet: fixed (non-zero exit → retry once, stop and tell the user).
- Template Step 3 mark-task-done: already fine (only empty + exit 0 means no epic).
- Template Step 4/6: not applicable (they key off `done`'s output).
- `land-the-task`: fixed (new "Is the task in an epic" rule; approval check, epic report and file-in-the-way table point to it).
- `land-the-task-with-pr`: fixed (carries that rule over).
- `maestro-manager`, `to-maestro-tasks`, plugin agents, hooks and scripts: not applicable (no `of` call).
- `maestro-epic.cjs` usage comment: updated.

## Docs

`.claude/skills/maestro-architecture/SKILL.md` Fallback check line covers the non-zero exit; task-queue SKILL.md and sub-concepts/epics.md describe the strict read.

## Version

plugins/maestro plugin.json 0.16.68 -> 0.16.69 (main was still at 0.16.68 after the rebase).

## Findings / post-mortem

- The approval guard refuses every `maestro-epic.cjs` call from a worktree whose `.claude/scripts/maestro-epic.cjs` differs from the shipped copy. A task that edits that script therefore cannot run `approval-check`, `approval-request`, `report` or `post-mortem-add` itself; the user ran them. Suggested ticket: let the guard accept the worktree's own copy for the non-manager subcommands, or route these through the main checkout's copy.
- The test agent was injected a skill `fast-test-suite` that does not resolve.
- The test agent ended `HANDOFF: success` without writing its reviewer payload (could not determine the channel path); the orchestrator wrote it from the JSON.
- The task branch ref could not be updated from the sandbox; committed detached and advanced with `maestro-advance-branch.cjs` as documented.
