# In a Docker worker every Maestro guard and the session cleanup fire once, not twice

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Task 292's done report (r244) found that in a Docker worker three PreToolUse guards (the approval guard, the channel-write guard and the secret guard) and the session-cleanup hook fire twice: once from the plugin copy baked into the worker image and once from the read-only registered copy that the worker's managed settings name by absolute path. 292's report gives the cause as: these four never call the ownership checks (projectOwnsHook / containerRunsProjectHooks) that every other Maestro hook uses to stand down when another copy owns the event. Confirm that cause first. Then make each of the four stand down in the copy that does not own the event, the same way the other hooks do, so exactly one copy runs. The guards must stay fail-closed: the copy that stands down may only do so when it can positively tell the other copy owns the event, never on an error or an unreadable state, and a guard must never end up running zero times. Host sessions (plugin-only and project-local installs) keep exactly one firing too. Plugin code change under plugins/maestro (including regenerating the plugin libs from their TypeScript sources if a shared helper changes), a patch version bump, tests, and the concept-skill note that lists which hooks use the ownership check.

## Acceptance criteria

- [ ] The done report states the confirmed cause of the double firing.
- [ ] In a Docker worker launch layout, each of the approval guard, channel-write guard, secret guard and session cleanup runs exactly once per event; a test proves it for each.
- [ ] In a host session with only the plugin, and with a project-local install, each of the four still runs exactly once.
- [ ] A guard that cannot determine ownership (unreadable state, error) runs rather than stands down; a test covers it for at least one guard.
- [ ] Every existing guard test stays green with no assertion loosened.
- [ ] plugins/maestro/.claude-plugin/plugin.json gets a patch bump and parity is green after the host runs `! pnpm refresh:runtime`.
- [ ] Host check in the done report: a real Docker worker session's log shows each of the four firing once.
- [ ] Full verification green at the landing, apart from named unrelated failures.

## Touched surfaces

- plugins/maestro/scripts/maestro-approval-guard.js
- plugins/maestro/scripts/maestro-channel-write-guard.js
- plugins/maestro/scripts/maestro-secret-guard.js
- session-cleanup hook script and its plugin-entries source
- apps/maestro/src/core/plugin-entries/* and generated plugins/maestro/scripts/lib/*.cjs (if a shared helper changes)
- .claude/scripts mirrors (host refresh)
- plugins/maestro/.claude-plugin/plugin.json (version)
- .claude/skills/updating-maestro or maestro-architecture (which hooks stand down)
- parallel OK with 319 and 320: whichever merges second re-bumps the plugin version and rebuilds libs

## Blocked by

- `292-a-docker-worker-starts-in-its-own-task-worktree-without-losing-the-guards-it-has-while-it-starts-in-the-main-checkout.md`
