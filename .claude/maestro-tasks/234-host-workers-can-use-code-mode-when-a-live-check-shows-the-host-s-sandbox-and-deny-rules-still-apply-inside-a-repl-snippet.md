# Host workers can use code mode when a live check shows the host's sandbox and deny rules still apply inside a REPL snippet

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Code mode (Claude Code's experimental REPL tool) is offered only to Docker workers today (task 187: worker_code_mode is ignored unless worker_runtime is docker). Fewer tool round trips would help host workers too, but on the host the container's protections are absent: the approvals folder is writable and the signing key is on disk, protected only by the approval guard, the permission deny rules in .claude/settings.json (Read/Edit of the keys folder, Edit of the approvals folder) and the Bash sandbox's read block. Whether those deny rules and the sandbox apply to the tools.Bash / tools.Read / tools.Write calls a REPL snippet makes is unknown (assumed, unverified).

1. Live check first, run by the user (it needs their login; follow the probes-use-throwaway-home rule where possible and say which files it may write): in a host session with CLAUDE_CODE_EXPERIMENTAL_CODE_MODE=1, does a REPL snippet's Bash run inside the sandbox, and are the deny rules enforced on a snippet's read of the keys folder and write to the approvals folder? Report the result with the exact outputs.

2. If both are enforced: the approval guard judges a REPL snippet that only writes files by each target path, like a Write call (a literal or resolvable path that is not the approvals or keys folder is allowed whatever the file contents say; a path that cannot be resolved is refused, fail closed); snippets that start processes keep today's judgement. Then worker_code_mode also applies to host workers (the launch command sets the env var and the full-model-id rule from 187 still applies), the desktop app's /maestro page no longer presents it as Docker-only, and the concept skills say so.

3. If either is not enforced: code mode stays Docker-only; record why in the concept skill (hooks sub-concept) and in the task report, and change nothing else.

Includes source changes in the approval guard, repl-code and the worker launch (TypeScript under the app's core and plugin entries) and possibly the /maestro page, tests (including fixtures built from pieces and a real-hook spawn test for the path-based REPL write rule), concept-skill updates, regenerated plugin libs, refreshed .claude/scripts mirrors (pnpm refresh:runtime on the host), the parity test, and a plugin patch version bump.

## Acceptance criteria

- [ ] The report states, from a live host session with code mode on, whether a REPL snippet's Bash is sandboxed and whether the deny rules block a snippet's read of the keys folder and write to the approvals folder
- [ ] If both hold: a host REPL snippet that only writes a file outside the approvals and keys folders is not refused for the file's contents; a snippet writing into those folders, or whose target path cannot be resolved, is refused; existing 228 and 231 guard tests still pass
- [ ] If both hold: worker_code_mode starts host workers with code mode (full model id still required) and the app and docs no longer call it Docker-only
- [ ] If either fails: code mode stays Docker-only and the reason is recorded in the hooks sub-concept
- [ ] plugin.json patch bump, regenerated libs, refreshed mirrors, parity test passes, full suite green

## Touched surfaces

- apps/maestro/src/core/approval-guard.ts, repl-code.ts, worker-runtime.ts (codeModeEnabled and the host launch)
- apps/maestro renderer /maestro page (code-mode switch wording) if step 2 applies
- .claude/skills/maestro-architecture (hooks sub-concept)
- plugins/maestro/scripts/lib/*.cjs (generated), .claude/scripts mirrors
- plugins/maestro/.claude-plugin/plugin.json (version, patch)
- blocked by 231 (same guard code); parallel OK with 232 and 233: whoever merges second rebases, takes the next patch version, rebuilds the libs and re-runs refresh:runtime

## Blocked by

- `231-a-docker-worker-is-not-blocked-by-the-approval-guard-s-text-checks-which-the-container-s-mounts-already-enforce-and-a-host-session-is-not-refused-for-passing-a-file-argument-to-inline-node-or-python-code.md`
- `237-a-docker-worker-really-runs-without-the-approval-guard-s-text-checks-proven-live-in-a-container-and-a-guard-refusal-says-why-the-container-s-protections-did-not-count.md`
