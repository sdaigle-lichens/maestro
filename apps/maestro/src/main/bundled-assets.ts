// Where the files the app SHIPS live, decided from the app's own path.
//
// The node-side core deliberately has no default for this. Resolving it from a module's own
// location is what was wrong before: electron-vite bundles `src/main` into `out/main` for `dev`
// as well as `build`, so `import.meta.dirname` is the build output directory rather than any
// source tree, and in a packaged app it is a path inside `app.asar`. A walk up from there found
// the plugin in exactly one of those three modes and returned null in the others — which shows up
// only as an agent picker that has quietly lost the bundled Maestro subagents.
//
// `app.getAppPath()` is the fixed point instead: `apps/maestro` in the monorepo (dev, build and
// `electron .` alike, because it is the directory holding the package.json Electron was pointed
// at), and `…/resources/app.asar` when packaged. Both are the app's own location, not its
// compiler's output.

import fs from "node:fs";
import path from "node:path";
import { app } from "electron";
import { BUNDLED_AGENTS_REL, findUpBundledAgents } from "../core/discovery.js";

/**
 * The Maestro plugin's bundled subagents, or null if this build does not ship them.
 *
 * Three sources, in order:
 *
 * 1. `MAESTRO_BUNDLED_AGENTS_DIR` — the explicit override, so a probe or a packaging layout we
 *    have not met can name the directory outright.
 * 2. The packaged app's unpacked resources. `plugins/` is data read with `fs.readdirSync`, so it
 *    ships beside `app.asar` rather than inside it — an asar path is not a real directory.
 * 3. A search upward from the app path, which is what finds `plugins/maestro/agents`
 *    two levels above `apps/maestro` when running from this repo.
 */
export function bundledAgentsDir(): string | null {
  const fromEnv = process.env.MAESTRO_BUNDLED_AGENTS_DIR;
  if (fromEnv && fs.existsSync(fromEnv)) return fromEnv;

  if (app.isPackaged) {
    const packaged = path.join(process.resourcesPath, BUNDLED_AGENTS_REL);
    if (fs.existsSync(packaged)) return packaged;
  }

  return findUpBundledAgents(app.getAppPath());
}

/**
 * The bundled Maestro PLUGIN's root — the directory `plugins/maestro` itself.
 *
 * Why the pane needs it, and why declaring skill names was not enough. A pane session runs with
 * `settingSources: []`, which loads no user, project or local settings — and therefore no
 * installed plugins. `skills: ['super-help', 'create-skill', …]` names skills the CLI then cannot
 * resolve, and the `Skill` tool answers "Unknown skill" for every one of them. Measured in the
 * window; nothing failed and nothing was logged, which is what makes it worth this comment.
 *
 * So the plugin is loaded PROGRAMMATICALLY instead, which is the same trade `settingSources: []`
 * makes everywhere else in this app: everything the session gets is passed in by name from here,
 * rather than merged in from files nobody looked at. The one this app ships is the one it loads —
 * a plugin the user installed globally still does not reach a pane session.
 *
 * MEASURED, BECAUSE THE OBVIOUS OBJECTION IS RIGHT ABOUT `settingSources` AND WRONG HERE. This
 * plugin also ships `hooks/hooks.json`, whose `PreToolUse` entry appends every tool call to
 * `<project>/.claude/maestro_session.log.jsonl` — which is exactly the pollution SESSION-PANE-PLAN
 * names as a reason not to load project settings, since the session log views are built for
 * orchestrator runs. Checked in the window against a fixture that HAS a `maestro.json` (the hook
 * no-ops without one, so a fixture without one would have proved nothing): after a turn that read
 * a file, no log file exists. A plugin loaded through this option contributes its skills, agents
 * and commands; its hooks do not run.
 *
 * Derived from `bundledAgentsDir()` rather than searched for separately, so the two cannot end up
 * pointing at different checkouts: the agents directory is `<plugin>/agents`.
 */
export function bundledPluginDir(): string | null {
  const agents = bundledAgentsDir();
  return agents ? path.dirname(agents) : null;
}

/**
 * The version this build's bundled `maestro` plugin ships — `bundledPluginDir()`'s own
 * `.claude-plugin/plugin.json`. Read straight off disk rather than through `getInstalledPlugins()`
 * (`~/.claude/plugins/installed_plugins.json`): the bundled copy is this app's own asset, not
 * something a marketplace installed, so it may not appear in that file at all — and if the user
 * has ALSO installed `maestro` from a marketplace, that entry describes a different copy.
 *
 * Null when the build ships no bundled agents, or the manifest can't be read — a fork's provenance
 * then records `pluginVersion: null` rather than failing the fork over a version nobody asked for.
 */
export function bundledPluginVersion(): string | null {
  const dir = bundledPluginDir();
  if (!dir) return null;
  try {
    const manifest = JSON.parse(fs.readFileSync(path.join(dir, ".claude-plugin", "plugin.json"), "utf8")) as {
      version?: string;
    };
    return manifest.version ?? null;
  } catch {
    return null;
  }
}

/**
 * The global Docs page's Maestro-app corpus, merged from two directories:
 *
 * 1. `<bundled plugin>/docs/app/` — the end-user docs. They live in the plugin, not here, because
 *    `maestro-help` reads them relative to its own skill directory, and a marketplace install
 *    copies the plugin folder alone. Found through `bundledPluginDir()`, so the app and the skill
 *    read the one copy.
 * 2. `apps/maestro/docs/app/` — app-only pages (the art credits) the plugin has no reason to ship.
 *    `app.getAppPath()` resolves onto it in every mode, one join away.
 *
 * `MAESTRO_APP_DOCS_DIR` replaces both. Directories that don't exist are dropped; every caller
 * degrades gracefully on an empty list — see `global-docs.ts`.
 */
export function maestroAppDocsDirs(): string[] {
  const fromEnv = process.env.MAESTRO_APP_DOCS_DIR;
  if (fromEnv) return fs.existsSync(fromEnv) ? [fromEnv] : [];

  const plugin = bundledPluginDir();
  const dirs = [plugin ? path.join(plugin, "docs", "app") : null, path.join(app.getAppPath(), "docs", "app")];
  return dirs.filter((d): d is string => d !== null && fs.existsSync(d));
}
