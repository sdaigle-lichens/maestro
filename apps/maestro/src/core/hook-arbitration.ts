// Which copy of a Maestro hook runs when both delivery paths are live.
//
// Two things can register the same hooks. A project installed by `installRuntime()` or
// `maestro-install.js` registers them in its own `.claude/settings.json`, pointing at
// `$CLAUDE_PROJECT_DIR/.claude/scripts/`; the maestro plugin registers them globally from its
// `hooks.json`, pointing into the marketplace cache. A machine with both used to fire every hook
// TWICE — every tool call logged twice, every subagent's context injected twice, and, because the
// two copies are independently versioned snapshots, sometimes from two DIFFERENT runtime versions.
//
// The arbitration lives here, in scripts this repo owns, rather than in the user's global
// configuration — which the app reads to notice things and never writes. The rule:
//
//   THE PLUGIN'S COPY OF A HOOK STANDS DOWN WHEN THE SESSION'S OWN PROJECT REGISTERS THAT SAME HOOK
//   ITSELF AND ITS COPY OF THE SCRIPT EXISTS (or, in a Docker worker, when `MAESTRO_WORKER_HOOKS=project`).
//
// ONE EXCEPTION: the channel write guard (`maestro-channel-write-guard`, task 122). The plugin's
// copy of that hook NEVER stands down, even when the project registers it, so the guard cannot be
// switched off by a project-local registration (or a stale local copy) leaving it uncovered.
// The approval guard (`maestro-approval-guard`, task 194) is exempt for the same reason, and so is
// the secret guard (`233`). `321`: in a Docker worker those three guards DO stand down, but only through
// `managedCopyOwnsGuard`, which needs positive proof that the read-only managed copy is registered for
// the event and can run; on the host they keep running from both copies.
//
// `290`: the project-local form runs a file a sandboxed session can replace, and Claude Code runs
// hooks outside the sandbox. With the plugin installed and protected, an install registers NO Maestro
// hook in settings (hook-delivery.ts), so the plugin's copy is the one that runs. The stand-down is
// now only a de-duplication against a project still registering the old form, and it reads only the
// SESSION'S OWN project (`CLAUDE_PROJECT_DIR`), never the payload cwd's settings, which may belong to
// another repository. Precedence stays per hook: a partial old-form install still gets the plugin
// covering the rest. Nothing is suppressed for a project with no local registration.
//
// KEYED ON THE REGISTRATION, NEVER ON THE TWIN FILE ALONE. Plain `/maestro-uninstall` removes
// the registrations and deliberately LEAVES `.claude/scripts/` on disk (only `--purge` deletes
// them). A file-existence test would then suppress the plugin's hooks in favour of hooks nobody
// runs — turning Maestro off entirely instead of falling back to the plugin.
//
// Note this can only take effect once the plugin cache holds a copy of these scripts that carries
// the guard, i.e. after a `plugin.json` version bump — see the `updating-maestro` skill.

import fs from "node:fs";
import path from "node:path";

import { checkoutRootOf } from "./gate-project.js";
import { realPathOrResolved } from "./runtime-helpers.js";

// Exported for uninstall.ts and install.ts, which read the same settings.json with the same
// tolerance for keys neither module wrote.
export interface HookCommand {
  type?: string;
  command?: string;
  [k: string]: unknown;
}
export interface HookEntry {
  matcher?: string;
  hooks?: HookCommand[];
  [k: string]: unknown;
}
export interface Settings {
  hooks?: Partial<Record<string, HookEntry[]>>;
  [k: string]: unknown;
}

/**
 * Does `settings` register `script` on `event`?
 *
 * Keyed on the script's basename appearing anywhere in a command string, not on an exact command
 * match: users re-quote paths, and both callers need the same tolerance — the installer so a
 * re-quoted command doesn't get a duplicate entry that fires twice, the runtime guard so a
 * re-quoted command is still recognised as the project owning that hook.
 */
export function settingsRegisterScript(settings: Settings, event: string, script: string): boolean {
  const entries = settings.hooks?.[event];
  if (!Array.isArray(entries)) return false;
  return entries.some(
    (e) =>
      e &&
      Array.isArray(e.hooks) &&
      e.hooks.some((h) => h && typeof h.command === "string" && h.command.includes(script))
  );
}

