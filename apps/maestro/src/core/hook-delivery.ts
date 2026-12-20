// `290`: which copy of Maestro's hooks a project's sessions run, and the settings edits that follow.
//
// Claude Code runs hooks outside the Bash sandbox. The project-local form
// (`node "$(git rev-parse --show-toplevel …)/.claude/scripts/maestro-*.cjs"`) runs a file a sandboxed
// session can replace (rename a parent folder, or cd into another repository holding its own copy). The
// plugin's `hooks/hooks.json` runs from the installed plugin's cache folder instead. So when that copy is
// installed, applies to the project, is enabled, delivers every Maestro hook and is PROTECTED (no folder a
// sandboxed session can write or rename into holds it, `protectedPluginCopy`), an install or update
// registers no Maestro hook in the project's settings and removes the ones it finds. Otherwise the
// project-local form stays, and the install output says the hooks are not protected and why.
//
// All or nothing on purpose: a plugin that lacks one hook (an older install than the app's runtime) keeps
// the whole project on the project form, rather than splitting the hooks across two versions.
//
// Rides the `maestro-skill-availability` bundle (with `protected-plugin.ts`) for `maestro-install.js`.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { removeHooksWhere, scriptNameIn, type Settings } from "./hook-arbitration.js";
import { HOOK_REGISTRATIONS, type HookRegistration } from "./hook-registrations.js";
import { installAppliesTo, isProtectedCopy, protectedPluginCopy } from "./protected-plugin.js";
import { isSandboxed, readSkillSettings } from "./skill-availability.js";
import { listWorktrees } from "./worktree-list.js";

type Env = NodeJS.ProcessEnv;

export interface HookDelivery {
  /** True when every Maestro hook runs from the protected plugin copy, so settings register none. */
  protected: boolean;
  delivery: "plugin" | "project";
  /** Why the hooks are not protected; null when they are. */
  why: string | null;
  /** The plugin copy that delivers them, when protected. */
  pluginRoot: string | null;
  pluginVersion: string | null;
}

/** Every Maestro hook script name (`.cjs`), for matching a project-form registration. */
export const MAESTRO_HOOK_SCRIPT_NAMES: ReadonlySet<string> = new Set(HOOK_REGISTRATIONS.map((r) => r.script));

function realPathOr(p: string): string {
  try {
    return fs.realpathSync(p);
  } catch {
    return path.resolve(p);
  }
}

/** The plugin script a registration's `.cjs` twin comes from: same stem, `.js` (or `.sh`). */
function pluginStems(reg: HookRegistration): string[] {
  const stem = reg.script.replace(/\.cjs$/, "");
  return [`${stem}.js`, `${stem}.sh`];
}

/**
 * The registrations a plugin `hooks.json` does NOT deliver (same event, same matcher, the twin script run
 * from `${CLAUDE_PLUGIN_ROOT}/scripts/`). Empty means it delivers all of them.
 */
export function undeliveredHooks(hooksJson: unknown, regs: readonly HookRegistration[] = HOOK_REGISTRATIONS): string[] {
  const hooks = hooksJson && typeof hooksJson === "object" ? (hooksJson as { hooks?: unknown }).hooks : undefined;
  const byEvent = hooks && typeof hooks === "object" ? (hooks as Record<string, unknown>) : {};
  return regs
    .filter((reg) => {
      const entries = byEvent[reg.event];
      if (!Array.isArray(entries)) return true;
      const targets = pluginStems(reg).map((s) => `\${CLAUDE_PLUGIN_ROOT}/scripts/${s}`);
      return !entries.some((entry) => {
        if (!entry || typeof entry !== "object") return false;
        const e = entry as { matcher?: unknown; hooks?: unknown };
        if ((typeof e.matcher === "string" ? e.matcher : "") !== reg.matcher || !Array.isArray(e.hooks)) return false;
        return e.hooks.some((h) => {
          if (!h || typeof h !== "object") return false;
          const c = h as { command?: unknown; args?: unknown };
          const words = [c.command, ...(Array.isArray(c.args) ? c.args : [])].filter(
            (w): w is string => typeof w === "string"
          );
          return words.some((w) => targets.some((t) => w === t || w.includes(t)));
        });
      });
    })
    .map((reg) => reg.id);
}

export interface HookDeliveryOptions {
  env?: Env;
  /** The home whose `.claude/settings.json` holds the user's `enabledPlugins` (default: `env.HOME`). */
  homeDir?: string;
}

