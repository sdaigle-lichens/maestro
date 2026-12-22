# Nothing tells a Docker worker to run maestro-sandbox-allow or /maestro-update

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Every new Docker worker (386, 389, 390) asked the user to run maestro-sandbox-allow --apply for its worktree (p083), and a hook sent a Docker worker to /maestro-update, which cannot run there: the settings file is read-only in the container, and the user then ran the container's path on the host and got MODULE_NOT_FOUND (p094). The container runs Claude Code with its sandbox off, so exemption entries change nothing inside it; the defect is the advice. First name the script or hook that printed each piece of advice. Then, inside a container, no output tells the worker to run maestro-sandbox-allow or /maestro-update: a command the worker runs itself is printed as a plain line, and a step only the host can do is printed as the host user's ! line with the host's own path. Host workers keep today's advice. Plugin code and hook text, tests; generated libs rebuilt, mirrors refreshed, plugin.json patch bump by whoever merges.

## Acceptance criteria

- [ ] The report names the script or hook that printed the p083 and p094 advice
- [ ] Inside a container no output names maestro-sandbox-allow or /maestro-update; a test runs each named source with the container marker set and checks its text
- [ ] A host step printed inside a container is a ! line with a host path, never a container path (test)
- [ ] A host worker's advice is unchanged (test)

## Touched surfaces

- the hook or script that prints the advice (to be named; candidates maestro-step0.js, maestro-stale-refs.cjs, maestro-workflow-drift.cjs), apps/maestro/src/core/protected-plugin.ts
- plugins/maestro/scripts/lib/*.cjs (generated), .claude/scripts mirrors, plugins/maestro/.claude-plugin/plugin.json (version; whoever merges bumps)
- parallel OK, merge order A then B, B rebases

## Blocked by

None — can start immediately
