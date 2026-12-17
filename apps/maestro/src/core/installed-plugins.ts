// `331`: the ONE parser of Claude Code's installed-plugins record (`<config folder>/plugins/installed_plugins.json`)
// for the maestro plugin's entries. Three readers share it and keep their own ROOT and their own filtering:
//
//   - approval-guard.ts (`installedMaestro`, security): the guard's home, `~/.claude` (HOME), never
//     CLAUDE_CONFIG_DIR. See the comment there for why that root is deliberate.
//   - protected-plugin.ts (`recordedInstall`, security): Claude Code's config folder (`userConfigDirs`), where
//     the install really is; it trusts the copy only after checking no session-writable folder holds it.
//   - manager-channels.ts (`installedMaestroMarketplace`, not security): `~/.claude`, the marketplace name only.
//
// Fails closed: an unreadable, unparsable or oddly shaped record gives no entries, and an entry whose fields have
// the wrong type keeps them as null. A key counts only in Claude Code's own `maestro@<marketplace>` form, with a
// non-empty marketplace that holds no further `@`; nothing is trusted by name beyond that.
//
// `fs`/`path` only, so every bundle can carry it.

import fs from "node:fs";
import path from "node:path";

/** One maestro entry of the installed-plugins record. Every field is null when the record does not give it as a string. */
export interface MaestroInstallEntry {
  /** The `<marketplace>` of the record's `maestro@<marketplace>` key. */
  marketplace: string;
  /** The install folder, only when it is an absolute path. */
  installPath: string | null;
  version: string | null;
  /** `user`, `project` or `local` as the record writes it. */
  scope: string | null;
  /** The project a `project` or `local` install is for. */
  projectPath: string | null;
}

/** The installed-plugins record under Claude Code config folder `configDir` (`~/.claude` or CLAUDE_CONFIG_DIR). */
export function installedPluginsFile(configDir: string): string {
  return path.join(configDir, "plugins", "installed_plugins.json");
}

const MAESTRO_KEY = /^maestro@([^@]+)$/;

/** The maestro entries of the installed-plugins record under `configDir`, in record order; [] when it cannot be read. */
export function maestroInstallEntries(configDir: string): MaestroInstallEntry[] {
  let raw: unknown;
  try {
    raw = JSON.parse(fs.readFileSync(installedPluginsFile(configDir), "utf8"));
  } catch {
    return [];
  }
  const plugins = (raw as { plugins?: unknown } | null)?.plugins;
  if (!plugins || typeof plugins !== "object" || Array.isArray(plugins)) return [];
  const str = (v: unknown): string | null => (typeof v === "string" ? v : null);
  const out: MaestroInstallEntry[] = [];
  for (const [key, list] of Object.entries(plugins as Record<string, unknown>)) {
    const marketplace = MAESTRO_KEY.exec(key)?.[1];
    if (!marketplace || !Array.isArray(list)) continue;
    for (const e of list as Record<string, unknown>[]) {
      if (!e || typeof e !== "object") continue;
      const installPath = str(e.installPath);
      out.push({
        marketplace,
        installPath: installPath !== null && path.isAbsolute(installPath) ? installPath : null,
        version: str(e.version),
        scope: str(e.scope),
        projectPath: str(e.projectPath),
      });
    }
  }
  return out;
}
