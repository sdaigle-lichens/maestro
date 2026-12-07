# Each project lists the extra tools its Docker worker image needs in its own maestro.json, and a check that needs Docker is handed to the user on the host

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Observed 2026-12-07 in another project of the user's: its Docker worker's full verification needs jq, cargo and Docker, none of which the worker image has, so the test step blocks. Confirmed by the manager in the worker-runtime module: each project already gets its own image, but its contents come only from what the launcher detects (the package manager pinned in package.json, playwright browsers from a vitest config, make when the verify command names it, just when a justfile exists, plus git, bash, python3 and ca-certificates). A project cannot ask for anything else. The user wants each project to build exactly the image it needs, never one general image with every project's packages. Build: (1) an optional per-project setting in .claude/maestro.json, for example worker_image with an apt list (Debian package names, validated as plain package names so the setting cannot inject Dockerfile text) and an optional pinned Rust toolchain version (installed with rustup at that exact version, giving cargo), which the image build adds to that project's image only. A project that sets nothing gets the same image as today. The setting is part of the image's inputs, so changing it makes the launcher report that a rebuild is expected, as it already does for other input changes. (2) Docker stays out of the container: the host's Docker socket is never mounted, because that would give the worker control of the host. When a step of the verification needs Docker, the worker hands the user the exact host command and waits for its result, and the orchestrator template and worker documentation say so. (3) Folded in from task 261, merged without its live proof: the user rebuilds the image on the host, and just --version inside it prints 1.59.0. The just constant's comment is then changed from pending to verified, with the date. A containerized worker cannot build images, so it hands the user the exact host commands, and the done report records the user's output, marked as the user's run. Also add the setting to the maestro.json validation and the app's settings page if it lists the other worker settings, with tests for the Dockerfile output (no setting, apt packages, a Rust version, an invalid package name refused). Includes the TypeScript change, the generated library rebuild, a plugin patch version bump, the refresh of this repo's tracked copies, the parity test, and the maestro-architecture docs on the worker image.

## Acceptance criteria

- [ ] A project's maestro.json can list extra apt packages and a pinned Rust toolchain for its worker image; only that project's image gets them, and a project with no setting builds exactly the image it builds today
- [ ] An invalid apt package name or Rust version is refused with a clear message and never reaches the Dockerfile; tests cover no setting, apt packages, a Rust version and an invalid entry
- [ ] Changing the setting makes the launcher say a rebuild is expected
- [ ] The host's Docker socket is never mounted; the worker documentation and orchestrator template say a step needing Docker is handed to the user as an exact host command
- [ ] A real image build on the host (the user's run) prints just --version 1.59.0, and with a test setting jq and cargo are present; the just constant's comment says verified with the date
- [ ] The plugin version gets a patch bump, the generated libraries and tracked copies are current, the parity test passes and the full suite is green

## Touched surfaces

- apps/maestro/src/core/worker-runtime.ts (toolchain, Dockerfile, image inputs, just comment)
- maestro.json config types and validation, maybe the app's /maestro settings page
- apps/maestro/test/core worker-runtime tests
- plugins/maestro/templates/maestro/SKILL.md (Docker steps go to the host), rendered orchestrator STEPS
- plugins/maestro/scripts/lib/maestro-worker-runtime.cjs and other generated libraries, .claude/scripts mirrors (shared, generated)
- plugins/maestro/.claude-plugin/plugin.json (version, patch bump, shared)
- .claude/skills/maestro-architecture worker image docs
- Overlaps every open plugin task of this epic (260, 217, 222, 225 ready; 256 on worker-runtime.ts mounts): parallel OK, whoever merges second rebases and takes the next patch version

## Blocked by

None — can start immediately

## Manager answers

The manager answered these questions of yours. They are settled: do not ask them again. An answer is never an approval.

### q003 (2026-12-07T18:31:22.226Z)

Question:

> Task 262: code changes are complete (backend, frontend, manager review on-track). Before the @test step I need the host refresh so the parity test can pass. Please have the user run on the host, exactly:
>
> ! pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-262 refresh:runtime
>
> and tell me when it has run. I will then run the parity test and the full verification. Also outstanding later (user, host): the real image build proof (just --version 1.59.0; jq and cargo with a test worker_image setting); I will send exact commands with the commit request.

Answer:

> The user ran pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-262 refresh:runtime on the host and said "done" (the user's run; output not relayed). Run the parity test and the full verification, then continue. Send the image build commands with the commit request.
