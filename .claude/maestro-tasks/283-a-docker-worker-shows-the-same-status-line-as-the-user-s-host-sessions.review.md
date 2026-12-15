# Direction brief: 283, round 1

## Goal

A Docker worker shows the status line the user set at user scope on the host. At each launch and resume, the launcher adds the host's `statusLine` object, unchanged, to the launch-time settings the container already receives. No image rebuild is needed when the user edits it.

## Deviations

None from the acceptance criteria. Two additions:

- If a project settings file exists but cannot be read, no status line is carried and the launcher prints one line saying so. Launch-time settings outrank project settings, so carrying one could override what that file sets.
- A user `statusLine` without `type: "command"` and a non-empty `command` is not carried.

## Decisions

- The project files that count are the main checkout's `.claude/settings.json` and `.claude/settings.local.json`, because the worker's session starts there and both are mounted from there. The task worktree's own copies are not consulted.
- Any `statusLine` key in either file counts as set, `null` included.
- Only `<home>/.claude/settings.json` is read, not `CLAUDE_CONFIG_DIR`, the same as the image's plugin list.
- The unavailable-path notice covers `~/`, `$HOME/`, `${HOME}/` and the absolute form. Paths inside the repository or the task worktree are not reported, since they are mounted.
- jq joins the base packages and the image layout goes from 11 to 12, so each image is rebuilt once.
- Plugin version 0.16.82 to 0.16.83.

## Touches

- New core module `worker-status-line.ts`; `worker-runtime.ts`; the `maestro-worker-runtime.ts` plugin entry
- The hand-written launcher `maestro-worker-runtime.cjs`, its generated lib, `plugin.json`
- A new test file for 283, a new block in `worker-runtime-cli.test.ts`, and layout or package pins in four existing worker test files
- Still to come: the maestro-architecture docs (@scribe)

## Sibling impact

- Built on main at e1941927, which already contains 279, 285 and 287.
- 256 touches the same launcher, core file and plugin version: whichever merges second re-bumps and reruns `refresh:runtime`.
- Any sibling that also bumps the image layout needs a number above 12.
- 285's opt-in credentials rule is untouched, and no text claims that a Docker worker carries no host credential.

## Questions

- The status line command becomes part of the `docker run` arguments, so a secret typed directly into that command would be visible in the host's process list. The ticket says to carry the object as it is, so this is left as is. Is that acceptable?

## State of the work

Uncommitted, on top of e1941927. Type check, lint on touched files and affected tests pass, except two mirror-parity tests that wait for `refresh:runtime` on the host. Full verification left to the landing.

# Commit stop

## Manager review outcome

m060: on-track. 256 is already merged and in the base; the open overlap is 213. Whichever lands second brings in main, rebuilds the libs and bumps above main's version.

## Proposed commit

Branch `task-283`, on top of e1941927, 22 files:

```
feat(maestro): Docker workers show the host user's status line (283)

At each launch and resume the launcher carries the host user's statusLine
object, unchanged, in the container's launch-time settings, unless one of the
main checkout's two project settings files sets its own. One launcher line
names any path under the host home that the container does not have.

jq joins the worker image's base packages and the image layout goes to 12, so
existing images are rebuilt once. Plugin version 0.16.83.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```

## Changed

- Core: new `worker-status-line.ts`, `worker-runtime.ts`, the `maestro-worker-runtime.ts` plugin entry
- Plugin: the launcher, its generated lib, `plugin.json`, and the two refreshed copies in `.claude/scripts`
- Config: `runtimeVersion` in `.claude/maestro.json`, set by the refresh
- Tests: new `worker-status-line-283.test.ts`, five updated worker test files
- Docs: maestro-architecture, workers-and-landing, plugin-libs-parity, task-queue's `epics.md`, and three generated `scribe-output` files

## Did

- @backend: the code, its tests, the version bump and the libs
- @test: edge-case tests; no defect found
- @reviewer: passed, no blocking finding
- @scribe: the docs

## Deviations from the ticket

None from the acceptance criteria. The two additions are listed at the top of this file.

## Verified

Run on the uncommitted files that this commit will hold, on top of e1941927: type check passes; worker, parity and isolation tests 1146 passed, 6 skipped, 0 failed (55 files). Full verification left to the landing.

## Known limits

- The status line command is visible in the host's process list, so a secret must not be typed into it.
- A malformed or unreadable `~/.claude/settings.json` gives no status line and no notice. `CLAUDE_CONFIG_DIR` is not read.

## Owed by the user after the merge

Rebuild the worker image, launch a new Docker worker, and check that it shows the host status line in its herdr pane.

# Commit stop 2: bring main into task-283 (merge turn)

This approves a merge commit on the branch `task-283` only. Merging into main is asked separately, after the full suite is green.

- Branch commit: 8e72be0b0dd787313ad9f39624b9bb703aa81ab0 (the approved work, now committed)
- Merged in: f78cf3e41db7acfc94c3bff118c661e687137ae5, 5 commits of docs and bookkeeping, no code
- Message: git's default merge message

Conflicts expected from a read-only preview, all in docs:

- `workers-and-landing/SKILL.md` and `plugin-libs-parity/SKILL.md`: keep both sides' text, and set each version above main's
- The `scribe-output` files of maestro-architecture, plugin-libs-parity and workers-and-landing: generated, so regenerated from the merged skills

No code file conflicts. Main's plugin version is 0.16.82, so 0.16.83 stays.

Verified so far: type check and 1146 affected tests pass on the content of 8e72be0b. Full verification left to the landing: it runs on the merge commit, before the merge approval.

# Merge stop: task-283 into main

- Commit to merge: 45549e7e4a84d1db33c4a75cbe90c10351d9b535. It contains main at f78cf3e4; main has not moved and the merge is clean.
- Nothing is pushed.

## Merge plan

One step, which the user runs because the sandbox blocks it here:

```
CLAUDE_PROJECT_DIR='/home/superadmin/gits/maestro' node '/home/superadmin/gits/maestro-task-283/.claude/scripts/maestro-task-status.cjs' merge 283-a-docker-worker-shows-the-same-status-line-as-the-user-s-host-sessions.md
```

It commits the tracker's bookkeeping files in the main checkout (status.json, epic and review files), merges with `--no-ff`, removes the worktree `maestro-task-283` and deletes the branch `task-283`. No other local change in the main checkout is affected.

## Corrections since the last round

- Conflicts with main resolved: both sides' text kept in workers-and-landing (3.14) and plugin-libs-parity (3.64); three generated `scribe-output` files regenerated. No code changed in the merge.

## Verified

Full verification green on 45549e7e4a84 (`pnpm verify`): 7914 passed, 14 expected fail, 9 skipped, 0 failed, 389 files.

This was the second run on the same commit. The first was red on one test, `claude.test.ts` "puts the child in its own process group, so a group signal reaches its children", which timed out while the machine was under heavy load. The manager routed it as temporary and allowed one rerun. The test covers none of the changed code, but the cause of the timeout was not proven.

## Owed by the user after the merge

Rebuild the worker image, launch a new Docker worker, and check that its herdr pane shows the host status line.
