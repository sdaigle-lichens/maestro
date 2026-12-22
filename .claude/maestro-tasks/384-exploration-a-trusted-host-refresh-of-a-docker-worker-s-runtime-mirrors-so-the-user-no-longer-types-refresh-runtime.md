# Exploration: a trusted host refresh of a Docker worker's runtime mirrors, so the user no longer types refresh:runtime

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

An exploration that ends in a note and a question to the user, not a build. Today, when a Docker worker changes plugin libs, scripts or the orchestrator template, the user types `! pnpm --dir <worktree> refresh:runtime`. Task 380's note (notes/380-host-refresh-runtime-options.md) compared four options and the user picked option (2): a script running only trusted code regenerates the worktree's mirrors, behind a sandbox exclusion the user grants once. A plan review of a first draft found that the shape is the real decision, and the user parked it as optional work. The note must size the three shapes, each with what runs unsandboxed and where its code and the esbuild build tool come from: (a) a general, project-configured refresh shipped in the published plugin with esbuild in a location no worker can write; (b) this repo's own refresh-runtime dev script run under the exclusion, loading esbuild from the main checkout's node_modules, which host workers can write (guard-design row 7); (c) the lib build stays the user's `!` line and only the copy and render steps go under the exclusion. For the chosen shape it must also say how each of these is met, all found by that review: the bundle step must not read files outside the worktree's own sources (an import of an absolute or ../ path, or a node_modules package, would inline a host file such as a secret into output the worker can read); writes into the worktree go through the no-follow primitives (guard-design row 8) and refuse a symlinked .claude, .claude/scripts or plugin lib folder; the worktree is identified by its gitdir back-pointer and must be the recorded worktree of a running Docker worker of an epic, from the command text only (row 6); every write target is listed (plugin lib bundles, .claude/scripts mirrors of libs and plugin scripts, the managed regions of the rendered orchestrator, the runtimeVersion stamp in maestro.json only) and settings files and the handoff and report seeds are excluded on purpose; a worktree that changes the build tooling, the lib-entry list, the region renderer or install code, or adds a plugin-entries file, falls back to the `!` line, because main's code would produce wrong output; the exclusion takes a worktree argument, so it is a wildcard entry like docker-merge, which needs the protected-plugin pinned-command edits and a minimum-version raise, and is offered only to projects where it applies; the parity test is worktree code and runs in the worker's container, never on the host. Evidence for how often this costs the user a step: post-mortem item p086 (token-saving), where tasks 386 to 389 each needed the user's `refresh:runtime` before parity went green. End with a numbered question asking the user which shape to build, or to park it. No code, skill, rule, setting or plugin file changes here.

## Acceptance criteria

- [ ] A note under .claude/maestro-tasks/notes/ sizes shapes (a), (b) and (c): what runs unsandboxed, where its code and esbuild come from, which guard-design rows and guarded files it touches, and what the user still types
- [ ] For each shape the note says how every review finding listed in the task is met, or why that shape cannot meet it
- [ ] The note ends with a numbered question to the user: build (a), (b) or (c), or park
- [ ] No code, skill, rule, setting or plugin file is changed

## Touched surfaces

- .claude/maestro-tasks/notes/ (one new note only)
- No plugin change, no version bump; parallel OK with everything

## Blocked by

- `380-options-note-a-docker-worker-s-host-refresh-runtime-without-the-user-s-command.md`
