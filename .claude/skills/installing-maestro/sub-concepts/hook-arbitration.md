# Hook arbitration — which copy of a hook runs

Two delivery paths register the same hooks (`updating-maestro` draws them). A project installed by
`installRuntime()` or `maestro-install.js` registers them in its own `.claude/settings.json`
pointing at `$CLAUDE_PROJECT_DIR/.claude/scripts/`; the plugin registers them globally from
`hooks.json` pointing into the version-keyed marketplace cache. With both installed **every hook
used to fire twice** — every tool call logged twice, every subagent's context injected twice, and,
because the two copies are independently versioned snapshots, sometimes from two *different*
runtime versions.

It is now arbitrated at runtime, in `apps/maestro/src/core/hook-arbitration.ts`, whose header
carries the full reasoning. The rule:

> **The plugin's copy of a hook stands down when the project registers that same hook itself.**

Project-local wins because it is the copy the user can see, refresh and commit. The arbitration
lives in scripts this repo owns rather than in the user's global configuration, which the app still
never writes.

## The surface

| Export | What it answers |
| --- | --- |
| `settingsRegisterScript(settings, event, script)` | Is this script registered on this event here? Keyed on the **basename appearing anywhere in a command string**, so re-quoted paths still match. |
| `projectTwinName(scriptPath)` | The project-local twin of a plugin script: same stem, always `.cjs` (so `maestro-session-cleanup.sh` → `.cjs`). |
| `projectOwnsHook(scriptPath, cwd, event?, env?)` | The guard the plugin's hook scripts call. `290`: reads only the session's own `CLAUDE_PROJECT_DIR` (and its checkout root). |
| `containerRunsProjectHooks(env?)` | `290`: true only with `MAESTRO_WORKER_HOOKS=project` **and** `MAESTRO_WORKER_RUNTIME=docker`. |
| `pluginCopyStandsDown(scriptPath, {cwd, recordDir, projectDirEnv?}, event?)` | `185`: the session-name hook's guard, for a hook whose record is not in `cwd`'s checkout. |

## The session-name hook (`185`)

`maestro-session-name.js` works on the checkout that holds the session's record, which can differ
from its `cwd` (a linked worktree, or a subfolder), so `projectOwnsHook(cwd)` is the wrong question.
It asks `pluginCopyStandsDown` instead:

- The **project `.cjs` copy never stands down**. In a linked worktree the registered command runs
  the copy of the checkout holding `cwd`, not the one the record sits in.
- The **plugin copy stands down** only when the checkout holding `cwd` (else `CLAUDE_PROJECT_DIR`)
  has the copy on disk **and** the hook is registered there, in `CLAUDE_PROJECT_DIR` or the record's
  checkout. With no file to run, yielding would leave the hook running nowhere. The checkout is found
  by `checkoutRootOf` in `gate-project.ts` (`190`), the same project-root walk `session-name.ts` uses.

The twin file is also required for `projectOwnsHook` since `290`, so both guards now need the registration
and the file. Keyed on the registration alone was the header's old wording and is no longer true.

`install.ts`'s `hasHook()` delegates to `settingsRegisterScript`, deliberately: the installer's
idempotency test and the runtime guard must never disagree about what "registered" means. Two
answers to that question would put the two mechanisms at odds. `install.ts` also re-exports
`Settings` / `HookEntry` / `HookCommand`, which now live here.

`projectOwnsHook` (`290`, the tightened rule) returns **false** when the running script is the project's
own `.cjs` copy (its basename is the twin name), so one source file serves as both the plugin's script
and the installed copy. Otherwise, in order:

