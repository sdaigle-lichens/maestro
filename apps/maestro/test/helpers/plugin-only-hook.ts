// `321`: a plugin hook stands down while the session's own project still registers its project-local twin.
// A test that runs the PLUGIN copy of a hook against an installed fixture (which registers every twin) first
// removes that one registration, so the fixture is a session where the plugin copy owns the hook.

import fs from "node:fs";
import path from "node:path";

import { removeHooksWhere, scriptNameIn, type Settings } from "../../src/core/hook-arbitration.js";

/** Remove every registration of `.claude/scripts/<twin>` from `root`'s project settings files. */
export function unregisterProjectHook(root: string, twin: string): void {
  const names = new Set([twin]);
  for (const file of ["settings.json", "settings.local.json"]) {
    const p = path.join(root, ".claude", file);
    if (!fs.existsSync(p)) continue;
    const settings = JSON.parse(fs.readFileSync(p, "utf8")) as Settings;
    if (removeHooksWhere(settings, (command) => scriptNameIn(command, names)).length > 0)
      fs.writeFileSync(p, `${JSON.stringify(settings, null, 2)}\n`);
  }
}
