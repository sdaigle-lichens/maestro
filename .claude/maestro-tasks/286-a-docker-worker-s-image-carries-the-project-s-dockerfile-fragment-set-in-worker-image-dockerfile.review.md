# Task 286: manager review brief (round 1)

## Goal
Add an optional `worker_image.dockerfile` setting: a repo-relative path to a committed file of Dockerfile instructions. It is read from the main checkout at build time, checked line by line, placed after the test-browser layer and before user creation, and its bytes are an image tag input.

## Deviations
- **Wider refusals than the ticket:**
  - ADD is refused in any form, including `ADD --from`. The ticket listed only "ADD without --from".
  - A trailing backslash at the end of the file is refused, because it would swallow maestro's next line.
  - ENV names built from a variable (`${X}=1`) are refused.
  - The path itself is refused if it is absolute, starts with `~`, contains `..`, or is a secret or `.git` path.
- **Rewritten placement:** the fragment goes in as a `# worker_image.dockerfile: <path>` marker followed by the checked instructions. Comments are dropped and continued lines are joined, so the image builds exactly the text that was checked, not the raw file.
- **Save behaviour change:** saving apt or rust now refuses when the stored `dockerfile` or `node` is invalid. Before, an invalid stored `node` was dropped silently.
- **The `.cjs` launcher (`maestro-worker-runtime.cjs`):** only a comment changed. Its `specFor` already reads from the main checkout, so it needed no logic change.

## Decisions
- **Tag input:** `dockerfile: "<path> sha256:<16 hex>"`, present only when a fragment is set. The image layout counter stays 11.
- **Shared helpers:** `workerImageView` and `workerImageSave` now back both IPC paths (`data:worker-image` and `project:worker-image:set`).
- **The /maestro page:** the fragment path is shown read-only.
- **No-fragment pin:** a test pins the no-fragment tag and Dockerfile hash to fixed values. Whichever of 279, 283 or 286 merges later updates them. A second test checks the same property without fixed values, so it survives those rebases.
- **Version:** maestro plugin bumped 0.16.74 → 0.16.75.

## Touches
- **Core:**
  - `apps/maestro/src/core/worker-runtime.ts`: `parseWorkerImage`, `checkDockerfileFragment`, `readDockerfileFragment`, `gatherImageSpec`, `dockerfileFor`, `imageTagInputs`, the APT_NAME comment.
  - `plugin-entries/maestro-worker-runtime.ts`, `config.ts`, `types.ts`, `index.ts`.