1. **Docker worker:** true when `containerRunsProjectHooks()` holds (the launcher registered the read-only
   project copies; the image's plugin folder is writable by the worker).
2. **No absolute `CLAUDE_PROJECT_DIR`:** false. Nothing stands down.
3. **Twin file:** the copy must exist at `<checkout holding cwd, else CLAUDE_PROJECT_DIR>/.claude/scripts/<twin>`.
   The twin file is required here, unlike the header's "registration only" wording, because a stand-down
   with nothing to run leaves the hook running nowhere.
4. **Registration:** only the session's own `CLAUDE_PROJECT_DIR` (and its checkout root) counts, read from
   `.claude/settings.json` and `settings.local.json`, and only for a registration whose **whole script name**
   matches (`scriptNameIn`). The payload `cwd`'s settings never count: a session can be working in another
   repository, whose settings anyone could have written.

Stated as a rule: the plugin's copy stands down only when the session's own project still registers the
twin, the twin file is on disk where the command runs it, and the session is not a Docker worker with the
project copies registered.

## Three decisions, each with a failure mode behind it

- **Keyed on the registration and the twin file together (`290`).** Plain `/maestro-uninstall` removes
  the registrations and deliberately **leaves `.claude/scripts/` on disk** (only `--purge` deletes
  them). A registration-only test would then suppress the plugin's hooks in favour of nothing, and a
  file-only test would stand down on a copy nothing registers; the stand-down needs both.
- **Precedence is per hook, not per project.** A partial install still gets the plugin covering the
  registrations the project is missing, so an incomplete install degrades to "everything runs"
  rather than "one hook silently never fires".
- **Nothing is suppressed for a project with no local install.** That is the case the plugin's
  global hooks exist to serve, and it is untouched.

## Protected plugin: the stand-down is now a de-duplication (`290`)

With the maestro plugin installed, enabled and **protected** (`hookDelivery()` in `core/hook-delivery.ts`,
`protectedPluginCopy` in `protected-plugin.ts`), an install or update registers **no** Maestro hook in
`settings.json` or `settings.local.json` and removes any it finds. Then the plugin's `hooks.json` is the
only copy, and nothing stands down. The stand-down above now only matters for a project still on the old
`.claude/scripts` form (a plugin that is not protected, or an install not yet updated). Full delivery rule:
`installing-maestro` SKILL.md, "Hook delivery (`290`)".

## Where the guard is called

Thirteen plugin hook scripts have a project twin and stand down (`updating-maestro` has the count
of sixteen). Twelve call `projectOwnsHook` right after resolving `cwd` and `exit 0` when it is true:
`maestro-session-log.js`, `maestro-subagent-log.js`, `maestro-validate-tasks.js`,
`maestro-inject-agent-context.js`, `maestro-step0.js`, `maestro-enable-task-routing.js`,
`maestro-post-mortem-context.js`, `maestro-human-review-gate.js` (`130`), `maestro-session-heartbeat.js`
(`141`), `maestro-worker-question-gate.js` (`250`), `maestro-manager-question-gate.js` (`266`) and
`maestro-handback-gate.js` (`275`, which fails open). The thirteenth,
`maestro-session-name.js`, calls `pluginCopyStandsDown` instead (`185`, see the session-name
section above). `maestro-channel-write-guard.js` is a `HOOK_SCRIPTS` entry too (since `121`) and stands down
**only in a Docker worker** (`321`); see below. Both guards reach the hooks through the
`maestro-session.cjs` bundle (`plugin-entries/maestro-session.ts`), so a change to it needs `pnpm
--filter maestro build:plugin-libs` — see `plugin-libs-parity`.

**The channel write guard never stands down on the host (`122`).** `121` made it stand down like the
others, and that opened a fail-open path: the plugin copy yielded on the project's *registration*
alone, never checking the project copy could run. With `.claude/scripts/maestro-channel-write-guard.cjs`
or `.claude/scripts/lib/` missing, the project copy exits 1 (`Cannot find module`), which Claude Code
treats as non-blocking — so a reviewer `Write` to `src/` went through, where before `121` the plugin
copy denied it. Stand-down is the right trade for logging hooks (a missed log line is cheap) and the
wrong one for a confinement hook. The guard only ever denies, so both copies running is the stricter
outcome with no duplicate side effects; an older plugin copy denying what a newer project copy
allows is accepted. On the host both copies therefore always run.

**The approval and secret guards follow the same rule (`194`, `233`, `321`).** `maestro-approval-guard.js`
and `maestro-secret-guard.js` only ever deny, and they never call `projectOwnsHook`. In a Docker worker
(`MAESTRO_WORKER_HOOKS=project`, `MAESTRO_WORKER_RUNTIME=docker`) the plugin copy stands down through
`managedCopyOwnsGuard` (`hook-arbitration.ts`, re-exported from `plugin-entries/maestro-session.ts`), and
only on positive proof: the fixed read-only managed settings must register the `.cjs` twin for that event
and tool, and the twin plus its `lib` files must be readable. Any error or doubt means the guard runs.
On the host both copies always run. Accepted limit: a host session with both an old project-local copy and
the plugin still double-fires the three guards.

**The agent step guard calls neither helper (`351`).** `maestro-agent-step-guard.js` only ever denies, and both
copies give the same answer, so they both run everywhere, Docker workers included.

**Known gap, documented not guarded:** the guard's matcher is the file-write tools only, and
reviewer/refactor keep Bash, so a Bash redirect or `tee` is not confined. A post-mortem catching one
doing it is the trigger for a stronger guard; no Bash check exists.

**`maestro-session-cleanup.sh` stands down like the other hooks (`321`).** It calls
`projectOwnsHook(scriptPath, payloadCwd, "SessionEnd")` through `lib/maestro-session.cjs`, so it stands
down when the project registers the `.cjs` twin. Since `064` both copies call the same
`resolveSessionId` + `removeSessionState`, and the `.sh` shells into `node -e` to do it, so the two
cannot disagree about what `SessionEnd` deletes. Removing an already-removed session directory is
idempotent, so even a double fire is unobservable.

## Symlinks, and why the comparison is `realpath`

`290` removed `samePath`: "am I the project's own copy" is now the basename test above, and the only path
comparison left is the checkout lookup, which resolves both sides with `realPathOrResolved` (`runtime-helpers.ts`).
Why `path.resolve` alone is not enough for any comparison of two paths: A hook payload's `cwd` is the path the session was opened at
(`/tmp/p`, `/var/folders/…` on macOS) while `__filename` inside the running script is already the
real one (`/private/tmp/p`). On any project reached through a symlinked ancestor the project's own
copy fails to recognise itself, decides the project owns the hook and stands down — and the
plugin's copy stands down for the same registration, so **the hook then runs nowhere at all**: no
error, no output, nothing in the log. Both sides are `realpathSync`'d, each falling back to
`resolve` for a path that does not exist.

## The bootstrap trap

The guard lives in the plugin's copy of the scripts, which sits in the **version-keyed cache**. It
reaches a machine only on a `plugin.json` version bump and re-pull — so the fix for the version trap
is itself subject to the version trap, and an existing stale install keeps double-firing until it
re-pulls. This is why the change shipped with `plugins/maestro/.claude-plugin/plugin.json` at
`0.3.3`. See `updating-maestro`.

## Tests

`apps/maestro/test/core/hook-arbitration.test.ts` covers the predicates in isolation.
`test/core/channel-guard-install.test.ts` (`121`, reworked by `122`) pins the guard's *non*-stand-down:
after `installRuntime` both the plugin's `maestro-channel-write-guard.js` and the project copy
`.claude/scripts/maestro-channel-write-guard.cjs` deny a reviewer write outside its own `.claude/channels/<scope>/` (`144`)
(each once, no filesystem side effects); with the project script or its `lib/` deleted the project copy
throws and the plugin copy still denies; a guard registered only in `settings.local.json` does not
silence the plugin copy. `test/core/hook-registration-parity.test.ts` (`122`) fails if any
`hooks.json` script lacks a same-event, same-matcher `HOOK_REGISTRATIONS` twin in `install.ts` or
`maestro-install.js`. The four
end-to-end cases in `test/core/install.test.ts` run the **real** `plugins/maestro/scripts/*.js`
against a real install: the plugin stands down for an installed project (and the project's own copy
then logs exactly once), still runs for a Maestro project with no local install, runs again after a
non-purging uninstall, and its `SubagentStart` injection emits nothing while the project's copy still
emits its HANDOFF block.
