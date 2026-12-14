// `312`: the CLAUDE_CONFIG_DIR cases the user-settings tests run through the real scripts. `home` is the
// temp HOME the test pins, `base` the temp folder holding it. Nothing here touches the real home.

import path from "node:path";
import { pinnedEnv } from "./env.js";

export interface ConfigCase {
  /** A short name for the test title. */
  name: string;
  /** A slug for a fixture folder name. */
  slug: string;
  /** The CLAUDE_CONFIG_DIR value to set, or undefined to leave it unset. */
  value: (home: string, base: string) => string | undefined;
  /** The folders the user settings are read from, in order (`~/.claude` first when it differs). */
  dirs: (home: string, base: string) => string[];
}

export const CONFIG_CASES: ConfigCase[] = [
  {
    name: "unset",
    slug: "unset",
    value: () => undefined,
    dirs: (home) => [path.join(home, ".claude")],
  },
  {
    name: "set to a different folder",
    slug: "other",
    value: (_home, base) => path.join(base, "alt-config-312"),
    dirs: (home, base) => [path.join(home, ".claude"), path.join(base, "alt-config-312")],
  },
  {
    name: "set to ~/.claude itself",
    slug: "self",
    value: (home) => path.join(home, ".claude"),
    dirs: (home) => [path.join(home, ".claude")],
  },
  {
    name: "set to ~/.claude with a leading tilde",
    slug: "tilde-self",
    value: () => "~/.claude",
    dirs: (home) => [path.join(home, ".claude")],
  },
  {
    name: "set to another folder with a leading tilde",
    slug: "tilde-other",
    value: () => "~/alt-config-312",
    dirs: (home) => [path.join(home, ".claude"), path.join(home, "alt-config-312")],
  },
];

/** settings.json then settings.local.json under one folder. */
export const pairOf = (dir: string): string[] => [
  path.join(dir, "settings.json"),
  path.join(dir, "settings.local.json"),
];

/** The files a case must list, in order. */
export const expectedFiles = (c: ConfigCase, home: string, base: string): string[] =>
  c.dirs(home, base).flatMap(pairOf);

/** pinnedEnv, plus CLAUDE_CONFIG_DIR removed unless the test sets it: an ambient value would move the reads. */
export function pinnedWithConfig(home: string, extra: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv {
  const env = pinnedEnv(home, extra);
  if (!("CLAUDE_CONFIG_DIR" in extra)) delete env.CLAUDE_CONFIG_DIR;
  return env;
}
