# Direction brief: 291, round 1

## Goal

Documentation only, per the user's 2026-12-11 decision: wherever a reader chooses or runs a worker, say that a host worker is not isolated from the main checkout and that a Docker worker is the isolated runtime. Correct any text that claims or implies otherwise. No change to the prepare command's grant, the guards or the Docker launcher.

## Deviations

- `herdr.md` section 5: the Docker mount list was out of date against the launcher (it said branch refs stay writable), so it was corrected as well. The ticket did not name this file.
- `maestro-manager/SKILL.md`: "A worker started before the grant exists ... cannot commit" was replaced. It now says that worker runs without the grant, because "cannot commit" was never tested.
- The app's `/maestro` page text was left alone: it does not imply isolation.

## Decisions

- The published docs give what a host worker can write, the platform and date, and what was not tested. The probe history and rejected approaches go only in the developer skills.
- Two script messages changed, text only: the `commit grant written to` output of the prepare command, and the worktree note injected into subagents ("its own git worktree" instead of "an isolated worktree").
- "Worktree isolation (`074`)" stays as the name of the feature that separates concurrent sessions. The developer skills will say that it does not confine them.
- The published docs also state that the write guard covers Write and Edit calls, not shell commands, so it is not isolation.

## Touches

- Published docs: `maestro-install/references/sandbox.md` (new section), `maestro-install/references/herdr.md` (section 5), `maestro-manager/SKILL.md` (step 4)
- Scripts, messages and comments only: `maestro-task-status.cjs`, `maestro-inject-agent-context.js`
- `plugin.json`: 0.16.61 to 0.16.62
- Still to come, at the scribe step: developer skills `task-queue`, `maestro-architecture`, `guard-design`, `workers-and-landing`. One false claim remains there until then (`task-queue/sub-concepts/epics.md`: a session in the worktree "loads only that file").

## Sibling impact

- 293 and 294 are already on this branch's base; the commit flow described is the one 293 merged.
- 222 and 288 share the manager, task-queue and maestro-architecture skills and the version number: whoever merges later re-bumps.
- The user must run `refresh:runtime` in this worktree, because the mirrors of the two scripts are stale. `parity.test.ts` fails until then. Nothing is committed.

## Questions

None.

## Commit stop (after all agent steps)

### Changed since the direction brief

- The reviewer failed two published sentences that promised too much; both were reworded and passed the second review. `sandbox.md`: the write guard applies only once the worker has claimed its task. `herdr.md`: a Docker worker's git hook guards other branches against git commands only, and the default branch's ref file is read-only only under two conditions.
- The same Docker branch-ref overstatement, older than this task, was corrected in `maestro-manager/SKILL.md`.
- Tests: new `worker-docs-291.test.ts` (links between the three pages resolve), plus assertions in `worker-worktree-204.test.ts` and `worktree-isolation.test.ts`.
- Developer skills: the full probe record is in `guard-design`; `task-queue`, `maestro-architecture` and `workers-and-landing` link to it. The false "loads only that file" claim in `epics.md` is corrected. The four skills got major version bumps, the tool's default. These skill edits came after the reviewer step, so no agent reviewed them; the main session read the `guard-design`, `task-queue` and `workers-and-landing` diffs and had one unsupported sentence removed.

### Verified

Uncommitted tree on top of 58bc5d0a: four affected test files (111 tests, parity included), `just check` and `just typecheck` pass. The earlier wider affected run (28 files, 588 tests) passed before the skill edits. Full verification left to the landing.

### Proposed commit message

```
docs(maestro): say a host worker is not isolated and Docker is the isolated runtime (291)

The published docs, the manager skill and two script messages no longer imply
that a host worker can write only its own worktree. They state what it can
write, as observed on Linux with the Claude Code version of 2026-12-11, and
what was not tested. The Docker mount list and its branch-ref limits are
corrected. guard-design records the probe findings and rejected approaches.

No behaviour change. Plugin 0.16.62.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```

Files: the 22 modified files and the new `worker-docs-291.test.ts`, staged by name.

## Merge stop

Commit 9b0398b4a820f49257cbb743cf8ce5b794aff531 on task-291, directly on main 58bc5d0a (not behind, merges clean). Full verification green on it: `tested --base 58bc5d0a` recorded GREEN (the user's run outside the sandbox; the in-sandbox run failed only `worktree-broken-registration-281.test.ts` on a read-only fixed `/tmp` path, probe finding 7).

Merge plan (`merge-plan`, READY):
- BEHIND 0 main merges=clean
- BOOKKEEPING: epic state, inbox and post-mortem files, review files and `status.json` in the main checkout; the merge commits them itself.
- STEP 1 merge, SANDBOX-BLOCKED, for the user to run: `CLAUDE_PROJECT_DIR='/home/superadmin/gits/maestro' node '/home/superadmin/gits/maestro/.claude/scripts/maestro-task-status.cjs' merge 291-a-host-worker-can-write-only-to-its-own-worktree-and-maestro-s-shared-records.md`

No local change is set aside or restored.
