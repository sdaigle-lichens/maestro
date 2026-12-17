// `139`/`197`: install merges the allow rule `Edit(/.claude/channels/**)` into the project's
// .claude/settings.json `permissions.allow` (and the machine-specific absolute one into settings.local.json) (so the auto-mode classifier stops judging subagents'
// channel writes), idempotently, and uninstall removes exactly that rule. Both implementations: the
// TS core (installRuntime / uninstallRuntime) and the plugin scripts (maestro-install.js /
// maestro-uninstall.js), run for real in temp projects.

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import {
  installRuntime,
  findUpPluginRoot,
  addChannelAllowRules,
  removeChannelAllowRule,
  channelAllowRules,
  CHANNEL_WRITE_ALLOW_RULE,
  APPROVAL_DENY_RULES,
  workerSandboxEntries,
  launchesAllowReadEntries,
} from "../../src/core/install.js";
import { uninstallRuntime } from "../../src/core/uninstall.js";
import { channelPathFor } from "../../src/core/handoff-channels.js";
import { pinnedEnv } from "../helpers/env.js";
import { runScriptOrThrow } from "../helpers/run-script.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = findUpPluginRoot(here)!;
const SCRIPTS = path.join(PLUGIN_ROOT, "scripts");
const RULE = "Edit(/.claude/channels/**)";
const LEGACY = "Write(/.claude/channels/**)";
// `197`: the anchored rule goes in the committed settings.json, the absolute main-checkout one in the
// gitignored settings.local.json.
const ABS = (root: string) => channelAllowRules(root)[1];
const RULES = (root: string) => channelAllowRules(root);
// `248`: the workers cache sandbox entry the install also lists in permissionsAdded (after the channel rule).
const WC = (root: string) => workerSandboxEntries(root);
// `327`: then the launch-record folder, in allowRead only.
const LR = launchesAllowReadEntries();

vi.setConfig({ testTimeout: 30_000 });

let tmp: string;
let n = 0;
beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "maestro-139-allow-"));
});
afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

function project(initialSettings?: unknown | string): string {
  const root = path.join(tmp, `p${n++}`);
  fs.mkdirSync(path.join(root, ".claude"), { recursive: true });
  execFileSync("git", ["init", "-q"], { cwd: root });
  if (initialSettings !== undefined)
    fs.writeFileSync(
      path.join(root, ".claude", "settings.json"),
      typeof initialSettings === "string" ? initialSettings : JSON.stringify(initialSettings, null, 2)
    );
  return root;
}
const settingsPath = (root: string) => path.join(root, ".claude", "settings.json");
const settingsText = (root: string) => fs.readFileSync(settingsPath(root), "utf8");
const settingsOf = (root: string) => JSON.parse(settingsText(root));
const localPath = (root: string) => path.join(root, ".claude", "settings.local.json");
const localOf = (root: string) => JSON.parse(fs.readFileSync(localPath(root), "utf8"));
const writeLocal = (root: string, v: unknown) => fs.writeFileSync(localPath(root), JSON.stringify(v, null, 2));

const DBS = () => [
  path.join(tmp, "report-defaults.sqlite"),
  path.join(tmp, "project-tags.sqlite"),
  path.join(tmp, "handoff-defaults.sqlite"),
];
const appInstall = (root: string) => installRuntime(root, PLUGIN_ROOT, ...(DBS() as [string, string, string]));
const scriptInstall = (root: string) =>
  JSON.parse(
    runScriptOrThrow([path.join(SCRIPTS, "maestro-install.js"), root], {
      encoding: "utf8",
      env: pinnedEnv(tmp),
    })
  );
const scriptUninstall = (root: string, ...args: string[]) =>
  JSON.parse(
    runScriptOrThrow([path.join(SCRIPTS, "maestro-uninstall.js"), root, ...args], {
      encoding: "utf8",
      env: pinnedEnv(tmp),
    })
  );

