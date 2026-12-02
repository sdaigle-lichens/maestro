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
//   THE PLUGIN'S COPY OF A HOOK STANDS DOWN WHEN THE PROJECT REGISTERS THAT SAME HOOK ITSELF.
//
// ONE EXCEPTION: the channel write guard (`maestro-channel-write-guard`, task 122). The plugin's
// copy of that hook NEVER stands down, even when the project registers it, so the guard cannot be
// switched off by a project-local registration (or a stale local copy) leaving it uncovered.
// The approval guard (`maestro-approval-guard`, task 194) is exempt for the same reason.
//
// Project-local wins because it is the copy the user can see, refresh and commit. Precedence is
// per hook, not per project: a partial install (some registrations missing) still gets the plugin
// covering the rest, so an incomplete install degrades to "everything runs" rather than "one hook
// silently never fires". Nothing at all is suppressed for a project with no local install — that
// is the case the plugin's global hooks exist to serve, and it keeps working untouched.
//
// KEYED ON THE REGISTRATION, NEVER ON THE TWIN FILE EXISTING. Plain `/maestro-uninstall` removes
// the registrations and deliberately LEAVES `.claude/scripts/` on disk (only `--purge` deletes
// them). A file-existence test would then suppress the plugin's hooks in favour of hooks nobody
// runs — turning Maestro off entirely instead of falling back to the plugin, which is a worse
// failure than the double-firing this fixes.
//
// Note this can only take effect once the plugin cache holds a copy of these scripts that carries
// the guard, i.e. after a `plugin.json` version bump — see the `updating-maestro` skill.

import fs from "node:fs";
import path from "node:path";

import { checkoutRootOf } from "./gate-project.js";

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
 * Are these the same directory, through symlinks?
 *
 * `path.resolve` alone is not enough and the failure is SILENT AND TOTAL. A hook payload's `cwd` is
 * the path the session was opened at (`/tmp/p`, `/var/folders/...`), while `__filename` inside the
 * running script is already the real one (`/private/tmp/p`) — so on any project reached through a
 * symlinked ancestor, the project's OWN copy of a hook fails to recognise itself, decides the
 * project owns the hook and stands down. The plugin's copy stands down for the same registration,
 * and the hook then runs nowhere at all: no error, no output, nothing in the log.
 *
 * `realpathSync` throws on a path that does not exist (a project with no `.claude/scripts/`), which
 * is a legitimate answer of "not the same", so each side falls back to `resolve`.
 */
function samePath(a: string, b: string): boolean {
  return realPathOrResolved(a) === realPathOrResolved(b);
}

/** `realpath` of `p`, or `path.resolve(p)` when it does not exist. Shared with install.ts. */
export function realPathOrResolved(p: string): string {
  try {
    return fs.realpathSync(path.resolve(p));
  } catch {
    return path.resolve(p);
  }
}

/**
 * Settings files a project's own hooks can be registered in, in the order Claude Code merges them.
 * `settings.local.json` is the user's untracked tier — the installer never writes it, but a user
 * who moved our hooks there still owns those hooks and must not get them fired twice.
 */
const PROJECT_SETTINGS_FILES = ["settings.json", "settings.local.json"] as const;

/**
 * `projectOwnsHook` for a hook whose project is not simply the payload's `cwd` (the session-name
 * hook, which works on the checkout holding the session's record): should this copy stand down?
 *
 *   - A project copy (`.cjs`, the installer's name for it) never does. The registered command runs
 *     the copy of the checkout holding `cwd` (else `CLAUDE_PROJECT_DIR`), which in a linked worktree
 *     is not the checkout the record sits in.
 *   - The plugin's copy does only when that checkout has the copy the command would run AND the hook
 *     is registered there, in `projectDirEnv` or in `recordDir`. With no file to run, yielding would
 *     leave the hook running nowhere.
 */
export function pluginCopyStandsDown(
  scriptPath: string,
  where: { cwd: string; recordDir: string; projectDirEnv?: string },
  event?: string
): boolean {
  const twin = projectTwinName(scriptPath);
  if (path.basename(scriptPath) === twin) return false;
  const runs = checkoutRootOf(where.cwd) ?? where.projectDirEnv;
  if (!runs || !fs.existsSync(path.join(runs, ".claude", "scripts", twin))) return false;
  return [runs, where.recordDir, where.projectDirEnv].some((dir) => !!dir && projectOwnsHook(scriptPath, dir, event));
}

/**
 * Should this copy of a hook script stand down in favour of the project's own?
 *
 * `scriptPath` is the running script (`__filename`), `cwd` the project from the hook payload, and
 * `event` the payload's `hook_event_name` when it carries one — omit it and every registered event
 * is considered, which is the safe superset.
 *
 * Always false for the project's own copy: it is the copy that should run, never the one that
 * yields. That check is what lets one source file serve as both the plugin's script and the copy
 * installed into a project.
 */
export function projectOwnsHook(scriptPath: string, cwd: string, event?: string): boolean {
  if (!cwd || !scriptPath) return false;

  const projectScripts = path.join(cwd, ".claude", "scripts");
  if (samePath(path.dirname(scriptPath), projectScripts)) return false;

  const twin = projectTwinName(scriptPath);
  for (const file of PROJECT_SETTINGS_FILES) {
    let settings: Settings;
    try {
      const parsed: unknown = JSON.parse(fs.readFileSync(path.join(cwd, ".claude", file), "utf8"));
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) continue;
      settings = parsed as Settings;
    } catch {
      // Absent or unparseable ⇒ nothing project-local is registered there. An unparseable file
      // means Claude Code isn't running those hooks either, so the plugin's copy should.
      continue;
    }
    const events = event ? [event] : Object.keys(settings.hooks ?? {});
    if (events.some((e) => settingsRegisterScript(settings, e, twin))) return true;
  }
  return false;
}