/**
 * Every `.claude/scripts/<name>` reference in a command string. Stopping at quotes, whitespace and
 * shell separators is what keeps the captured name a filename.
 */
const SCRIPT_REFERENCE = /\.claude[/\\]scripts[/\\]([^"'\s;|&]+)/g;

/**
 * Which of `names` does this command run? Both halves are required: path alone would claim a
 * user's own script that happens to live in `.claude/scripts/`; name alone would claim
 * `~/bin/maestro-session-log.cjs`, which is not ours to delete. The comparison is on the whole
 * basename, not a substring, so a user's `maestro-session-log-wrapper.cjs` survives. Matched by
 * pattern so a user who re-quoted or re-prefixed a command still gets it found.
 */
export function scriptNameIn(command: unknown, names: ReadonlySet<string>): string | null {
  if (typeof command !== "string") return null;
  for (const m of command.matchAll(SCRIPT_REFERENCE)) {
    const name = path.posix.basename(m[1]);
    if (names.has(name)) return name;
  }
  return null;
}

/**
 * Strip every hook whose command `scriptIn` names from `settings` in place. Returns the ids
 * (`<event>:<script>`) removed.
 *
 * Entries and event lists are pruned only where WE emptied them: an entry the user left empty, and
 * an event we never matched, come out exactly as they went in. That is the difference between
 * "removed our hooks" and "tidied the user's settings file", and only the first is ours to do.
 * Shared by the installer (retired scripts) and the uninstaller (every Maestro script).
 */
export function removeHooksWhere(settings: Settings, scriptIn: (command: unknown) => string | null): string[] {
  const removed: string[] = [];
  const hooks = settings.hooks;
  if (!hooks || typeof hooks !== "object") return removed;

  for (const event of Object.keys(hooks)) {
    const entries = hooks[event];
    if (!Array.isArray(entries)) continue;
    const emptied = new Set<unknown>();
    for (const entry of entries) {
      if (!entry || !Array.isArray(entry.hooks)) continue;
      const kept = entry.hooks.filter((h) => {
        const script = h && scriptIn(h.command);
        if (script) removed.push(`${event}:${script}`);
        return !script;
      });
      if (kept.length === entry.hooks.length) continue;
      entry.hooks = kept;
      if (kept.length === 0) emptied.add(entry);
    }
    if (emptied.size === 0) continue;
    const keptEntries = entries.filter((e) => !emptied.has(e));
    if (keptEntries.length === 0) delete hooks[event];
    else hooks[event] = keptEntries;
  }

  if (removed.length > 0 && Object.keys(hooks).length === 0) delete settings.hooks;
  return removed;
}

/**
 * The project-local twin of a plugin script: same stem, always `.cjs`.
 *
 * The installer renames every copied hook script to `.cjs` because a project's package.json may
 * say `"type": "module"`, which would make node parse their `require()` as ESM. The stem rule also
 * covers `maestro-session-cleanup.sh`, whose project twin is `maestro-session-cleanup.cjs`.
 */
export function projectTwinName(scriptPath: string): string {
  return path.basename(scriptPath).replace(/\.(js|cjs|sh)$/, "") + ".cjs";
}

/**
 * `290`: set to `project` (with `MAESTRO_WORKER_RUNTIME=docker`) by the Docker worker launcher when it
 * registers the read-only project copies of Maestro's hooks in the container's launch settings. The
 * image's plugin folder is writable by the container session, so there the project copies are the ones
 * that must run, and every plugin copy that may stand down does.
 */
export const CONTAINER_HOOKS_ENV = "MAESTRO_WORKER_HOOKS";

/** Does this (container) session run the read-only project copies of every Maestro hook? */
export function containerRunsProjectHooks(env: NodeJS.ProcessEnv = process.env): boolean {
  return env[CONTAINER_HOOKS_ENV] === "project" && env.MAESTRO_WORKER_RUNTIME === "docker";
}

/**
 * `321`: where Claude Code reads managed settings inside the worker image (Linux), where the launcher mounts
 * its read-only file. worker-runtime.ts's `CONTAINER_MANAGED_SETTINGS` is this value.
 */
export const MANAGED_SETTINGS_PATH = "/etc/claude-code/managed-settings.json";

/** The one command form the launcher writes for a managed hook: `node '<absolute path>'` (`containerProjectHooks`). */
const MANAGED_COMMAND = /^node '(\/[^']+)'$/;

