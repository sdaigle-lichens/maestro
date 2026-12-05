# A Docker worker is protected from reading .env and common secret files by accident, the same way the host is

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

The goal is to stop a worker from reading secret files by accident or putting keys in logs, not to stop a determined or prompt-injected agent (a known, accepted risk, stated in the docs). On the host, reading .env files is refused by a user-level guardrails hook and by the sandbox's read deny; the hook is not in any plugin (it appears to live under the user's ~/.claude/hooks, assumed, unverified), and the worker image carries only the plugins enabled at user scope plus its own managed settings, with no sandbox in the container. The repository is bind-mounted, so a project's .env is inside the container.

First check, from a live Docker worker, and report: whether reading a .env file (Read tool, Bash cat, a REPL snippet) is refused today. If it is not, the container gets equivalent protection: deny rules in the image's managed settings for Read and Edit of .env* and other common secret files (.credentials.json, *.pem, id_rsa*, .npmrc), with .env*.example, .sample, .template and .dist allowed; and a PreToolUse check on Bash and REPL that refuses a command naming those files, with a message telling the agent to ask the user for variable names instead. Tools that load .env themselves (test runners, dotenv, the AWS SDK) keep working, since the worker never opens the file. Document, where the Docker worker setup is described for users, that a project should put only temporary, least-privilege credentials in .env for workers, and that prompt injection remains a known risk this does not cover.

Includes source changes in the worker runtime (the image's managed settings) and a hook script, tests, the image rebuild note, the user-facing doc, concept-skill updates, regenerated libs, refreshed mirrors, the parity test, a plugin patch version bump, and one live check in a container run by the user.

## Acceptance criteria

- [ ] The report states, from a live Docker worker, whether .env reads were refused before the change
- [ ] In a Docker worker, Read and Edit of .env*, .credentials.json, *.pem, id_rsa* and .npmrc are refused; .env*.example/.sample/.template/.dist stay readable
- [ ] A Bash command or REPL snippet naming those files is refused with a message pointing to asking for variable names
- [ ] A test command that loads .env through its own tooling still runs in the worker
- [ ] User docs say to use temporary least-privilege credentials in .env for workers and that prompt injection is not covered
- [ ] plugin.json patch bump, regenerated libs, refreshed mirrors, parity test passes, full suite green, image rebuild noted

## Touched surfaces

- apps/maestro/src/core/worker-runtime.ts (managed settings), a new or extended PreToolUse hook script under plugins/maestro/scripts
- plugins/maestro/hooks or settings hook registration if a hook is added
- user docs for the Docker worker, .claude/skills/maestro-architecture
- plugins/maestro/scripts/lib/*.cjs (generated), .claude/scripts mirrors
- plugins/maestro/.claude-plugin/plugin.json (version, patch)
- parallel OK with the approval-guard Docker task and the guard-design skill task: whoever merges second rebases, takes the next patch version, rebuilds the libs and re-runs refresh:runtime

## Blocked by

None — can start immediately