describe("the rule constant", () => {
  it("is the anchored Edit rule: a Write(path) rule never matches in Claude Code, Edit(path) covers Write (`197`)", () => {
    expect(CHANNEL_WRITE_ALLOW_RULE).toBe(RULE);
    expect(CHANNEL_WRITE_ALLOW_RULE.startsWith("Edit(")).toBe(true);
  });

  it("the absolute rule names the main checkout's channels directory with a double slash", () => {
    const root = project();
    const [anchored, absolute] = RULES(root);
    expect(anchored).toBe(RULE);
    expect(absolute).toBe(`Edit(/${fs.realpathSync(root)}/.claude/channels/**)`);
    expect(absolute.startsWith("Edit(//")).toBe(true);
  });
});

describe("this repo's own committed .claude/settings.json (`197`)", () => {
  it("carries no machine-specific absolute channel rule", () => {
    const repoSettings = path.join(here, "..", "..", "..", "..", ".claude", "settings.json");
    const allow: string[] = JSON.parse(fs.readFileSync(repoSettings, "utf8")).permissions?.allow ?? [];
    expect(allow.filter((r) => r.startsWith("Edit(//") && r.includes("/.claude/channels/"))).toEqual([]);
  });
});

describe("addChannelAllowRules / removeChannelAllowRule (pure)", () => {
  it("adds to empty settings, creating permissions.allow", () => {
    const root = project();
    const s: any = {};
    expect(addChannelAllowRules(s, RULES(root))).toEqual({ added: RULES(root), changed: true });
    expect(s).toEqual({ permissions: { allow: RULES(root) } });
  });

  it("is a no-op when present, and appends after existing rules otherwise", () => {
    const s: any = { permissions: { allow: ["Bash(ls)"] } };
    expect(addChannelAllowRules(s, [RULE])).toEqual({ added: [RULE], changed: true });
    expect(s.permissions.allow).toEqual(["Bash(ls)", RULE]);
    expect(addChannelAllowRules(s, [RULE])).toEqual({ added: [], changed: false });
    expect(s.permissions.allow).toEqual(["Bash(ls)", RULE]);
  });

  it("replaces the legacy Write rule, keeping the user's other rules in place", () => {
    const s: any = { permissions: { allow: ["A", LEGACY, "B"] } };
    expect(addChannelAllowRules(s, [RULE])).toEqual({ added: [RULE], changed: true });
    expect(s.permissions.allow).toEqual(["A", "B", RULE]);
  });

  it("dropping the legacy rule alone counts as a change", () => {
    const s: any = { permissions: { allow: [RULE, LEGACY] } };
    expect(addChannelAllowRules(s, [RULE])).toEqual({ added: [], changed: true });
    expect(s.permissions.allow).toEqual([RULE]);
  });

  it("names the MAIN checkout even when run from a linked worktree", () => {
    const main = project();
    execFileSync("git", ["-c", "user.email=a@b.c", "-c", "user.name=t", "commit", "-q", "--allow-empty", "-m", "x"], {
      cwd: main,
    });
    const wt = path.join(tmp, "wt");
    execFileSync("git", ["worktree", "add", "-q", "-b", "wt-branch", wt], { cwd: main });
    const s: any = {};
    addChannelAllowRules(s, RULES(wt));
    expect(s.permissions.allow).toEqual(RULES(main));
  });

  it("the worktree case: the path a worktree agent is shown falls under the rules the installers write (`197`)", () => {
    const main = project();
    const shown = channelPathFor(".claude/channels/task-197/test/backend.1.md", { main_root: fs.realpathSync(main) });
    expect(path.isAbsolute(shown)).toBe(true);
    // `//X/**` is the absolute rule: the shown path must sit under X (gitignore `**` = anything below).
    const absolute = ABS(main)
      .replace(/^Edit\(\/\//, "/")
      .replace(/\/\*\*\)$/, "/");
    expect(shown.startsWith(absolute)).toBe(true);
    // A session started in the worktree anchors `/...` at the worktree, so only the absolute rule (kept in
    // the gitignored settings.local.json) can cover it.
    expect(shown.startsWith(path.join(tmp, "wt") + "/")).toBe(false);
  });

  it.each([
    ["permissions null", { permissions: null }],
    ["permissions a string", { permissions: "nope" }],
    ["permissions an array", { permissions: [] }],
    ["allow a string", { permissions: { allow: "Bash(ls)" } }],
    ["allow an object", { permissions: { allow: {} } }],
    ["allow null", { permissions: { allow: null } }],
  ])("leaves malformed settings alone: %s", (_n, input) => {
    const s: any = structuredClone(input);
    expect(addChannelAllowRules(s, RULES(project()))).toEqual({ added: [], changed: false });
    expect(s).toEqual(input);
  });

  it("remove: only the exact rules; drops allow then permissions only when emptied", () => {
    const root = project();
    const only: any = { permissions: { allow: RULES(root) } };
    expect(removeChannelAllowRule(only, root)).toBe(true);
    expect(only).toEqual({});

    const withKey: any = { permissions: { allow: [RULE], deny: ["Bash(rm)"] } };
    expect(removeChannelAllowRule(withKey, root)).toBe(true);
    expect(withKey).toEqual({ permissions: { deny: ["Bash(rm)"] } });

    const legacy: any = { permissions: { allow: [LEGACY] } };
    expect(removeChannelAllowRule(legacy, root)).toBe(true);
    expect(legacy).toEqual({});

    const mixed: any = { permissions: { allow: ["A", RULE, "Write(/.claude/channels/x)"] } };
    expect(removeChannelAllowRule(mixed, root)).toBe(true);
    expect(mixed.permissions.allow).toEqual(["A", "Write(/.claude/channels/x)"]);

    const none: any = { permissions: { allow: ["A"] } };
    expect(removeChannelAllowRule(none, root)).toBe(false);
    expect(removeChannelAllowRule({} as any, root)).toBe(false);
    expect(removeChannelAllowRule({ permissions: null } as any, root)).toBe(false);
  });
});

describe.each([
  ["TS core (installRuntime)", async (root: string) => (await appInstall(root)).permissionsAdded as string[]],
  ["plugin script (maestro-install.js)", async (root: string) => scriptInstall(root).permissionsAdded as string[]],
])("install merges the allow rules: %s", (_name, install) => {
  it("fresh project: the portable rule in settings.json, the absolute one in settings.local.json", async () => {
    const root = project();
    expect(await install(root)).toEqual([RULE, ...APPROVAL_DENY_RULES, ABS(root), ...WC(root), ...LR]);
    expect(settingsOf(root).permissions).toEqual({ allow: [RULE], deny: APPROVAL_DENY_RULES });
    expect(localOf(root)).toEqual({
      permissions: { allow: [ABS(root)] },
      sandbox: { filesystem: { allowWrite: WC(root), allowRead: [...WC(root), ...LR] } },
    });
  });

  it("an absolute rule an earlier build left in the committed settings.json is migrated out and lands in settings.local.json", async () => {
    const root = project();
    fs.writeFileSync(settingsPath(root), JSON.stringify({ permissions: { allow: ["Bash(ls)", RULE, ABS(root)] } }));
    expect(await install(root)).toEqual([...APPROVAL_DENY_RULES, ABS(root), ...WC(root), ...LR]);
    expect(settingsOf(root).permissions.allow).toEqual(["Bash(ls)", RULE]);
    expect(localOf(root).permissions.allow).toEqual([ABS(root)]);
  });

  it("the machine-specific absolute rule never reaches the committed settings.json", async () => {
    const root = project();
    await install(root);
    expect(settingsText(root)).not.toContain(fs.realpathSync(root));
  });

  it("adds settings.local.json to the repo-root .gitignore", async () => {
    const root = project();
    await install(root);
    expect(fs.readFileSync(path.join(root, ".gitignore"), "utf8")).toContain("**/.claude/settings.local.json");
  });

  it("an existing install with the legacy Write rule gets the corrected rules, and the legacy one is gone from both files", async () => {
    const root = project({ permissions: { allow: ["Bash(ls)", LEGACY] } });
    writeLocal(root, { permissions: { allow: [LEGACY, "Bash(pwd)"] } });
    expect(await install(root)).toEqual([RULE, ...APPROVAL_DENY_RULES, ABS(root), ...WC(root), ...LR]);
    expect(settingsOf(root).permissions.allow).toEqual(["Bash(ls)", RULE]);
    expect(localOf(root).permissions.allow).toEqual(["Bash(pwd)", ABS(root)]);
  });

  it("the legacy rule in settings.local.json alone is migrated too", async () => {
    const root = project();
    writeLocal(root, { permissions: { allow: [LEGACY] } });
    await install(root);
    expect(localOf(root).permissions.allow).toEqual([ABS(root)]);
  });

  it("second run leaves both files byte-identical and reports nothing added", async () => {
    const root = project();
    await install(root);
    const first = settingsText(root);
    const firstLocal = fs.readFileSync(localPath(root), "utf8");
    expect(await install(root)).toEqual([]);
    expect(settingsText(root)).toBe(first);
    expect(fs.readFileSync(localPath(root), "utf8")).toBe(firstLocal);
    expect(settingsOf(root).permissions.allow).toEqual([RULE]);
    expect(localOf(root).permissions.allow).toEqual([ABS(root)]);
  });

  it("preserves other allow entries, other permissions keys and top-level keys", async () => {
    const root = project({
      model: "opus",
      env: { A: "1" },
      permissions: { allow: ["Bash(git status)"], deny: ["Bash(rm -rf *)"], defaultMode: "acceptEdits" },
    });
    writeLocal(root, { permissions: { allow: ["Bash(pwd)"] }, model: "haiku" });
    expect(await install(root)).toEqual([RULE, ...APPROVAL_DENY_RULES, ABS(root), ...WC(root), ...LR]);
    const s = settingsOf(root);
    expect(s.model).toBe("opus");
    expect(s.env).toEqual({ A: "1" });
    expect(s.permissions).toEqual({
      allow: ["Bash(git status)", RULE],
      deny: ["Bash(rm -rf *)", ...APPROVAL_DENY_RULES],
      defaultMode: "acceptEdits",
    });
    expect(localOf(root)).toEqual({
      permissions: { allow: ["Bash(pwd)", ABS(root)] },
      model: "haiku",
      sandbox: { filesystem: { allowWrite: WC(root), allowRead: [...WC(root), ...LR] } },
    });
  });

  it("an existing rule written by the user is not duplicated", async () => {
    const root = project();
    fs.writeFileSync(settingsPath(root), JSON.stringify({ permissions: { allow: [RULE, "Bash(ls)"] } }));
    writeLocal(root, { permissions: { allow: [ABS(root)] } });
    expect(await install(root)).toEqual([...APPROVAL_DENY_RULES, ...WC(root), ...LR]);
    expect(settingsOf(root).permissions.allow).toEqual([RULE, "Bash(ls)"]);
    expect(localOf(root).permissions.allow).toEqual([ABS(root)]);
  });

  it.each([
    ["permissions null", { permissions: null }],
    ["permissions an array", { permissions: ["x"] }],
    ["allow a string", { permissions: { allow: "Bash(ls)" } }],
    ["allow an object", { permissions: { allow: { a: 1 } } }],
  ])("malformed %s is left untouched (install still succeeds)", async (_n, bad) => {
    const root = project(bad);
    // `194`: the deny rules go into their own list, so only a permissions block that is not an object
    // keeps them out; a malformed `allow` is still left as it was. The local file is still written.
    const permissions = (bad as any).permissions;
    const takesDeny = permissions !== null && !Array.isArray(permissions);
    expect(await install(root)).toEqual([...(takesDeny ? APPROVAL_DENY_RULES : []), ABS(root), ...WC(root), ...LR]);
    const s = settingsOf(root);
    expect(s.permissions).toEqual(takesDeny ? { ...permissions, deny: APPROVAL_DENY_RULES } : permissions);
    expect(s.hooks).toBeDefined(); // hooks still registered
  });
});

describe("uninstall removes exactly that rule", () => {
  describe.each([
    ["TS core", (root: string, purge = false) => uninstallRuntime(root, { purge, pluginRoot: PLUGIN_ROOT })],
    ["plugin script", async (root: string, purge = false) => scriptUninstall(root, ...(purge ? ["--purge"] : []))],
  ])("%s", (_name, uninstall) => {
    it("keeps the user's other allow entries and keys", async () => {
      const root = project({ model: "opus", permissions: { allow: ["Bash(git status)"], deny: ["X"] } });
      await appInstall(root);
      expect(settingsOf(root).permissions.allow).toEqual(["Bash(git status)", RULE]);
      expect(localOf(root).permissions.allow).toEqual([ABS(root)]);
      await uninstall(root);
      const s = settingsOf(root);
      expect(s.model).toBe("opus");
      expect(s.permissions).toEqual({ allow: ["Bash(git status)"], deny: ["X"] });
      if (fs.existsSync(localPath(root))) expect(JSON.stringify(localOf(root))).not.toContain(ABS(root));
    });

    it("removes the absolute rule from settings.local.json and keeps the user's other entries there", async () => {
      const root = project();
      await appInstall(root);
      writeLocal(root, { permissions: { allow: [ABS(root), "Bash(pwd)"] }, model: "haiku" });
      await uninstall(root);
      expect(localOf(root)).toEqual({ permissions: { allow: ["Bash(pwd)"] }, model: "haiku" });
    });

    it("purge deletes a settings.local.json that only held our rule", async () => {
      const root = project();
      await appInstall(root);
      await uninstall(root, true);
      expect(fs.existsSync(localPath(root))).toBe(false);
    });

    it("drops allow and permissions when we emptied them (purge also removes a settings.json only ours)", async () => {
      const root = project();
      await appInstall(root);
      await uninstall(root, true);
      if (fs.existsSync(settingsPath(root))) {
        const s = settingsOf(root);
        expect(s.permissions).toBeUndefined();
      }
    });

    it("removes the rule even with no hooks left to remove (rule only)", async () => {
      const root = project({ permissions: { allow: [RULE, "A"] } });
      await uninstall(root);
      expect(settingsOf(root).permissions).toEqual({ allow: ["A"] });
    });

    it("also removes the legacy Write rule an older install left", async () => {
      const root = project({ permissions: { allow: [LEGACY, "A"] } });
      await uninstall(root);
      expect(settingsOf(root).permissions).toEqual({ allow: ["A"] });
    });

    it("leaves a similar-but-different rule alone", async () => {
      const root = project({
        permissions: { allow: ["Write(/.claude/channels/backend/**)", "Write(.claude/channels/**)"] },
      });
      await uninstall(root);
      expect(settingsOf(root).permissions.allow).toEqual([
        "Write(/.claude/channels/backend/**)",
        "Write(.claude/channels/**)",
      ]);
    });

    it("a permissions block that already had an empty allow key is not ours to tidy: untouched when rule absent", async () => {
      const root = project({ permissions: { allow: [] } });
      const before = settingsText(root);
      await uninstall(root);
      expect(settingsText(root)).toBe(before);
    });
  });

  it("round trip: user settings after install then uninstall equal what they started with", async () => {
    const start = { model: "opus", permissions: { allow: ["Bash(git status)"] } };
    const root = project(start);
    await appInstall(root);
    await uninstallRuntime(root, { pluginRoot: PLUGIN_ROOT });
    expect(settingsOf(root)).toEqual(start);
    if (fs.existsSync(localPath(root))) expect(JSON.stringify(localOf(root))).not.toContain(ABS(root));
  });
});

// `197`: the worktree case end to end, in a REAL linked worktree (not a hand-built main_root), through
// each installer. The worktree's own settings.local.json must name the MAIN checkout, and the path a
// worktree agent is shown under that checkout must fall under the rule written there.
describe.each([
  ["TS core (installRuntime)", async (root: string) => void (await appInstall(root))],
  ["plugin script (maestro-install.js)", async (root: string) => void scriptInstall(root)],
])("a linked worktree install covers the main checkout's channels: %s", (_name, install) => {
  it("the worktree's local settings name the main checkout; the shown path falls under that rule", async () => {
    const main = project();
    execFileSync("git", ["-c", "user.email=a@b.c", "-c", "user.name=t", "commit", "-q", "--allow-empty", "-m", "x"], {
      cwd: main,
    });
    const wt = path.join(tmp, "wt-197");
    execFileSync("git", ["worktree", "add", "-q", "-b", "wt-197", wt], { cwd: main });
    await install(wt);

    const realMain = fs.realpathSync(main);
    expect(localOf(wt).permissions.allow).toEqual([`Edit(//${realMain.replace(/^\//, "")}/.claude/channels/**)`]);
    expect(settingsOf(wt).permissions.allow).toEqual([RULE]);

    const shown = channelPathFor(".claude/channels/task-197/test/backend.1.md", { main_root: realMain });
    const covered = localOf(wt).permissions.allow[0] as string;
    // `//X/**` covers X and anything below it; strip the rule to its directory prefix to test that.
    const prefix = covered.replace(/^Edit\(\/\//, "/").replace(/\/\*\*\)$/, "/");
    expect(shown.startsWith(prefix)).toBe(true);
    expect(shown.startsWith(path.join(realMain, ".claude", "channels") + path.sep)).toBe(true);
  });
});

describe("the absolute rule outside a git checkout (`197`)", () => {
  it("falls back to the project's own real root when there is no git common dir", () => {
    const dir = path.join(tmp, "plain-197");
    fs.mkdirSync(dir, { recursive: true });
    expect(channelAllowRules(dir)[1]).toBe(`Edit(//${fs.realpathSync(dir).replace(/^\//, "")}/.claude/channels/**)`);
  });
});

describe("the TS core and the plugin script agree on the same starting files (`197`)", () => {
  it("permissions and the gitignore entry come out identical in both files", async () => {
    const shared = { model: "opus", permissions: { allow: ["Bash(ls)", LEGACY] } };
    const local = { permissions: { allow: [LEGACY, "Bash(pwd)"] } };
    const a = project(shared);
    writeLocal(a, local);
    const b = project(shared);
    writeLocal(b, local);
    await appInstall(a);
    scriptInstall(b);
    // Each project has its own root, so the absolute rule differs only by that root: normalise it.
    const norm = (text: string, root: string) => text.split(fs.realpathSync(root)).join("<ROOT>");
    expect(JSON.parse(norm(settingsText(b), b)).permissions).toEqual(JSON.parse(norm(settingsText(a), a)).permissions);
    expect(JSON.parse(norm(fs.readFileSync(localPath(b), "utf8"), b)).permissions).toEqual(
      JSON.parse(norm(fs.readFileSync(localPath(a), "utf8"), a)).permissions
    );
    expect(fs.readFileSync(path.join(a, ".gitignore"), "utf8")).toContain("**/.claude/settings.local.json");
    expect(fs.readFileSync(path.join(b, ".gitignore"), "utf8")).toContain("**/.claude/settings.local.json");
  });
});