/** Does a hook `matcher` certainly cover `toolName`? Only an empty/`*` matcher or a plain `A|B` list counts. */
function matcherCovers(matcher: unknown, toolName: string | undefined): boolean {
  if (matcher === undefined || matcher === "" || matcher === "*") return true;
  if (typeof matcher !== "string" || !/^[A-Za-z0-9_]+(?:\|[A-Za-z0-9_]+)*$/.test(matcher)) return false;
  return !!toolName && matcher.split("|").includes(toolName);
}

/** Is `file` a regular file this process can read, with every `./lib/*.cjs` it requires present too? */
function runnableScript(file: string): boolean {
  if (!fs.statSync(file).isFile()) return false;
  fs.accessSync(file, fs.constants.R_OK);
  const text = fs.readFileSync(file, "utf8");
  for (const m of text.matchAll(/require\(\s*["']\.\/(lib\/[^"']+)["']\s*\)/g)) {
    const lib = path.join(path.dirname(file), m[1]);
    if (!fs.statSync(lib).isFile()) return false;
    fs.accessSync(lib, fs.constants.R_OK);
  }
  return true;
}

/**
 * `321`: should a GUARD's plugin copy stand down in a Docker worker? The fail-closed form of the container
 * branch of {@link projectOwnsHook}, for the hooks that only ever deny (approval, channel-write and secret
 * guards). True only when ALL of these are positively seen:
 *   - this is not the project copy itself (`.cjs` twin), and `containerRunsProjectHooks(env)`;
 *   - the managed settings file (read-only in the container, a project cannot lift its hooks) parses and
 *     registers, on `event`, the launcher's `node '<abs>/.claude/scripts/<twin>'` command under a matcher that
 *     certainly covers `toolName`;
 *   - that twin is a readable regular file, and every `./lib/*.cjs` it requires is too.
 * Anything else, any error included, returns false: the plugin copy then runs, so the guard can fire twice
 * but never zero times.
 */
export function managedCopyOwnsGuard(
  scriptPath: string,
  event: string | undefined,
  toolName: string | undefined,
  env: NodeJS.ProcessEnv = process.env,
  managedPath: string = MANAGED_SETTINGS_PATH
): boolean {
  try {
    if (!scriptPath || !event) return false;
    const twin = projectTwinName(scriptPath);
    if (path.basename(scriptPath) === twin) return false;
    if (!containerRunsProjectHooks(env)) return false;
    const parsed: unknown = JSON.parse(fs.readFileSync(managedPath, "utf8"));
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return false;
    const entries = (parsed as Settings).hooks?.[event];
    if (!Array.isArray(entries)) return false;
    for (const entry of entries) {
      if (!entry || !Array.isArray(entry.hooks) || !matcherCovers(entry.matcher, toolName)) continue;
      for (const h of entry.hooks) {
        if (!h || (h.type !== undefined && h.type !== "command") || typeof h.command !== "string") continue;
        const file = MANAGED_COMMAND.exec(h.command)?.[1];
        if (!file || path.posix.normalize(file) !== file) continue;
        if (!file.endsWith(`/.claude/scripts/${twin}`)) continue;
        try {
          if (runnableScript(file)) return true;
        } catch {
          // unreadable: not a copy that positively runs; look on, else run.
        }
      }
    }
    return false;
  } catch {
    return false;
  }
}

/**
 * Settings files a project's own hooks can be registered in, in the order Claude Code merges them.
 * `settings.local.json` is the user's untracked tier — the installer never writes it, but a user
 * who moved our hooks there still owns those hooks and must not get them fired twice.
 */
const PROJECT_SETTINGS_FILES = ["settings.json", "settings.local.json"] as const;

