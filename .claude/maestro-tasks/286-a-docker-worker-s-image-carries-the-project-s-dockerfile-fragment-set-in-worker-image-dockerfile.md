# A Docker worker's image carries the project's Dockerfile fragment set in worker_image.dockerfile

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Motivation: a project needs tools in its Docker worker that are not Debian packages (terraform, the aws CLI v2, cargo-lambda and zig, gh), and `worker_image` today accepts only apt packages, a Rust version and extra node majors. Add an optional `dockerfile` key to `worker_image` in .claude/maestro.json: a repo-relative path to a committed file of Dockerfile instructions, read from the host's main checkout at build time.

Where it goes: after maestro's last root toolchain layer (the test-browser layer) and before the user-creation step. The build is still root there, so package installs work, and everything after it (user creation, the managed-settings COPY with the secret deny rules, the herdr and plugin copies, the final USER switch) is laid down by maestro afterwards, so nothing the fragment does can replace them. Do not split maestro's first RUN: with no fragment the Dockerfile and the image tag stay byte-identical to today.

What it may contain, checked when the spec is gathered and refused with a message naming the setting, the file and the line: only RUN, ENV, ARG and `COPY --from=<image-ref>` (the pinned-binary form maestro itself uses for extra node majors, e.g. copying terraform out of its official image). Refused: FROM (a new stage would silently discard maestro's image), USER, ENTRYPOINT, CMD, WORKDIR, SHELL, ONBUILD and any other instruction; COPY or ADD without --from (the build context holds only maestro's own files); BuildKit heredocs (`<<EOF` bodies span lines the per-line check cannot read); and ENV for HOME, NODE_PATH, PATH (except a value that only prepends to the existing PATH), CLAUDE_*, ANTHROPIC_*, npm_config_* and COREPACK_*. Instructions are checked after joining backslash-continued lines. A missing or unreadable file refuses the image build or launch, naming the path. The fragment's bytes are an image tag input, so editing it reports a rebuild like any other worker_image change.

This deliberately reverses task 262's rule that a setting can never add Dockerfile text (the comment by the apt package-name check in the worker runtime); say so in that comment and in the docs, with the justification: the fragment is a committed, reviewed project file and runs only inside the image build, never in the worker's session. Also record in the docs why a custom base image is not offered: every maestro layer assumes Debian trixie with apt, node 22 and npm at /usr/local and a root build user; the base's tag input is only its name, so a republished team image would never rebuild workers; and the one real candidate (bxl-racinette's devops image, python on trixie with no node) would fail at maestro's first step. And note that a fragment downloading an unpinned "latest" release does not change the tag, so pin versions.

The config plumbing must carry the key end to end: the worker-image validator (which refuses unknown keys today), the worker-image slice in the core config writer (which rebuilds worker_image from apt, rust and node only and would drop the key on save), both IPC validation paths and the types. The /maestro page shows the fragment path; it may stay read-only there, but a save of apt or rust must keep the key as the file holds it, like it already does for node. Includes code, tests, docs (the Docker-worker user docs, the hooks sub-concept of maestro-architecture where worker_image is described, the config-model skill), regenerated libs, refreshed mirrors (or the host `! pnpm refresh:runtime` hand-off), the parity test and a patch bump of the maestro plugin version. Writing fragments for acces-portail-email or bxl-racinette is out of scope (named as hand-offs in the done report).

## Acceptance criteria

- [ ] With no dockerfile key the generated Dockerfile and the image tag are byte-identical to today's (tests)
- [ ] A fragment is placed after the test-browser layer and before the user-creation step, and the managed-settings COPY, plugin copies and final USER line still follow it (tests on the generated Dockerfile)
- [ ] RUN, ENV, ARG and COPY --from=<image> are accepted; FROM, USER, ENTRYPOINT, CMD, WORKDIR, SHELL, ONBUILD, COPY/ADD without --from, heredocs and the reserved ENV names are each refused with a message naming the setting, file and line (tests, including a backslash-continued instruction)
- [ ] PATH may only be prepended to; any other PATH value is refused (tests)
- [ ] A missing fragment file refuses with a message naming the path (tests)
- [ ] Changing the fragment's bytes changes the image tag; the same bytes keep it (tests)
- [ ] Saving apt or rust from the /maestro page keeps worker_image.dockerfile as the file holds it; the validator, config writer and both IPC paths accept and carry the key (tests)
- [ ] The 262 comment and the docs state the reversal and its justification, why no custom base image is offered, and the pin-your-versions note
- [ ] Live checks owed to the user, listed in the done report: a rebuilt image whose fragment installs terraform runs `terraform -version` in a Docker worker; and, once acces-portail-email has its own fragment (cargo-lambda, zig, aws CLI) and the credentials task has landed, `just infra-plan dev` from a Docker worker. The project-side fragments and bxl-racinette's hard-coded /racinette paths are named as hand-offs
- [ ] Plugin patch version bumped, libs regenerated, mirrors refreshed, parity test green, full `just verify` green

## Touched surfaces

- apps/maestro/src/core/worker-runtime.ts (parseWorkerImage, gatherImageSpec, dockerfileFor, imageTagInputs, the APT_NAME comment) and apps/maestro/src/core/plugin-entries/maestro-worker-runtime.ts
- plugins/maestro/scripts/maestro-worker-runtime.cjs (workerImageOf / specFor) and its .claude/scripts mirror
- apps/maestro/src/core/config.ts (worker-image slice), apps/maestro/src/core/types.ts, apps/maestro/src/main/ipc.ts, apps/maestro/src/shared/ipc.ts, apps/maestro/src/renderer/src/routes/maestro.tsx (WorkerImageCard)
- apps/maestro/test/core worker-runtime and config tests
- plugins/maestro/skills/maestro-install/references/herdr.md, .claude/skills/maestro-architecture (sub-concepts/hooks.md), apps/maestro/.claude/skills/maestro-config-model/SKILL.md
- plugins/maestro/.claude-plugin/plugin.json (version); generated plugins/maestro/scripts/lib/*.cjs and .claude/scripts mirrors
- Merge order: open tasks 279 (gatherImageSpec, tag inputs, config model, page) and 283 (dockerfileFor base apt list, image layout counter) merge before this task; this task rebases onto them. Parallel OK; whoever merges later rebases, runs pnpm refresh:runtime and takes the next patch version
- Within the worker-services epic: merge after the credentials task (config model, page, worker-runtime.ts), before the services task

## Blocked by

None — can start immediately
