# The manager closes a finished Docker worker's herdr tab itself once its merge is verified and its post-mortem is recorded

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Epic manager-worker-messaging. Split out of task 252 (its point 5) in the ticket review of
2026-12-10. Today, after a worker's merge is verified, the maestro-manager skill asks the user once
to stop the worker's session in its herdr tab and says "never close the session, kill its pane or
type into it yourself" (the step before `finish-worker`, in the post-merge section). For a
containerized (Docker) worker this is a needless hand step: once its merge is verified on the merged
result and its post-mortem is recorded (task 252), the manager closes that worker's herdr tab itself
and then runs `finish-worker` and `prune`, without asking the user. Host workers keep today's rule:
the manager asks the user and never closes the session.

Confirm the herdr command that closes a tab or pane first, on the host (assumed, unverified; check
`herdr --help` and record the exact command and herdr version in the task notes), and that it
targets an explicit pane id, never the focused pane. The manager closes only a pane recorded for that
worker in the epic state (task 238 records a resumed worker's new pane). If the close fails, or the
worker's pane is not recorded, fall back to today's ask-the-user step and say why. Task 248 already
lets a sandboxed manager run `finish-worker` and `prune`; if the herdr command is refused by the
sandbox, hand the user one exact `!` command covering the close, `finish-worker` and `prune`.

Includes the maestro-manager skill text (the post-merge section, both worker kinds), any helper in
`maestro-epic.cjs` that prints the close command for a worker (if the skill needs one), tests, the
generated libs and mirrors if code changes, and a plugin patch version bump.

## Acceptance criteria

- [ ] The herdr close command and herdr version are recorded in the task notes, checked on the host
- [ ] After a verified merge with the post-mortem recorded, a Docker worker's recorded pane is closed and the worker finished and pruned by the manager without asking the user
- [ ] A host worker is unchanged: the manager asks the user to stop it and never closes it
- [ ] A failed close, a missing pane record or a sandbox refusal falls back to asking the user (or one `!` command), and says why
- [ ] Full suite green, parity test green, plugin version bumped (patch)

## Touched surfaces

- plugins/maestro/skills/maestro-manager/SKILL.md (post-merge steps)
- apps/maestro/src/core/epics.ts and plugin-entries/maestro-epic.ts (only if a helper is added)
- plugins/maestro/scripts/lib/*.cjs (generated) and .claude/scripts mirrors, if code changes
- plugins/maestro/.claude-plugin/plugin.json (version)
- blocked by 252 (same manager skill section, and the post-mortem must be recorded first)

## Blocked by

- `252-post-mortems-are-recorded-without-asking-and-the-manager-presents-the-epic-s-unreviewed-items-on-request.md`