/** Does `dir/.claude/<settings file>` register `twin` (a `.claude/scripts/` path, whole basename) on `event`? */
function registersTwin(dir: string, twin: string, event?: string): boolean {
  const names = new Set([twin]);
  for (const file of PROJECT_SETTINGS_FILES) {
    let settings: Settings;
    try {
      const parsed: unknown = JSON.parse(fs.readFileSync(path.join(dir, ".claude", file), "utf8"));
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) continue;
      settings = parsed as Settings;
    } catch {
      // Absent or unparseable ⇒ nothing project-local is registered there. An unparseable file
      // means Claude Code isn't running those hooks either, so the plugin's copy should.
      continue;
    }
    const hooks = settings.hooks;
    if (!hooks || typeof hooks !== "object") continue;
    const events = event ? [event] : Object.keys(hooks);
    for (const e of events) {
      const entries = hooks[e];
      if (!Array.isArray(entries)) continue;
      for (const entry of entries)
        if (entry && Array.isArray(entry.hooks) && entry.hooks.some((h) => h && scriptNameIn(h.command, names)))
          return true;
    }
  }
  return false;
}

/**
 * Should this copy of a hook script stand down in favour of the project's own?
 *
 * `scriptPath` is the running script (`__filename`), `cwd` the hook payload's working folder, and
 * `event` the payload's `hook_event_name` when it carries one — omit it and every registered event
 * is considered, which is the safe superset.
 *
 * `290`: the rule.
 *   - The project's own copy (`.cjs`, the installer's name for it) never stands down. One source file is
 *     both the plugin's script and the copy installed into a project.
 *   - A plugin copy stands down in a Docker worker whose launcher registered the read-only project copies
 *     (`containerRunsProjectHooks`).
 *   - Otherwise only when the SESSION'S OWN project, `CLAUDE_PROJECT_DIR` (or its checkout root), registers
 *     the twin in its `.claude/settings.json` or `settings.local.json`, AND the twin file exists where the
 *     registered command runs it (the checkout holding `cwd`, else `CLAUDE_PROJECT_DIR`). Never on the
 *     strength of the payload `cwd`'s settings: the session can be working in another repository, whose
 *     settings file anyone could have written. With no `CLAUDE_PROJECT_DIR`, nothing stands down.
 *
 * This is a de-duplication against hooks Claude Code is really running (a project still on the old
 * `.claude/scripts` form), not a precedence rule: an install with the plugin protected registers no
 * Maestro hook in settings, so the plugin's copy runs. Keyed on the registration, never on the twin
 * file alone: a plain `/maestro-uninstall` leaves the copies on disk with nothing running them.
 */
export function projectOwnsHook(
  scriptPath: string,
  cwd: string,
  event?: string,
  env: NodeJS.ProcessEnv = process.env
): boolean {
  if (!scriptPath) return false;
  const twin = projectTwinName(scriptPath);
  if (path.basename(scriptPath) === twin) return false;
  if (containerRunsProjectHooks(env)) return true;
  const projectDir = env.CLAUDE_PROJECT_DIR;
  if (!projectDir || !path.isAbsolute(projectDir)) return false;
  const runs = (cwd && path.isAbsolute(cwd) ? checkoutRootOf(cwd) : null) ?? projectDir;
  if (!fs.existsSync(path.join(runs, ".claude", "scripts", twin))) return false;
  const own = [projectDir, checkoutRootOf(projectDir)].filter((d): d is string => !!d);
  return [...new Set(own.map((d) => realPathOrResolved(d)))].some((d) => registersTwin(d, twin, event));
}

/**
 * The session-name hook's form of `projectOwnsHook` (`185`). `290`: the record's folder no longer counts,
 * since it is found from the payload; only the session's own project decides, as for every other hook.
 */
export function pluginCopyStandsDown(
  scriptPath: string,
  where: { cwd: string; recordDir?: string; projectDirEnv?: string },
  event?: string,
  env: NodeJS.ProcessEnv = process.env
): boolean {
  const projectEnv = where.projectDirEnv !== undefined ? { ...env, CLAUDE_PROJECT_DIR: where.projectDirEnv } : env;
  return projectOwnsHook(scriptPath, where.cwd, event, projectEnv);
}
