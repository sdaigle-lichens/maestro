// A recorded maestro plugin install for tests that resolve the protected copy (`289`).
//
// The protected copy is the folder `installed_plugins.json` records. A test HOME (and CLAUDE_CONFIG_DIR)
// must hold that record, or the script reports no copy. The recorded folder here is the real plugin
// folder in this repository: it lies outside the test temp folder, which the sandbox model treats as
// worker-writable, so the copy is accepted. Build the record only inside a test's own HOME; never touch
// the developer's real ~/.claude.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));

/** The maestro plugin's folder in this repository (the protected copy every test records). */
export const PLUGIN_ROOT = path.resolve(here, "../../../../plugins/maestro");

/** The plugin's version, read from its manifest, so a test's expectation follows a version bump. */
export function pluginVersion(): string {
  const manifest = JSON.parse(fs.readFileSync(path.join(PLUGIN_ROOT, ".claude-plugin", "plugin.json"), "utf8"));
  return manifest.version as string;
}

/**
 * Write `<home>/.claude/plugins/installed_plugins.json` naming `installPath` for maestro. `projectPath`
 * scopes the record to one project (omit for a user-wide record). Returns the file written.
 */
export function recordInstalledPlugin(
  home: string,
  opts: { installPath?: string; projectPath?: string; configDir?: string; version?: string } = {}
): string {
  const dir = opts.configDir ?? path.join(home, ".claude");
  const file = path.join(dir, "plugins", "installed_plugins.json");
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const entry: Record<string, unknown> = {
    scope: opts.projectPath ? "project" : "user",
    installPath: opts.installPath ?? PLUGIN_ROOT,
    // `319`: a recorded version below PINNED_COMMANDS_MIN_VERSION makes the copy count as none.
    version: opts.version ?? pluginVersion(),
  };
  if (opts.projectPath) entry.projectPath = opts.projectPath;
  // The key is "<name>@<marketplace>"; the marketplace part is not read for the match.
  fs.writeFileSync(file, JSON.stringify({ version: 2, plugins: { ["maestro@lichens-test"]: [entry] } }));
  return file;
}
