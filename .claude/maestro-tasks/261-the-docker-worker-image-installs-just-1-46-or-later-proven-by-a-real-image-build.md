# The Docker worker image installs just 1.46 or later, proven by a real image build

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Observed 2026-12-07: a Docker worker in another project could not run that project's justfile because the worker image installs just 1.40 and the project needs at least 1.46. Cause, confirmed by the manager: the worker-runtime module pins the just package the image installs from npm to rust-just 1.40.0 (a constant whose own comment says the version is unverified against a real build), and the image's Dockerfile template installs exactly that version when the project has a justfile. Build: raise the pin to the newest rust-just release available on npm that is at least 1.46 (check the registry for the version; never guess one), keep it an exact pin so builds stay reproducible, update the constant's comment to say which version was verified and how, and adjust any test that pins the old version string. Prove it with a real image build: a containerized worker cannot build images, so it hands the user the exact host commands (rebuild the generated library, refresh this repo's tracked copies, rebuild the worker image, then run just --version inside the image) and the done report records the user's output, marked as the user's run. Includes the TypeScript change, the generated library rebuild, a plugin patch version bump, the refresh of this repo's tracked copies, the parity test, and a one-line note in the maestro-architecture docs where the worker image's toolchain is described, if it names the just version.

## Acceptance criteria

- [ ] The worker image installs an exact rust-just version of at least 1.46, taken from the npm registry, and the constant's comment names that version as verified by a real build
- [ ] A real worker image build on the host prints a just --version of at least 1.46 (the user's run for a containerized worker), recorded in the done report
- [ ] Tests that mention the just package version pass with the new version
- [ ] The plugin version gets a patch bump, the generated libraries and tracked copies are current, the parity test passes and the full suite is green

## Touched surfaces

- apps/maestro/src/core/worker-runtime.ts (just package pin)
- apps/maestro/test/core worker-runtime tests, if they pin the version
- plugins/maestro/scripts/lib/maestro-worker-runtime.cjs generated library and its .claude/scripts mirror (shared, generated)
- plugins/maestro/.claude-plugin/plugin.json (version, patch bump, shared)
- .claude/skills/maestro-architecture, only if it names the just version
- Overlaps every open plugin task of this epic (230 running, 260, 217, 222, 225 ready) on the version and generated libraries: parallel OK, whoever merges second rebases and takes the next patch version

## Blocked by

None — can start immediately
