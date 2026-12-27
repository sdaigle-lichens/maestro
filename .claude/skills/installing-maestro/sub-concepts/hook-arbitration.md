# Hook arbitration — which copy of a hook runs

A project on the project form registers hooks in its settings, and the plugin registers the same ones from
`hooks.json`. Without arbitration **every hook fires twice**, sometimes from two different runtime versions.
`apps/maestro/src/core/hook-arbitration.ts` (reasoning in its header) decides at runtime:

> **The plugin's copy of a hook stands down when the session's own project registers that same hook and the
> project copy of the script exists.**

With a protected plugin the install registers nothing ([hook delivery](hook-delivery.md)), so the plugin's
copy is the only one and nothing stands down. The arbitration matters for a project still on the
`.claude/scripts` form.

## The surface

| Export | What it answers |
| --- | --- |
| `settingsRegisterScript(settings, event, script)` | Is this script registered on this event? **Basename anywhere in a command string**, so re-quoted paths match. The installer's `hasHook()` delegates to it |
| `scriptNameIn(command, names)` | Is this command one of our scripts? `.claude/scripts/` path **and** whole basename |
| `projectTwinName(scriptPath)` | The project twin: same stem, always `.cjs` (`maestro-session-cleanup.sh` → `.cjs`) |
| `projectOwnsHook(scriptPath, cwd, event?, env?)` | The guard the plugin's hook scripts call |
| `containerRunsProjectHooks(env?)` | True only with `MAESTRO_WORKER_HOOKS=project` **and** `MAESTRO_WORKER_RUNTIME=docker` |
| `pluginCopyStandsDown(scriptPath, {cwd, recordDir, projectDirEnv?}, event?)` | The session-name hook's form. Since `290` it only delegates to `projectOwnsHook` (with `projectDirEnv` as `CLAUDE_PROJECT_DIR`); the record's folder no longer counts |

`projectOwnsHook`, in order:

1. The running script is the project's `.cjs` copy (its basename is the twin name): **false**. One source
   file serves as both copies.
2. **Docker worker** (`containerRunsProjectHooks()`): true. The launcher registered the read-only project
   copies; the image's plugin folder is writable by the worker.
3. **No absolute `CLAUDE_PROJECT_DIR`:** false.
4. **Twin file:** must exist at `<checkout holding cwd, else CLAUDE_PROJECT_DIR>/.claude/scripts/<twin>`
   (`checkoutRootOf`, `gate-project.ts`), else false.
5. **Registration:** in `settings.json` or `settings.local.json` of `CLAUDE_PROJECT_DIR` or its checkout
   root, by `scriptNameIn`. The payload `cwd`'s settings never count: the session can be working in another
   repository, whose settings anyone could have written.

## Decisions, each with a failure mode behind it

- **Registration and twin file together.** A plain `/maestro-uninstall` removes registrations but **leaves
  `.claude/scripts/`**, so a file-only test would stand down for a copy nothing runs; a registration-only
  test would stand down for a file that is not there. Either way the hook runs nowhere.
- **Per hook, not per project.** A partial install still gets the plugin covering what it lacks.
- **Nothing is suppressed for a project with no local install.**
- **Paths are compared by `realpath`** (`realPathOrResolved`, `runtime-helpers.ts`). A payload's `cwd` is the
  path as opened (`/tmp/p` on macOS), while `__filename` is the real one (`/private/tmp/p`). With
  `path.resolve` alone, a project behind a symlink failed to recognise itself and both copies stood down:
  the hook ran nowhere, with no error.

## Who stands down

- **Every hook script except the guards below**, with `exit 0` when `projectOwnsHook` is true
  (`maestro-session-name.js` through `pluginCopyStandsDown`). A new hook script should make this call right
  after resolving `cwd`. `maestro-session-cleanup.sh` calls it through `lib/maestro-session.cjs` with
  `"SessionEnd"` (`321`); both of its copies use the same `resolveSessionId` + `removeSessionState`, so a
  double fire is harmless.
- **In a Docker worker** the managed settings (`/etc/claude-code/managed-settings.json`) register the
  project copies, so a fix to such a hook reaches containers only after the host's `pnpm refresh:runtime`
  (`392`).

**Never stand down, on the host or in a Docker worker:** `maestro-channel-write-guard`,
`maestro-approval-guard`, `maestro-secret-guard` (`122`, `194`, `233`, `406`) and `maestro-agent-step-guard`
(`351`). They only ever deny, so two copies cost a repeated message.

- Why not on the host: a project copy whose script or `lib/` is missing exits 1, which Claude Code treats as
  **non-blocking**, so a stood-down plugin guard fails open (`121` did this, and a reviewer `Write` to
  `src/` went through).
- Why not in a container: a mounted managed settings file does not prove Claude Code loads it (an
  organization's remote managed settings replace it), and then neither copy ran.
- Accepted: an older plugin copy may deny what a newer project copy allows.
- **Known gap:** the channel guard matches file-write tools and `REPL` only; reviewer and refactor keep
  Bash, so a redirect or `tee` is not confined. A post-mortem catching one is the trigger for a stronger
  guard.

## The bootstrap trap

The stand-down code lives in the plugin's copy, in the **version-keyed cache**: a fix to it reaches a machine
only on a `plugin.json` bump and re-pull, and a stale install keeps double-firing until then. The scripts
reach it through the `maestro-session.cjs` bundle, so a change also needs `pnpm --filter maestro
build:plugin-libs`. See `updating-maestro` and `plugin-libs-parity`.

## Tests

`hook-arbitration.test.ts` covers the predicates. `channel-guard-install.test.ts` pins the guard's
*non*-stand-down, including with the project script or its `lib/` deleted. Cases in `install.test.ts` run the
**real** plugin scripts against a real install: stand-down when installed, running with no local install, and
running again after a non-purging uninstall.
