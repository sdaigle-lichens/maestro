// `312`: the ONE list of the user's Claude Code settings files. Two plugin scripts need it and must
// agree, so neither keeps its own copy:
//
//   - `maestro-sandbox-allow.cjs --user-settings` writes these paths into sandbox.filesystem.allowRead;
//   - `maestro-task-status.cjs user-settings` reports these files, in this order (its `files` array;
//     host-workers `310` builds on that order).
//
// Both reach it through the generated plugins/maestro/scripts/lib/maestro-skill-availability.cjs, so
// it stays synchronous, `fs`-free and free of workspace imports.

import os from "node:os";
import path from "node:path";

/** Claude Code's config folder and the folders the user settings are read from. */
export interface UserConfigDirs {
  /** HOME (falls back to `os.homedir()`). */
  home: string;
  /** CLAUDE_CONFIG_DIR when set (leading `~` expanded, resolved), else `~/.claude`. */
  configDir: string;
  /** `~/.claude`, then `configDir` when it is a different folder. */
  userDirs: string[];
}

/**
 * Claude Code's config folder (CLAUDE_CONFIG_DIR when set, else ~/.claude) and the folders the user
 * settings are read from: ~/.claude first (a worker launched without the variable reads it), then
 * the config folder when it differs.
 */
export function userConfigDirs(env: NodeJS.ProcessEnv = process.env): UserConfigDirs {
  const home = env.HOME || os.homedir();
  const raw = env.CLAUDE_CONFIG_DIR;
  const configDir = raw ? path.resolve(raw.replace(/^~(?=$|\/)/, home)) : path.join(home, ".claude");
  return { home, configDir, userDirs: [...new Set([path.join(home, ".claude"), configDir])] };
}

/** The user settings files, folder by folder in `userDirs` order, settings.json before settings.local.json. */
export function userSettingsFiles(env: NodeJS.ProcessEnv = process.env): string[] {
  return userConfigDirs(env).userDirs.flatMap((d) =>
    ["settings.json", "settings.local.json"].map((f) => path.join(d, f))
  );
}
