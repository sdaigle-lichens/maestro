# A containerized epic worker runs without read-block prompts, always in its own worktree, and a missing worker image names what changed

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

The first Docker trial (task 183, worker containerized-workers-183) was stopped by the user after a few minutes because of three snags. Fix all three so the next Docker trial can run with the user talking only to the manager.

1. Read-block prompts in the container. The project's settings (mounted read-only into the container) set permissions.blockReadsOutsideWorkingDirectories: true. On the host the Bash sandbox checks reads itself, so this rarely prompts; in the container there is no sandbox, so every command whose paths are computed at run time (a cd, a glob such as test/core/*handoff*, a pipe into sed) prompted "cannot be checked against the read block", even in auto mode. The container is itself the read boundary (it only sees the image and its mounts), so the worker launcher must start claude in the container with a command-line settings override (claude's --settings flag, which takes precedence over the project's local settings) that turns the read block off and disables the Bash sandbox there (it cannot run in the container anyway). Nothing changes for host sessions, and no settings file on the host or in the repo is edited. Check in the container that the override actually takes effect (assumed, unverified: --settings outranks settings.local.json for these keys) and say in the ticket's result if it does not.

2. The worker edited the main checkout. The worktree rule in maestro-task-status (worktree subcommand) creates a worktree only when another live session holds a task claim; the epic manager never claims one, so a lone epic worker was told "no other live session is working, work in the main checkout" and edited the user's checkout alongside the manager's uncommitted epic files. A task that belongs to an epic (its status.json entry has an epic) and any containerized worker must always get its own worktree, whether or not another session holds a claim, because the manager and the user share the main checkout. Check that git worktree add, commit and the later merge work from inside the container for a worktree that is a sibling of the repo (the launcher already mounts the worktree path; assumed, unverified that git can write what worktree add needs there with .git/config and .git/hooks read-only). Freeform runs and non-epic host tasks keep today's rule. Update the orchestrator template's wording of the rule and the task-queue developer skill if it states the old rule.

3. A missing image says why. The launch failed twice with "the worker image ... does not exist" because an input of the image tag changed between the user's build and the launch, and nobody could tell which. When the image for the current tag is missing but an older image of this project exists, the launcher's message names which tag inputs differ from that older image (for example the Claude Code version or a plugin version), so the user knows a rebuild is expected and why. This needs the tag inputs recorded on the image at build time (an image label), and an older image without that label just gets today's message.

Add tests for each, including messages in source code. Rebuild the generated plugin libs and bump the maestro plugin's patch version. The repo's .claude/scripts mirrors are refreshed by the user with pnpm refresh:runtime.

## Acceptance criteria

- [ ] A worker launched by maestro-worker-runtime run starts claude with a settings override that turns off permissions.blockReadsOutsideWorkingDirectories and the Bash sandbox; a test asserts the docker run argument list carries it, and host launch commands are unchanged
- [ ] Inside the container, a Bash command with a cd, a glob or a pipe runs without a read-block prompt (checked live, or the exact command for the user to check it is stated in the result)
- [ ] maestro-task-status worktree creates a worktree for a task whose status.json entry has an epic, and for any run inside a worker container, even when no other session holds a claim; freeform runs and non-epic host tasks keep the old rule; tests cover each case
- [ ] git worktree add, a commit in the worktree and the merge back work for a containerized worker, or the result names exactly what fails and the command the user runs
- [ ] When the current tag's image is missing and an older labelled image of the project exists, the launcher's message names each tag input that differs; with no labelled older image the message is unchanged; tests cover both
- [ ] The orchestrator template and any developer skill stating the worktree rule describe the new one
- [ ] Generated libs rebuilt, plugin.json patch-bumped, full suite green

## Touched surfaces

- apps/maestro/src/core/worker-runtime.ts
- apps/maestro/src/core/plugin-entries/maestro-worker-runtime.ts
- plugins/maestro/scripts/lib/maestro-worker-runtime.cjs (generated)
- plugins/maestro/scripts/maestro-task-status.cjs (worktree rule)
- plugins/maestro/templates/maestro/SKILL.md
- .claude/skills/task-queue/SKILL.md
- plugins/maestro/.claude-plugin/plugin.json (version, shared)
- .claude/scripts mirrors (user runs pnpm refresh:runtime)
- merge order: 184 before 183; 183 is blocked by 184 and rebases

## Blocked by

None — can start immediately