- **IPC and page:** `main/ipc.ts`, `shared/ipc.ts`, `renderer/src/routes/maestro.tsx` (WorkerImageCard).
- **Plugin:** `plugins/maestro/scripts/maestro-worker-runtime.cjs` (comment only). The regenerated libs are `maestro-worker-runtime`, plus `maestro-epic` and `maestro-rule-move`, which bundle `mergeSlice`. `plugin.json` version.
- **Tests:** new `test/core/worker-image-dockerfile-286.test.ts`; updated the 262 and 273 worker-image tests and the renderer 262 test.
- **Docs (next, @scribe):** `herdr.md`, the maestro-architecture hooks sub-concept, the maestro-config-model skill, and the workers-and-landing `container.md` (its statement that `worker_image` can't add a Dockerfile instruction).

## Sibling impact
- Tasks 279 and 283 touch `gatherImageSpec`, the tag inputs, `dockerfileFor` and the config model and page. Whichever merges later rebases, updates the pinned no-fragment values, runs `refresh:runtime` and takes the next patch version.
- The credentials task in this epic also touches the config model, the page and `worker-runtime.ts`. The ticket orders 286 after it.

## Questions
- Is it acceptable to keep fixed no-fragment values that the later-merging task must update, or should only the value-free check stay?
- The save now refuses when the stored `node` is invalid, where it used to drop it. Is that change OK?

## Landing: proposed commit (commit stop)

Branch `task-286`, on top of `8218f051`. Stages the 27 modified files and the 3 new test files listed by `git status` (code, tests, regenerated libs and their `.claude/scripts` mirrors, docs, `scribe-output/guard-design.ast.json`, `.claude/maestro.json` runtimeVersion from /maestro-update, plugin.json 0.16.75).

```
feat(worker-image): worker_image.dockerfile fragment for Docker worker images (286)

A project can name a committed file of Dockerfile instructions in
worker_image.dockerfile. It is read from the main checkout at build time,
checked (RUN, ENV, ARG and COPY --from=<image> only; reserved ENV names,
heredocs, ADD and lexer-dependent spellings refused, each naming setting,
file and line), placed after the test-browser layer and before user
creation, and its bytes are an image-tag input. No fragment leaves the
Dockerfile and tag byte-identical. Config slice, both IPC paths, types and
the /maestro page carry the key. Docs: herdr.md, hooks sub-concept,
maestro-config-model, container.md, guard-design.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```

Corrections since the manager review: 7 checker fix rounds (continuation joining modelled on buildkit, one whitespace set, conservative heredoc rule, COPY flags plain only, exactly one lowercase non-empty --from). Final @test pass (215 tests in the three 286 files), @reviewer SUCCESS, `just typecheck` green, parity 44/44 after refresh:runtime. Full verification left to the landing.

## Landing: rebased commit (commit stop, after 285 landed)

The approved commit `d68d42c0` is rebased onto main `7b72028a` (285's landing plus its guard-design re-extract). The rebase is in progress; continuing it creates the commit, with the same message as above. Conflicts and how each was resolved:

| File | Resolution |
| --- | --- |
| `apps/maestro/src/core/index.ts` | keep 285's `parseWorkerSecrets`, `CONTAINER_CREDENTIALS_DIR` and 286's `workerImageView`, `workerImageSave` exports |
| `apps/maestro/src/main/ipc.ts` | keep both import sets; `parseWorkerImage` dropped (unused after both changes; lint) |
| `plugins/maestro/.claude-plugin/plugin.json` | 0.16.77 (main is 0.16.76) |
| `.claude/maestro.json` | runtimeVersion 0.16.77, from refresh:runtime |
| `.claude/skills/guard-design/SKILL.md` | 310's row 8 kept, 286's COPY-flag row renumbered 9, Lesson (286) kept; version 2.4 (main 2.3) |
| `.claude/skills/workers-and-landing/sub-concepts/container.md` | 285's credentials line kept plus 286's worker_image line |
| `apps/maestro/.claude/skills/maestro-config-model/SKILL.md` | 286's worker_image row plus 285's worker_env_file and worker_credentials rows |
| generated libs and `.claude/scripts/lib` mirrors | rebuilt (`just plugin-libs`, then the user's `pnpm refresh:runtime`), never hand-merged |
| `scribe-output/guard-design.ast.json` | re-extracted |

Run on the resolved tree: `just typecheck` green; 15 worker-image, worker-runtime and 285 secrets test files, 390 tests passed; parity 44/44. The no-fragment check is property-based (same tag and Dockerfile with the key absent), so it holds against 285's managed-settings tag; 285's pinned suites pass. Full verification left to the landing (the `tested` run after this commit).

Note: main moved again to `5fd6c656` (bookkeeping docs) during the rebase; merge-plan will say whether it needs taking in.

## Landing: merge plan (merge stop)

Commit `cc5aa813` on `task-286` (rebased onto `7b72028a`, commit stop r007). `tested --base 7b72028a`: `pnpm verify` exited 0, recorded GREEN — full verification green on it. Epic report r008.

`merge-plan` output: MERGE-PLAN READY, branch task-286 into main, `BEHIND 2 main merges=clean` (ccdb48d9, 5fd6c656: bookkeeping and docs). Bookkeeping the merge commits itself: the host-workers and worker-services epic files, inbox r007 and r008, this review file. One step:

1. `merge` (SANDBOX-BLOCKED from this session, so the user runs it with `!`): `CLAUDE_PROJECT_DIR='/home/superadmin/gits/maestro' node '/home/superadmin/gits/maestro/.claude/scripts/maestro-task-status.cjs' merge 286-a-docker-worker-s-image-carries-the-project-s-dockerfile-fragment-set-in-worker-image-dockerfile.md`

It merges with `--no-ff`, removes the worktree, deletes the branch, records the landing, and runs the verification on the merged result (main moved, so the merged code differs from `cc5aa813`). No local changes are set aside.