/** Does Claude Code run the protected plugin's hooks for `projectRoot`'s sessions? */
export function hookDelivery(projectRoot: string, opts: HookDeliveryOptions = {}): HookDelivery {
  const env = opts.env ?? process.env;
  const project = (why: string): HookDelivery => ({
    protected: false,
    delivery: "project",
    why,
    pluginRoot: null,
    pluginVersion: null,
  });
  const copy = protectedPluginCopy(projectRoot, { env });
  if (!isProtectedCopy(copy)) return project(copy.why);
  const scope = copy.scope ?? null;
  // `356`: the one rule for which record applies here (`installAppliesTo`), shared with `recordedInstall`.
  // Unreachable after `356` except by a filesystem race: `protectedPluginCopy` only returns a record that
  // `installAppliesTo` already accepted for this `projectRoot`, and this second check reads the same record.
  // It can differ only when the disk changes between the two checks (a worktree pruned, its `gitdir` pointer
  // rewritten, or a link on either path re-pointed). Kept as defence in depth: it fails closed (project form)
  // in that race, and keeps hookDelivery correct if `protectedPluginCopy`'s record choice ever changes.
  if (installAppliesTo({ scope, projectPath: copy.projectPath ?? null }, projectRoot) === null)
    return project(
      `the installed maestro plugin is a ${scope}-scope install for ${copy.projectPath ?? "another project"}, not this project`
    );
  const home = opts.homeDir ?? (env.HOME || os.homedir());
  const enabled = readSkillSettings(projectRoot, home, isSandboxed(env)).plugins.get("maestro");
  if (enabled !== true) return project("the maestro plugin is not enabled (enabledPlugins) for this project");
  let hooksJson: unknown = null;
  try {
    hooksJson = JSON.parse(fs.readFileSync(path.join(copy.root, "hooks", "hooks.json"), "utf8"));
  } catch {
    return project(`the installed maestro plugin (${copy.version ?? copy.root}) has no readable hooks/hooks.json`);
  }
  const missing = undeliveredHooks(hooksJson);
  if (missing.length > 0)
    return project(
      `the installed maestro plugin (${copy.version ?? copy.root}) does not deliver ${missing.join(", ")}; update the plugin with /plugin, then re-run the install`
    );
  return { protected: true, delivery: "plugin", why: null, pluginRoot: copy.root, pluginVersion: copy.version };
}

/** Remove every Maestro hook registration (the project-local form) from `settings`, in place. Returns the ids. */
export function removeMaestroHooks(settings: Settings): string[] {
  return removeHooksWhere(settings, (command) => scriptNameIn(command, MAESTRO_HOOK_SCRIPT_NAMES));
}

/** Does `settings` register any Maestro hook in the project-local form? */
export function registersMaestroHooks(settings: unknown): boolean {
  const hooks = settings && typeof settings === "object" ? (settings as Settings).hooks : undefined;
  if (!hooks || typeof hooks !== "object") return false;
  return Object.values(hooks).some(
    (entries) =>
      Array.isArray(entries) &&
      entries.some(
        (e) =>
          e &&
          Array.isArray(e.hooks) &&
          e.hooks.some((h) => h && scriptNameIn(h.command, MAESTRO_HOOK_SCRIPT_NAMES) !== null)
      )
  );
}

/**
 * The other worktrees of `projectRoot`'s repository (none on failure). Lists through `worktree-list.ts`,
 * the reviewed module that runs `git worktree list`, so this file starts no process of its own.
 */
export function linkedWorktrees(projectRoot: string): string[] {
  const main = realPathOr(projectRoot);
  return listWorktrees(projectRoot)
    .map((w) => w.path)
    .filter((p) => p && realPathOr(p) !== main);
}

/**
 * Task worktrees whose own `.claude/settings.json` or `settings.local.json` still registers Maestro hooks in
 * the project-local form. Their sessions keep running the replaceable `.claude/scripts` copies until the
 * worktree is updated (or removed), so the install output lists them.
 */
export function oldFormWorktrees(worktrees: readonly string[]): string[] {
  return worktrees.filter((wt) =>
    ["settings.json", "settings.local.json"].some((file) => {
      try {
        return registersMaestroHooks(JSON.parse(fs.readFileSync(path.join(wt, ".claude", file), "utf8")));
      } catch {
        return false;
      }
    })
  );
}
