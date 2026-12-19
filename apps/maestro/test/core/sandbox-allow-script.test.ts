// The plugin's real maestro-sandbox-allow.cjs, spawned against temp projects. Contract: a dry run
// writes nothing; --apply adds the narrow entries and keeps every other key; it recognises only its
// own entries, so a stale installer path is replaced and a hand-written entry is never touched;
// --remove takes back exactly what it added.

import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { pinnedEnv } from "../helpers/env.js";
import { runScript } from "../helpers/run-script.js";
import { PLUGIN_ROOT, recordInstalledPlugin } from "../helpers/protected-copy.js";

const SCRIPT = path.join(PLUGIN_ROOT, "scripts", "maestro-sandbox-allow.cjs");
const PROTECTED = path.join(PLUGIN_ROOT, "scripts");
const TASK_STATUS = `node ${path.join(PROTECTED, "maestro-task-status.cjs")}`;

let tmp: string;
let home: string;
let n = 0;

// `289`: every entry is absolute, pinned to the project's real path, and names the protected copy.
// The expected text is written out per id, so a change to the entry shape fails here.
function ours(root: string): string[] {
  const m = fs.realpathSync(root);
  return [
    `node ${path.join(PROTECTED, "maestro-render-orchestrator.cjs")} ${m}`,
    `${TASK_STATUS} --project ${m} worktree *`,
    `${TASK_STATUS} --project ${m} worker-worktree *`,
    `${TASK_STATUS} --project ${m} freeform-check *`,
    `${TASK_STATUS} --project ${m} docker-merge *`,
    `node ${path.join(PROTECTED, "maestro-agent-forks.cjs")} --project ${m} update *`,
    // `344`: the report reconcile opens the global report store, which the sandbox hides.
    `node ${path.join(PROTECTED, "maestro-report-reconcile.cjs")} --project ${m} *`,
    `node ${path.join(PROTECTED, "maestro-epic.cjs")} --project ${m} approve *`,
    `node ${path.join(PROTECTED, "maestro-epic.cjs")} --project ${m} approval-escalate *`,
    `node ${path.join(PROTECTED, "maestro-epic.cjs")} --project ${m} approval-check *`,
    // `330`: the sandbox-exempt finish-worker (git only).
    `node ${path.join(PROTECTED, "maestro-epic.cjs")} --project ${m} finish-worker *`,
    // `339`: the sandbox-exempt worker image build and prune (exact, no arguments).
    `node ${path.join(PROTECTED, "maestro-worker-runtime.cjs")} --project ${m} image`,
    `node ${path.join(PROTECTED, "maestro-worker-runtime.cjs")} --project ${m} prune`,
    installerEntry(root),
  ];
}

const installerEntry = (root: string) =>
  `node ${path.join(PROTECTED, "maestro-install.js")} ${fs.realpathSync(root)} *`;

beforeAll(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sandbox-allow-script-"));
  home = path.join(tmp, "home");
  fs.mkdirSync(path.join(home, ".claude"), { recursive: true });
  recordInstalledPlugin(home);
});
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

function project(settings?: object | string): { root: string; settingsPath: string } {
  const root = path.join(tmp, `p${n++}`);
  fs.mkdirSync(path.join(root, ".claude"), { recursive: true });
  const settingsPath = path.join(root, ".claude", "settings.local.json");
  if (settings !== undefined) {
    fs.writeFileSync(settingsPath, typeof settings === "string" ? settings : JSON.stringify(settings));
  }
  return { root, settingsPath };
}

function run(root: string, ...flags: string[]) {
  return runEnv({}, root, ...flags);
}

function runEnv(extra: NodeJS.ProcessEnv, root: string, ...flags: string[]) {
  const res = runScript([SCRIPT, root, ...flags], {
    encoding: "utf8",
    env: pinnedEnv(home, extra),
  });
  // A run that prints no JSON names its stderr, not a parse error.
  if (!res.stdout.trim()) throw new Error(`no output (status ${res.status}): ${res.stderr}`);
  return { code: res.status ?? -1, out: JSON.parse(res.stdout), stderr: res.stderr };
}

const readSettings = (p: string) => JSON.parse(fs.readFileSync(p, "utf8"));

describe("maestro-sandbox-allow.cjs", () => {
  it("a dry run lists what --apply would add and writes nothing", () => {
    const { root, settingsPath } = project();
    const { code, out } = run(root);
    expect(code).toBe(0);
    expect(out.dryRun).toBe(true);
    expect(out.upToDate).toBe(false);
    expect(out.added.map((a: { value: string }) => a.value)).toContain(installerEntry(root));
    expect(out.applyCommand).toBe(`node ${SCRIPT} ${root} --apply`);
    expect(fs.existsSync(settingsPath)).toBe(false);
  });

  it("--apply adds the narrow entries and the script guards, keeping every other key", () => {
    const { root, settingsPath } = project({
      model: "opus",
      sandbox: { enabled: true, excludedCommands: ["gh *"] },
      permissions: { allow: ["Bash(ls)"] },
    });
    expect(run(root, "--apply").code).toBe(0);

    const s = readSettings(settingsPath);
    expect(s.model).toBe("opus");
    expect(s.sandbox.enabled).toBe(true);
    expect(s.permissions.allow).toEqual(["Bash(ls)"]);
    expect(s.sandbox.excludedCommands).toEqual(["gh *", ...ours(root)]);
    // the host merge is never an exclusion (`289`)
    expect(JSON.stringify(s.sandbox.excludedCommands)).not.toMatch(/maestro-task-status\.cjs --project \S+ merge/);
    expect(s.sandbox.filesystem.denyWrite).toEqual([path.join(root, ".claude", "scripts")]);
    expect(s.permissions.deny).toEqual(["Edit(/.claude/scripts/**)"]);

    const again = run(root);
    expect(again.out.upToDate).toBe(true);
    expect(again.out.sandboxEnabled).toBe(true);
  });

  it("replaces an older plugin version's installer entry and reports, but keeps, a broad hand-written one", () => {
    const stale = "node /old/cache/maestro/0.1.0/scripts/maestro-install.js *";
    const broad = "node *maestro-install.js*";
    const { root, settingsPath } = project({ sandbox: { excludedCommands: [broad, stale] } });

    const preview = run(root);
    expect(preview.out.removed).toEqual([{ kind: "excludedCommands", value: stale }]);
    expect(preview.out.broadEntries).toEqual([broad]);

    run(root, "--apply");
    const entries = readSettings(settingsPath).sandbox.excludedCommands;
    expect(entries).toContain(broad);
    expect(entries).toContain(installerEntry(root));
    expect(entries).not.toContain(stale);
  });

  it("--remove takes out only its own entries and leaves no empty containers", () => {
    const { root, settingsPath } = project({ model: "opus", sandbox: { excludedCommands: ["gh *"] } });
    run(root, "--apply");

    const preview = run(root, "--remove", "--dry-run");
    // 14 entries (the host merge is not one; `330` adds finish-worker, `339` image and prune, `344` report-reconcile) + the denyWrite and the Edit deny
    expect(preview.out.removed).toHaveLength(16);
    expect(readSettings(settingsPath).permissions.deny).toEqual(["Edit(/.claude/scripts/**)"]);

    expect(run(root, "--remove").code).toBe(0);
    expect(readSettings(settingsPath)).toEqual({ model: "opus", sandbox: { excludedCommands: ["gh *"] } });
  });

  it("refuses a settings.local.json that does not parse, writing nothing", () => {
    const { root, settingsPath } = project("{ not json");
    const { code, out } = run(root, "--apply");
    expect(code).toBe(1);
    expect(out.ok).toBe(false);
    expect(fs.readFileSync(settingsPath, "utf8")).toBe("{ not json");
  });
});

// The --herdr opt-in. Each case gets its own HOME (the user-level settings.json is one of the files
// allowAllUnixSockets is read from) with a fake executable `herdr` in $HOME/.local/bin, put first on
// PATH because the developer's real herdr may sit on the ambient one.
describe("maestro-sandbox-allow.cjs --herdr", () => {
  type Change = { kind: string; value: string };
  let h = 0;

  function herdrHome(opts: { bin?: "home" | "outside" | "none"; userSettings?: object } = {}) {
    const hh = path.join(tmp, `herdr-home-${h}`);
    const outside = path.join(tmp, `herdr-outside-${h++}`);
    fs.mkdirSync(path.join(hh, ".claude"), { recursive: true });
    fs.mkdirSync(outside, { recursive: true });
    recordInstalledPlugin(hh); // the protected copy, in this HOME only
    if (opts.userSettings)
      fs.writeFileSync(path.join(hh, ".claude", "settings.json"), JSON.stringify(opts.userSettings));
    const where = opts.bin ?? "home";
    const binDir = where === "home" ? path.join(hh, ".local", "bin") : outside;
    if (where !== "none") {
      fs.mkdirSync(binDir, { recursive: true });
      fs.writeFileSync(path.join(binDir, "herdr"), "#!/bin/sh\nexit 0\n", { mode: 0o755 });
    }
    // "none": PATH holds only an empty dir; the script is spawned via process.execPath, so no node on PATH needed.
    const PATH = where === "none" ? outside : `${binDir}${path.delimiter}${process.env.PATH}`;
    return {
      home: hh,
      env: { HOME: hh, PATH, HERDR_ENV: "" }, // never inherit the developer's own herdr pane
      socket: path.join(hh, ".config", "herdr", "herdr.sock"),
      binary: path.join(binDir, "herdr"),
    };
  }

  const values = (cs: Change[], kind: string) => cs.filter((c) => c.kind === kind).map((c) => c.value);

  it("the default list has no herdr entry, dry run or --apply, even with herdr on PATH under HOME", () => {
    const hh = herdrHome();
    const { root, settingsPath } = project();

    const dry = runEnv(hh.env, root);
    expect(dry.code).toBe(0);
    expect(dry.out.herdr.optIn).toBe(false);
    expect(dry.out.herdr.binary).toBe(hh.binary); // found, yet not offered
    expect(JSON.stringify(dry.out.entries)).not.toMatch(/herdr/);
    expect(JSON.stringify(dry.out.added)).not.toMatch(/herdr/);
    expect(dry.out.applyCommand).not.toMatch(/--herdr/);
    expect(dry.out.removeCommand).not.toMatch(/--herdr/);

    expect(runEnv(hh.env, root, "--apply").code).toBe(0);
    const text = fs.readFileSync(settingsPath, "utf8");
    expect(text).not.toMatch(/herdr/);
    const s = JSON.parse(text);
    expect(s.sandbox.network).toBeUndefined();
    expect(s.sandbox.filesystem.allowWrite).toBeUndefined();
    expect(s.sandbox.filesystem.allowRead).toBeUndefined();
  });

  it("--herdr dry run lists the socket and binary entries, absolute, and writes nothing", () => {
    const hh = herdrHome();
    const { root, settingsPath } = project();
    const { code, out } = runEnv(hh.env, root, "--herdr");

    expect(code).toBe(0);
    expect(out.dryRun).toBe(true);
    expect(out.upToDate).toBe(false);
    expect(out.added).toEqual(
      expect.arrayContaining([
        { kind: "allowWrite", value: hh.socket },
        { kind: "allowRead", value: hh.binary },
        { kind: "allowUnixSockets", value: hh.socket },
        { kind: "excludedCommands", value: installerEntry(root) },
      ])
    );
    for (const c of out.added as Change[]) expect(c.value.startsWith("~")).toBe(false);
    expect(path.isAbsolute(hh.socket)).toBe(true);
    // the binary only, never its directory
    expect(values(out.added, "allowRead")).toEqual([hh.binary]);
    expect(out.herdr).toEqual({
      optIn: true,
      ask: false, // no sandbox.enabled in this project's settings
      declined: false,
      declineStale: false,
      declineRecorded: false,
      fingerprint: expect.stringMatching(/^[0-9a-f]{16}$/),
      declineCommand: `node ${SCRIPT} ${root} --dry-run --decline-herdr`,
      present: false,
      binary: hh.binary,
      socket: hh.socket,
      socketExists: false,
      herdrEnv: false,
      settingsEntries: [],
      inUse: false,
      allowAllUnixSockets: false,
      unparseableSettings: [],
    });
    expect(out.applyCommand).toBe(`node ${SCRIPT} ${root} --apply --herdr`);
    expect(out.removeCommand).toBe(`node ${SCRIPT} ${root} --remove --herdr`);
    const allowWrite = (out.entries as { kind: string; why: string }[]).find((e) => e.kind === "allowWrite");
    expect(allowWrite?.why).toMatch(/sandbox escape/);
    expect(fs.existsSync(settingsPath)).toBe(false);
  });

  it("reports herdr evidence even when the binary is hidden (binary null)", () => {
    const hh = herdrHome({ bin: "none" });
    const { root } = project();

    const none = runEnv(hh.env, root).out.herdr;
    expect(none).toMatchObject({ binary: null, socketExists: false, herdrEnv: false, inUse: false });

    const env = runEnv({ ...hh.env, HERDR_ENV: "1" }, root).out.herdr;
    expect(env).toMatchObject({ binary: null, herdrEnv: true, inUse: true });

    fs.mkdirSync(path.dirname(hh.socket), { recursive: true });
    fs.writeFileSync(hh.socket, "");
    expect(runEnv(hh.env, root).out.herdr).toMatchObject({ socketExists: true, inUse: true });
  });

  it("reports herdr entries already in the project's settings", () => {
    const hh = herdrHome({ bin: "none" });
    const { root } = project({ sandbox: { filesystem: { allowRead: ["~/.local/bin/herdr", "/other"] } } });
    const herdr = runEnv(hh.env, root).out.herdr;
    expect(herdr.settingsEntries).toEqual([
      { file: path.join(root, ".claude", "settings.local.json"), kind: "allowRead", value: "~/.local/bin/herdr" },
    ]);
    expect(herdr.inUse).toBe(true);
  });

  it("--apply --herdr writes the herdr entries beside the base list; re-runs are up to date", () => {
    const hh = herdrHome();
    const { root, settingsPath } = project({ sandbox: { enabled: true } });
    expect(runEnv(hh.env, root, "--apply", "--herdr").code).toBe(0);

    const s = readSettings(settingsPath);
    expect(s.sandbox.enabled).toBe(true);
    expect(s.sandbox.filesystem.allowWrite).toEqual([hh.socket]);
    expect(s.sandbox.filesystem.allowRead).toEqual([hh.binary]);
    expect(s.sandbox.network.allowUnixSockets).toEqual([hh.socket]);
    expect(s.sandbox.excludedCommands).toContain(installerEntry(root));
    expect(s.sandbox.filesystem.denyWrite).toEqual([path.join(root, ".claude", "scripts")]);
    expect(s.permissions.deny).toEqual(["Edit(/.claude/scripts/**)"]);

    expect(runEnv(hh.env, root, "--herdr").out.upToDate).toBe(true);

    // A plain --apply neither re-adds nor strips the herdr entries.
    const before = fs.readFileSync(settingsPath, "utf8");
    const plainDry = runEnv(hh.env, root);
    expect(plainDry.out.upToDate).toBe(true);
    expect(plainDry.out.removed).toEqual([]);
    expect(runEnv(hh.env, root, "--apply").code).toBe(0);
    expect(fs.readFileSync(settingsPath, "utf8")).toBe(before);
  });

  it.each([
    ["settings.local.json", "local"],
    ["project .claude/settings.json", "project"],
    ["HOME/.claude/settings.json", "user"],
  ] as const)("allowAllUnixSockets: true in %s skips the allowUnixSockets entry", (_label, where) => {
    const flag = { sandbox: { network: { allowAllUnixSockets: true } } };
    const hh = herdrHome(where === "user" ? { userSettings: flag } : {});
    const { root, settingsPath } = project(where === "local" ? flag : undefined);
    if (where === "project") fs.writeFileSync(path.join(root, ".claude", "settings.json"), JSON.stringify(flag));

    const dry = runEnv(hh.env, root, "--herdr");
    expect(dry.out.herdr.allowAllUnixSockets).toBe(true);
    expect(values(dry.out.added, "allowUnixSockets")).toEqual([]);
    expect(dry.out.entries.some((e: Change) => e.kind === "allowUnixSockets")).toBe(false);

    expect(runEnv(hh.env, root, "--apply", "--herdr").code).toBe(0);
    const s = readSettings(settingsPath);
    expect(s.sandbox.filesystem.allowWrite).toEqual([hh.socket]);
    expect(s.sandbox.filesystem.allowRead).toEqual([hh.binary]);
    expect(s.sandbox.network?.allowUnixSockets).toBeUndefined();
    if (where === "local") expect(s.sandbox.network.allowAllUnixSockets).toBe(true);
    else expect(s.sandbox.network).toBeUndefined();
    expect(runEnv(hh.env, root, "--herdr").out.upToDate).toBe(true);
  });

  it("allowAllUnixSockets is read by precedence: a local false beats a user true", () => {
    const hh = herdrHome({ userSettings: { sandbox: { network: { allowAllUnixSockets: true } } } });
    const { root } = project({ sandbox: { network: { allowAllUnixSockets: false } } });
    fs.writeFileSync(
      path.join(root, ".claude", "settings.json"),
      JSON.stringify({ sandbox: { network: { allowAllUnixSockets: true } } })
    );
    const { out } = runEnv(hh.env, root, "--herdr");
    expect(out.herdr.allowAllUnixSockets).toBe(false);
    expect(values(out.added, "allowUnixSockets")).toEqual([hh.socket]);
  });

  it("a non-boolean allowAllUnixSockets does not count as true", () => {
    const hh = herdrHome();
    const { root } = project({ sandbox: { network: { allowAllUnixSockets: "true" } } });
    const { out } = runEnv(hh.env, root, "--herdr");
    expect(out.herdr.allowAllUnixSockets).toBe(false);
    expect(values(out.added, "allowUnixSockets")).toEqual([hh.socket]);
  });

  it("an existing socket entry under allowAllUnixSockets: true is kept by --apply --herdr and taken by --remove --herdr", () => {
    const hh = herdrHome();
    const { root, settingsPath } = project();
    // Written by an earlier --apply --herdr, before allowAllUnixSockets was turned on.
    fs.writeFileSync(
      settingsPath,
      JSON.stringify({ sandbox: { network: { allowAllUnixSockets: true, allowUnixSockets: [hh.socket] } } })
    );

    const applied = runEnv(hh.env, root, "--apply", "--herdr");
    expect(applied.out.removed).toEqual([]);
    expect(readSettings(settingsPath).sandbox.network.allowUnixSockets).toEqual([hh.socket]);

    const removed = runEnv(hh.env, root, "--remove", "--herdr");
    expect(values(removed.out.removed, "allowUnixSockets")).toEqual([hh.socket]);
    const s = readSettings(settingsPath);
    expect(s.sandbox.network).toEqual({ allowAllUnixSockets: true });
  });

  it("--remove --herdr takes out only the herdr entries, leaving base, user entries and allowAllUnixSockets", () => {
    const hh = herdrHome();
    const userSock = "~/.config/herdr/herdr.sock";
    const { root, settingsPath } = project({
      sandbox: { filesystem: { allowWrite: [userSock, "/data/out"] } },
    });
    runEnv(hh.env, root, "--apply", "--herdr");
    const afterApply = readSettings(settingsPath);
    // the hand-written ~ socket entry already counts: no absolute duplicate is written
    expect(afterApply.sandbox.filesystem.allowWrite).toEqual([userSock, "/data/out"]);

    const preview = runEnv(hh.env, root, "--remove", "--herdr", "--dry-run");
    expect(preview.out.removed).toHaveLength(2); // allowRead, allowUnixSockets
    expect(readSettings(settingsPath)).toEqual(afterApply);

    expect(runEnv(hh.env, root, "--remove", "--herdr").code).toBe(0);
    const s = readSettings(settingsPath);
    expect(s.sandbox.filesystem.allowWrite).toEqual([userSock, "/data/out"]);
    expect(s.sandbox.filesystem.allowRead).toBeUndefined();
    expect(s.sandbox.network).toBeUndefined(); // emptied, so pruned
    expect(s.sandbox.excludedCommands).toContain(installerEntry(root));
    expect(s.sandbox.filesystem.denyWrite).toEqual([path.join(root, ".claude", "scripts")]);
    expect(s.permissions.deny).toEqual(["Edit(/.claude/scripts/**)"]);
    expect(JSON.stringify(s)).not.toContain(hh.socket);
    expect(runEnv(hh.env, root, "--remove", "--herdr").out.upToDate).toBe(true);
  });

  it("--remove --herdr keeps allowAllUnixSockets and prunes an emptied filesystem block", () => {
    const hh = herdrHome();
    const { root, settingsPath } = project({ model: "opus", sandbox: { network: { allowAllUnixSockets: true } } });
    runEnv(hh.env, root, "--apply", "--herdr");
    runEnv(hh.env, root, "--remove");
    expect(readSettings(settingsPath)).toEqual({ model: "opus", sandbox: { network: { allowAllUnixSockets: true } } });

    // Only the herdr half, with nothing else in filesystem: the block disappears.
    const p2 = project({ sandbox: { enabled: true } });
    runEnv(hh.env, p2.root, "--apply", "--herdr");
    const s0 = readSettings(p2.settingsPath);
    s0.sandbox.filesystem = {
      allowWrite: s0.sandbox.filesystem.allowWrite,
      allowRead: s0.sandbox.filesystem.allowRead,
    };
    fs.writeFileSync(p2.settingsPath, JSON.stringify(s0));
    runEnv(hh.env, p2.root, "--remove", "--herdr");
    const s = readSettings(p2.settingsPath);
    expect(s.sandbox.filesystem).toBeUndefined();
    expect(s.sandbox.network).toBeUndefined();
    expect(s.sandbox.enabled).toBe(true);
  });

  it("a plain --remove after --apply --herdr restores the file's pre-apply content", () => {
    const hh = herdrHome();
    const original = { model: "opus", sandbox: { enabled: true, excludedCommands: ["gh *"] } };
    const { root, settingsPath } = project(original);
    runEnv(hh.env, root, "--apply", "--herdr");

    const preview = runEnv(hh.env, root, "--remove", "--dry-run");
    expect(preview.out.removed).toHaveLength(19); // 16 base + allowWrite, allowRead, allowUnixSockets

    expect(runEnv(hh.env, root, "--remove").code).toBe(0);
    expect(readSettings(settingsPath)).toEqual(original);
  });

  it.each(["outside", "none"] as const)("herdr %s HOME: no allowRead entry, socket entries still added", (bin) => {
    const hh = herdrHome({ bin });
    const { root, settingsPath } = project();
    const dry = runEnv(hh.env, root, "--herdr");
    expect(dry.out.herdr.binary).toBe(bin === "none" ? null : hh.binary);
    expect(values(dry.out.added, "allowRead")).toEqual([]);
    expect(values(dry.out.added, "allowWrite")).toEqual([hh.socket]);
    expect(values(dry.out.added, "allowUnixSockets")).toEqual([hh.socket]);

    runEnv(hh.env, root, "--apply", "--herdr");
    const s = readSettings(settingsPath);
    expect(s.sandbox.filesystem.allowRead).toBeUndefined();
    expect(s.sandbox.filesystem.allowWrite).toEqual([hh.socket]);
  });

  it("hand-written ~ herdr entries count as present: no duplicate on --apply --herdr, kept by --remove", () => {
    const hh = herdrHome();
    const tilde = {
      allowWrite: ["~/.config/herdr/herdr.sock"],
      allowRead: ["~/.local/bin/herdr"],
      allowUnixSockets: ["~/.config/herdr/herdr.sock"],
    };
    const { root, settingsPath } = project({
      sandbox: {
        filesystem: { allowWrite: tilde.allowWrite, allowRead: tilde.allowRead },
        network: { allowUnixSockets: tilde.allowUnixSockets },
      },
    });

    const dry = runEnv(hh.env, root, "--herdr");
    expect(dry.out.herdr.present).toBe(true);
    for (const kind of ["allowWrite", "allowRead", "allowUnixSockets"]) expect(values(dry.out.added, kind)).toEqual([]);
    expect(dry.out.removed).toEqual([]);
    // the plain run reports it too, which is what the skills read
    expect(runEnv(hh.env, root).out.herdr.present).toBe(true);

    expect(runEnv(hh.env, root, "--apply", "--herdr").code).toBe(0);
    const s = readSettings(settingsPath);
    expect(s.sandbox.filesystem.allowWrite).toEqual(tilde.allowWrite);
    expect(s.sandbox.filesystem.allowRead).toEqual(tilde.allowRead);
    expect(s.sandbox.network.allowUnixSockets).toEqual(tilde.allowUnixSockets);

    expect(runEnv(hh.env, root, "--remove", "--herdr").out.removed).toEqual([]);
    const after = readSettings(settingsPath);
    expect(after.sandbox.filesystem.allowWrite).toEqual(tilde.allowWrite);
    expect(after.sandbox.filesystem.allowRead).toEqual(tilde.allowRead);
    expect(after.sandbox.network.allowUnixSockets).toEqual(tilde.allowUnixSockets);
  });

  it("herdr.present is false until every herdr entry is there, and ignores the stale installer entry", () => {
    const hh = herdrHome();
    const { root } = project({
      sandbox: { filesystem: { allowWrite: [hh.socket] } },
    });
    expect(runEnv(hh.env, root, "--herdr").out.herdr.present).toBe(false);

    const full = project({
      sandbox: {
        excludedCommands: ["node /old/cache/maestro/0.1.0/scripts/maestro-install.js *"],
        filesystem: { allowWrite: [hh.socket], allowRead: [hh.binary] },
        network: { allowUnixSockets: [hh.socket] },
      },
    });
    const out = runEnv(hh.env, full.root).out;
    expect(out.upToDate).toBe(false); // the installer entry is stale
    expect(out.herdr.present).toBe(true); // yet the herdr entries are all there
  });

  it("a herdr symlink under HOME pointing outside HOME is allowed as the link path, never the target", () => {
    const hh = herdrHome({ bin: "none" });
    const target = path.join(tmp, "elsewhere-herdr");
    fs.writeFileSync(target, "#!/bin/sh\nexit 0\n", { mode: 0o755 });
    const binDir = path.join(hh.home, ".local", "bin");
    fs.mkdirSync(binDir, { recursive: true });
    const link = path.join(binDir, "herdr");
    fs.symlinkSync(target, link);
    const env = { HOME: hh.home, PATH: binDir };

    const { root, settingsPath } = project();
    const dry = runEnv(env, root, "--herdr");
    expect(dry.code).toBe(0);
    expect(dry.out.herdr.binary).toBe(link);
    expect(values(dry.out.added, "allowRead")).toEqual([link]);

    runEnv(env, root, "--apply", "--herdr");
    const s = readSettings(settingsPath);
    expect(s.sandbox.filesystem.allowRead).toEqual([link]);
    expect(JSON.stringify(s)).not.toContain(target);
    expect(runEnv(env, root, "--herdr").out.upToDate).toBe(true);
  });

  it.each([
    ["project .claude/settings.json", "project"],
    ["HOME/.claude/settings.json", "user"],
  ] as const)("an unparseable %s is reported, not guessed at, and does not crash", (_label, where) => {
    const hh = herdrHome();
    const { root } = project();
    const bad =
      where === "project"
        ? path.join(root, ".claude", "settings.json")
        : path.join(hh.home, ".claude", "settings.json");
    fs.mkdirSync(path.dirname(bad), { recursive: true });
    fs.writeFileSync(bad, "{ not json");

    const { code, out } = runEnv(hh.env, root, "--herdr");
    expect(code).toBe(0);
    expect(out.ok).toBe(true);
    expect(out.herdr.allowAllUnixSockets).toBe(false);
    expect(out.herdr.unparseableSettings).toHaveLength(1);
    expect(out.herdr.unparseableSettings[0].file).toBe(bad);
    expect(out.herdr.unparseableSettings[0].error).toMatch(/JSON/i);
    expect(values(out.added, "allowUnixSockets")).toEqual([hh.socket]);
    expect(fs.readFileSync(bad, "utf8")).toBe("{ not json");
  });

  it("skips a non-executable herdr or a herdr directory on PATH, like command -v", () => {
    const hh = herdrHome({ bin: "none" });
    const dirFirst = path.join(hh.home, "a");
    const noExec = path.join(hh.home, "b");
    const real = path.join(hh.home, "c");
    fs.mkdirSync(path.join(dirFirst, "herdr"), { recursive: true });
    fs.mkdirSync(noExec, { recursive: true });
    fs.writeFileSync(path.join(noExec, "herdr"), "#!/bin/sh\n", { mode: 0o644 });
    fs.mkdirSync(real, { recursive: true });
    fs.writeFileSync(path.join(real, "herdr"), "#!/bin/sh\n", { mode: 0o755 });
    const PATH = [dirFirst, noExec, real].join(path.delimiter);

    const { out } = runEnv({ ...hh.env, PATH }, project().root, "--herdr");
    expect(out.herdr.binary).toBe(path.join(real, "herdr"));
    expect(values(out.added, "allowRead")).toEqual([path.join(real, "herdr")]);
  });

  // `289` regression: a removal that names an opt-in (--herdr, --user-settings) must run the same decision as a
  // plain --remove. It threw (exit 1, nothing removed) when maestro's exclusions were in the file.
  describe("removal with an opt-in, after --apply (289)", () => {
    it.each([
      ["--remove", "--herdr"],
      ["--remove", "--herdr", "--dry-run"],
      ["--remove", "--user-settings"],
    ])(
      "%s %s after --apply --herdr exits 0, reports no stale entries, keeps the protected exclusions",
      (...flags: string[]) => {
        const hh = herdrHome();
        const { root, settingsPath } = project({ model: "opus" });
        expect(runEnv(hh.env, root, "--apply", "--herdr").code).toBe(0);
        const before = readSettings(settingsPath).sandbox.excludedCommands;
        const res = runEnv(hh.env, root, ...flags);
        expect(res.code).toBe(0);
        expect(res.out.staleEntries).toEqual([]);
        if (!flags.includes("--dry-run")) {
          // the opt-in removal takes only its own entries; the protected exclusions stay
          expect(readSettings(settingsPath).sandbox.excludedCommands).toEqual(before);
          expect(readSettings(settingsPath).sandbox.excludedCommands).toEqual(ours(root));
        }
      }
    );

    it("a plain --remove after --apply --herdr also reports no stale entries", () => {
      const hh = herdrHome();
      const { root } = project({ model: "opus" });
      expect(runEnv(hh.env, root, "--apply", "--herdr").code).toBe(0);
      const res = runEnv(hh.env, root, "--remove");
      expect(res.code).toBe(0);
      expect(res.out.staleEntries).toEqual([]);
    });
  });
});

describe("maestro-sandbox-allow.cjs herdr decline record", () => {
  let d = 0;

  // A fresh HOME with a herdr under it (so herdr.binary is non-null and the entry set is known).
  function declineHome(binName = ".local/bin") {
    const hh = path.join(tmp, `decline-home-${d++}`);
    const binDir = path.join(hh, binName);
    fs.mkdirSync(binDir, { recursive: true });
    fs.mkdirSync(path.join(hh, ".claude"), { recursive: true });
    fs.writeFileSync(path.join(binDir, "herdr"), "#!/bin/sh\nexit 0\n", { mode: 0o755 });
    return { HOME: hh, PATH: `${binDir}${path.delimiter}${process.env.PATH}`, HERDR_ENV: "" };
  }

  const enabled = { sandbox: { enabled: true } };
  const recordFile = (root: string) => path.join(root, ".claude", "maestro-sandbox", "herdr-decline.json");

  it("asks while nothing is recorded, and records a decline without touching any settings file", () => {
    const env = declineHome();
    const { root, settingsPath } = project(enabled);
    const before = fs.readFileSync(settingsPath, "utf8");

    expect(runEnv(env, root).out.herdr).toMatchObject({ ask: true, declined: false });

    const rec = runEnv(env, root, "--decline-herdr").out.herdr;
    expect(rec).toMatchObject({ declineRecorded: true, declined: true, ask: false });
    expect(fs.existsSync(recordFile(root))).toBe(true);
    expect(fs.readFileSync(path.join(root, ".claude", "maestro-sandbox", ".gitignore"), "utf8")).toBe("*\n");
    expect(fs.readFileSync(settingsPath, "utf8")).toBe(before);
    expect(fs.existsSync(path.join(root, ".claude", "settings.json"))).toBe(false);
  });

  it("does not ask again on the next run", () => {
    const env = declineHome();
    const { root } = project(enabled);
    runEnv(env, root, "--decline-herdr");
    const next = runEnv(env, root).out.herdr;
    expect(next).toMatchObject({ ask: false, declined: true, declineStale: false, declineRecorded: false });
  });

  it("asks again when the entries the opt-in would add change", () => {
    const env = declineHome();
    const { root } = project(enabled);
    runEnv(env, root, "--decline-herdr");
    const moved = declineHome(".local/other-bin"); // another herdr path: a different allowRead entry
    const out = runEnv(moved, root).out.herdr;
    expect(out).toMatchObject({ ask: true, declined: false, declineStale: true });
  });

  it("--ask-herdr re-asks after a decline, and an opt-in adds the same entries and clears the record", () => {
    const env = declineHome();
    const { root, settingsPath } = project(enabled);
    runEnv(env, root, "--decline-herdr");
    expect(runEnv(env, root, "--ask-herdr").out.herdr).toMatchObject({ ask: true, declined: false });

    const dry = runEnv(env, root, "--herdr").out;
    expect(runEnv(env, root, "--apply", "--herdr").code).toBe(0);
    const s = readSettings(settingsPath);
    expect(s.sandbox.filesystem.allowWrite).toEqual(
      dry.added.filter((a: { kind: string }) => a.kind === "allowWrite").map((a: { value: string }) => a.value)
    );
    expect(fs.existsSync(recordFile(root))).toBe(false);
    expect(runEnv(env, root).out.herdr).toMatchObject({ present: true, ask: false });
  });

  it("never asks when the sandbox is disabled, or not known to be on", () => {
    const env = declineHome();
    for (const settings of [{ sandbox: { enabled: false } }, {}]) {
      const { root } = project(settings);
      expect(runEnv(env, root).out.herdr.ask).toBe(false);
    }
    // user-level settings that disable it lose to a project file that enables it
    fs.writeFileSync(path.join(env.HOME, ".claude", "settings.json"), JSON.stringify({ sandbox: { enabled: false } }));
    expect(runEnv(env, project(enabled).root).out.herdr.ask).toBe(true);
    expect(runEnv(env, project({}).root).out.herdr.ask).toBe(false);
  });
});

// Gaps in the decline-record coverage above: other commands leaving the record alone, a binary that
// moves or appears, corrupt and hand-edited records, a decline that writes no file, the precedence of
// sandbox.enabled and of unparseable settings files, and a `.claude` the script cannot write to.
describe("maestro-sandbox-allow.cjs herdr decline record, gaps", () => {
  let g = 0;
  const enabled = { sandbox: { enabled: true } };
  const recordFile = (root: string) => path.join(root, ".claude", "maestro-sandbox", "herdr-decline.json");

  // A HOME of its own. `binRel` is where a fake herdr is put and put first on PATH; null hides it.
  function gapHome(): string {
    const hh = path.join(tmp, `gap-home-${g++}`);
    fs.mkdirSync(path.join(hh, ".claude"), { recursive: true });
    return hh;
  }
  function gapEnv(hh: string, binRel: string | null): NodeJS.ProcessEnv {
    if (binRel === null) {
      const empty = path.join(hh, "empty-path");
      fs.mkdirSync(empty, { recursive: true });
      return { HOME: hh, PATH: empty, HERDR_ENV: "" };
    }
    const binDir = path.join(hh, binRel);
    fs.mkdirSync(binDir, { recursive: true });
    fs.writeFileSync(path.join(binDir, "herdr"), "#!/bin/sh\nexit 0\n", { mode: 0o755 });
    return { HOME: hh, PATH: `${binDir}${path.delimiter}${process.env.PATH}`, HERDR_ENV: "" };
  }
  // The raw spawn, for a run that may print nothing (an uncaught write error).
  function rawRun(extra: NodeJS.ProcessEnv, root: string, ...flags: string[]) {
    return runScript([SCRIPT, root, ...flags], { encoding: "utf8", env: pinnedEnv(home, extra) });
  }
  const writeRecord = (root: string, content: string) => {
    fs.mkdirSync(path.dirname(recordFile(root)), { recursive: true });
    fs.writeFileSync(recordFile(root), content);
  };

  it("--herdr (dry), --remove and --remove --herdr leave a recorded decline alone; the record has the documented shape", () => {
    const env = gapEnv(gapHome(), ".local/bin");
    const { root } = project(enabled);
    const dry = runEnv(env, root).out.herdr;
    runEnv(env, root, "--decline-herdr");
    const before = fs.readFileSync(recordFile(root), "utf8");

    const rec = JSON.parse(before);
    expect(rec.fingerprint).toBe(dry.fingerprint);
    expect(new Date(rec.declinedAt).toISOString()).toBe(rec.declinedAt);

    expect(runEnv(env, root, "--herdr").code).toBe(0);
    expect(runEnv(env, root, "--herdr", "--dry-run").code).toBe(0);
    expect(runEnv(env, root, "--remove").code).toBe(0);
    expect(runEnv(env, root, "--remove", "--herdr").code).toBe(0);
    expect(fs.readFileSync(recordFile(root), "utf8")).toBe(before);
    expect(runEnv(env, root).out.herdr).toMatchObject({ declined: true, ask: false });
  });

  it("--ask-herdr with nothing recorded asks, and writes no record", () => {
    const env = gapEnv(gapHome(), ".local/bin");
    const { root } = project(enabled);
    expect(runEnv(env, root, "--ask-herdr").out.herdr).toMatchObject({ ask: true, declined: false });
    expect(fs.existsSync(path.join(root, ".claude", "maestro-sandbox"))).toBe(false);
  });

  it("a herdr binary that moves within the same HOME changes the set: asked again, and back in place it is declined again", () => {
    const hh = gapHome();
    const { root } = project(enabled);
    const atHome = gapEnv(hh, ".local/bin");
    runEnv(atHome, root, "--decline-herdr");

    const moved = runEnv(gapEnv(hh, ".local/moved-bin"), root).out.herdr;
    expect(moved).toMatchObject({ ask: true, declined: false, declineStale: true });
    expect(moved.fingerprint).not.toBe(runEnv(atHome, root).out.herdr.fingerprint);

    expect(runEnv(atHome, root).out.herdr).toMatchObject({ ask: false, declined: true, declineStale: false });
  });

  it("a herdr binary that appears after a decline made while it was hidden re-asks", () => {
    const hh = gapHome();
    const { root } = project(enabled);
    runEnv(gapEnv(hh, null), root, "--decline-herdr");
    // hidden: no evidence at all, so the question is not due in the first place
    expect(runEnv(gapEnv(hh, null), root).out.herdr).toMatchObject({ ask: false, declined: true });

    expect(runEnv(gapEnv(hh, ".local/bin"), root).out.herdr).toMatchObject({
      ask: true,
      declined: false,
      declineStale: true,
    });
  });

  it("with no herdr evidence at all the question is not asked, even with the sandbox on", () => {
    const env = gapEnv(gapHome(), null);
    const { root } = project(enabled);
    expect(runEnv(env, root).out.herdr).toMatchObject({ inUse: false, binary: null, ask: false });
  });

  it.each([
    ["not JSON", "{ not json"],
    ["JSON null", "null"],
    ["a JSON array", "[]"],
    ["an object with no fingerprint", "{}"],
    ["a non-string fingerprint", '{"fingerprint": 42}'],
  ])(
    "a record that is %s never counts as a decline: asks, exits 0, and a dry run leaves it alone",
    (_label, content) => {
      const env = gapEnv(gapHome(), ".local/bin");
      const { root, settingsPath } = project(enabled);
      writeRecord(root, content);

      const res = runEnv(env, root);
      expect(res.code).toBe(0);
      expect(res.out.ok).toBe(true);
      expect(res.out.herdr).toMatchObject({ ask: true, declined: false, declineStale: false });
      expect(fs.readFileSync(recordFile(root), "utf8")).toBe(content);
      expect(fs.readFileSync(settingsPath, "utf8")).toBe(JSON.stringify(enabled));
    }
  );

  it("a record naming another entry set is stale: asked again, and a fresh decline replaces it", () => {
    const env = gapEnv(gapHome(), ".local/bin");
    const { root } = project(enabled);
    writeRecord(root, '{"fingerprint": "0000000000000000"}');
    expect(runEnv(env, root).out.herdr).toMatchObject({ ask: true, declined: false, declineStale: true });

    runEnv(env, root, "--decline-herdr");
    expect(runEnv(env, root).out.herdr).toMatchObject({ ask: false, declined: true, declineStale: false });
  });

  it("a hand-edited record that still names the current set, with extra keys, counts as a decline", () => {
    const env = gapEnv(gapHome(), ".local/bin");
    const { root } = project(enabled);
    const fingerprint = runEnv(env, root).out.herdr.fingerprint;
    writeRecord(root, JSON.stringify({ fingerprint, declinedAt: "by hand", note: "no thanks" }));
    expect(runEnv(env, root).out.herdr).toMatchObject({ ask: false, declined: true, declineStale: false });
  });

  it("--decline-herdr writes no settings file, whatever the project and user settings already hold", () => {
    const hh = gapHome();
    const env = gapEnv(hh, ".local/bin");
    const { root, settingsPath } = project({
      model: "opus",
      sandbox: { enabled: true, excludedCommands: ["gh *"], filesystem: { allowWrite: ["/data/out"] } },
      permissions: { allow: ["Bash(ls)"] },
    });
    const projectShared = path.join(root, ".claude", "settings.json");
    const userShared = path.join(hh, ".claude", "settings.json");
    fs.writeFileSync(projectShared, JSON.stringify({ permissions: { deny: ["Bash(rm)"] } }));
    fs.writeFileSync(userShared, JSON.stringify({ sandbox: { enabled: true } }));
    const files = [settingsPath, projectShared, userShared];
    const before = files.map((f) => fs.readFileSync(f, "utf8"));

    const rec = runEnv(env, root, "--decline-herdr").out;
    expect(rec.dryRun).toBe(true);
    expect(rec.herdr.declineRecorded).toBe(true);
    expect(files.map((f) => fs.readFileSync(f, "utf8"))).toEqual(before);
    expect(fs.existsSync(recordFile(root))).toBe(true);
  });

  it("--decline-herdr against an unparseable settings.local.json exits 1 and writes no record", () => {
    const env = gapEnv(gapHome(), ".local/bin");
    const { root, settingsPath } = project("{ not json");
    const res = runEnv(env, root, "--decline-herdr");
    expect(res.code).toBe(1);
    expect(res.out.ok).toBe(false);
    expect(fs.existsSync(recordFile(root))).toBe(false);
    expect(fs.readFileSync(settingsPath, "utf8")).toBe("{ not json");
  });

  it("a No recorded while the sandbox is off still holds once the sandbox is turned on", () => {
    const env = gapEnv(gapHome(), ".local/bin");
    const { root, settingsPath } = project({ sandbox: { enabled: false } });
    expect(runEnv(env, root, "--decline-herdr").out.herdr).toMatchObject({ declineRecorded: true });

    fs.writeFileSync(settingsPath, JSON.stringify(enabled));
    expect(runEnv(env, root).out.herdr).toMatchObject({ ask: false, declined: true });
  });

  it("sandbox.enabled is read from the highest-precedence file that sets it: local, then project, then user", () => {
    const env = gapEnv(gapHome(), ".local/bin");

    const localOff = project({ sandbox: { enabled: false } });
    fs.writeFileSync(path.join(localOff.root, ".claude", "settings.json"), JSON.stringify(enabled));
    expect(runEnv(env, localOff.root).out.herdr.ask).toBe(false);

    const localOn = project({ sandbox: { enabled: true } });
    fs.writeFileSync(
      path.join(localOn.root, ".claude", "settings.json"),
      JSON.stringify({ sandbox: { enabled: false } })
    );
    expect(runEnv(env, localOn.root).out.herdr.ask).toBe(true);

    const projectOnly = project();
    fs.writeFileSync(path.join(projectOnly.root, ".claude", "settings.json"), JSON.stringify(enabled));
    expect(runEnv(env, projectOnly.root).out.herdr.ask).toBe(true);
  });

  it("an unparseable project settings.json is skipped (reported, not guessed at): the next file decides, and local still wins", () => {
    const hh = gapHome();
    fs.writeFileSync(path.join(hh, ".claude", "settings.json"), JSON.stringify({ sandbox: { enabled: false } }));
    const env = gapEnv(hh, ".local/bin");

    const userOff = project();
    fs.writeFileSync(path.join(userOff.root, ".claude", "settings.json"), "{ not json");
    const off = runEnv(env, userOff.root).out.herdr;
    expect(off.unparseableSettings).toHaveLength(1);
    expect(off.ask).toBe(false);

    const localOn = project(enabled);
    fs.writeFileSync(path.join(localOn.root, ".claude", "settings.json"), "{ not json");
    expect(runEnv(env, localOn.root).out.herdr).toMatchObject({ ask: true, unparseableSettings: [expect.anything()] });
  });

  it("turning allowAllUnixSockets on after a decline changes the entry set (one entry fewer), so it is asked again", () => {
    const env = gapEnv(gapHome(), ".local/bin");
    const { root, settingsPath } = project(enabled);
    runEnv(env, root, "--decline-herdr");
    fs.writeFileSync(
      settingsPath,
      JSON.stringify({ sandbox: { enabled: true, network: { allowAllUnixSockets: true } } })
    );
    expect(runEnv(env, root).out.herdr).toMatchObject({ ask: true, declined: false, declineStale: true });
  });

  it.skipIf(process.getuid?.() === 0)(
    "--decline-herdr that cannot create the record exits non-zero, reports no recording, and changes no settings",
    () => {
      const env = gapEnv(gapHome(), ".local/bin");
      const { root, settingsPath } = project(enabled);
      const before = fs.readFileSync(settingsPath, "utf8");
      const claude = path.join(root, ".claude");
      fs.chmodSync(claude, 0o555);
      try {
        const res = rawRun(env, root, "--decline-herdr");
        expect(res.status).not.toBe(0);
        expect(res.stdout).not.toMatch(/"declineRecorded":true/);
        expect(fs.existsSync(recordFile(root))).toBe(false);
      } finally {
        fs.chmodSync(claude, 0o755);
      }
      expect(fs.readFileSync(settingsPath, "utf8")).toBe(before);
    }
  );

  it("a plain --apply (no --herdr) after a decline keeps the record, and the next run is still declined", () => {
    const env = gapEnv(gapHome(), ".local/bin");
    const { root } = project(enabled);
    runEnv(env, root, "--decline-herdr");
    const before = fs.readFileSync(recordFile(root), "utf8");

    expect(runEnv(env, root, "--apply").code).toBe(0);
    expect(fs.readFileSync(recordFile(root), "utf8")).toBe(before);
    expect(runEnv(env, root).out.herdr).toMatchObject({ declined: true, ask: false });
  });

  it("--ask-herdr, even with --apply, leaves the record in place: the run after it is declined again", () => {
    const env = gapEnv(gapHome(), ".local/bin");
    const { root } = project(enabled);
    runEnv(env, root, "--decline-herdr");
    const before = fs.readFileSync(recordFile(root), "utf8");

    expect(runEnv(env, root, "--ask-herdr").out.herdr).toMatchObject({
      ask: true,
      declined: false,
      declineRecorded: false,
    });
    expect(runEnv(env, root, "--ask-herdr", "--apply").code).toBe(0);
    expect(fs.readFileSync(recordFile(root), "utf8")).toBe(before);
    expect(runEnv(env, root).out.herdr).toMatchObject({ ask: false, declined: true });
  });

  it("a user-level sandbox.enabled true counts when the project sets nothing; a local false beats it", () => {
    const hh = gapHome();
    fs.writeFileSync(path.join(hh, ".claude", "settings.json"), JSON.stringify(enabled));
    const env = gapEnv(hh, ".local/bin");
    expect(runEnv(env, project().root).out.herdr.ask).toBe(true);

    const localOff = project({ sandbox: { enabled: false } });
    expect(runEnv(env, localOff.root).out.herdr.ask).toBe(false);
  });

  it("an unparseable user-level settings.json is reported and skipped: alone it gives no answer, and a local enable still decides", () => {
    const hh = gapHome();
    fs.writeFileSync(path.join(hh, ".claude", "settings.json"), "{ not json");
    const env = gapEnv(hh, ".local/bin");

    const none = runEnv(env, project().root).out.herdr;
    expect(none.ask).toBe(false);
    expect(none.unparseableSettings).toHaveLength(1);

    const local = runEnv(env, project(enabled).root).out.herdr;
    expect(local.ask).toBe(true);
    expect(local.unparseableSettings).toHaveLength(1);
  });

  it.each([
    ["a string", "true"],
    ["null", null],
    ["a number", 1],
  ])("sandbox.enabled that is %s is not a boolean, so the herdr question is not asked", (_label, value) => {
    const env = gapEnv(gapHome(), ".local/bin");
    const { root } = project({ sandbox: { enabled: value } });
    expect(runEnv(env, root).out.herdr.ask).toBe(false);
  });

  it("a directory where the record file should be is read as no record (asked, exit 0); --decline-herdr then fails and changes no settings", () => {
    const env = gapEnv(gapHome(), ".local/bin");
    const { root, settingsPath } = project(enabled);
    const before = fs.readFileSync(settingsPath, "utf8");
    fs.mkdirSync(recordFile(root), { recursive: true });

    const res = runEnv(env, root);
    expect(res.code).toBe(0);
    expect(res.out.herdr).toMatchObject({ ask: true, declined: false });

    expect(rawRun(env, root, "--decline-herdr").status).not.toBe(0);
    expect(fs.readFileSync(settingsPath, "utf8")).toBe(before);
  });
});

// `310`: a sandboxed manager runs the host worker's prepare step itself, through exactly one new entry.
// `289`: the entry names the protected copy and the project's real path, like every other entry.
describe("maestro-sandbox-allow.cjs worker-worktree exclusion (310)", () => {
  /** The documented rule: no `*` is that exact text; a trailing ` *` is that text followed by any arguments. */
  const matches = (entry: string, command: string): boolean =>
    entry.endsWith(" *") ? command.startsWith(entry.slice(0, -1)) : command === entry;
  const entryFor = (root: string) => `${TASK_STATUS} --project ${fs.realpathSync(root)} worker-worktree *`;

  it("--apply adds exactly the worker-worktree entry, with a why, and --remove takes it out", () => {
    const { root, settingsPath } = project({ sandbox: { excludedCommands: ["gh *"] } });
    const ENTRY = entryFor(root);
    const preview = run(root);
    const added = preview.out.added.filter((a: { value: string }) => a.value.includes("worker-worktree"));
    expect(added.map((a: { value: string }) => a.value)).toEqual([ENTRY]);
    const listed = preview.out.entries.filter((e: { value: string }) => e.value === ENTRY);
    expect(listed).toHaveLength(1);
    expect(listed[0].why).toContain("preparing a worker's worktree");
    run(root, "--apply");
    const entries: string[] = readSettings(settingsPath).sandbox.excludedCommands;
    expect(entries.filter((e) => e.includes("worker-worktree"))).toEqual([ENTRY]);
    // Never `git worktree add`, never a broader pattern, never a relative form.
    expect(entries.some((e) => e.startsWith("git ") || e.includes(" maestro-task-status.cjs *"))).toBe(false);
    expect(entries.some((e) => e.includes(".claude/scripts"))).toBe(false);
    run(root, "--remove");
    expect(readSettings(settingsPath)).toEqual({ sandbox: { excludedCommands: ["gh *"] } });
  });

  it("is not duplicated when the user already added it by hand", () => {
    const { root, settingsPath } = project();
    const ENTRY = entryFor(root);
    fs.writeFileSync(settingsPath, JSON.stringify({ sandbox: { excludedCommands: [ENTRY] } }));
    expect(run(root).out.added.map((a: { value: string }) => a.value)).not.toContain(ENTRY);
    run(root, "--apply");
    const entries: string[] = readSettings(settingsPath).sandbox.excludedCommands;
    expect(entries.filter((e) => e === ENTRY)).toHaveLength(1);
  });

  it("the prepare command ready prints for a host worker matches the entry; an unpinned or prefixed form does not", async () => {
    // prepareCommandFor resolves the protected copy from process.env, so HOME and CLAUDE_CONFIG_DIR are this test's own.
    const { prepareCommandFor } = await import("../../src/core/epics.js");
    const { root } = project();
    const h = path.join(tmp, "prep-home");
    fs.mkdirSync(h, { recursive: true });
    recordInstalledPlugin(h);
    vi.stubEnv("HOME", h);
    vi.stubEnv("CLAUDE_CONFIG_DIR", path.join(h, ".claude"));
    // Inside a sandboxed run an absent user settings file reads as hidden (309), which fails closed: not this test's case.
    vi.stubEnv("SANDBOX_RUNTIME", "0");
    try {
      const ENTRY = entryFor(root);
      const printed = prepareCommandFor("310-a-task's name.md", root);
      // Not in main's settings.local.json yet, so the printed command is the user's `!` line.
      expect(printed.startsWith("! ")).toBe(true);
      const bare = printed.slice(2);
      expect(bare.startsWith(`${TASK_STATUS} --project ${fs.realpathSync(root)} worker-worktree '`)).toBe(true);
      expect(matches(ENTRY, bare)).toBe(true);
      expect(matches(ENTRY, `CLAUDE_PROJECT_DIR='/p' ${bare}`)).toBe(false);
      expect(matches(ENTRY, `node .claude/scripts/maestro-task-status.cjs worker-worktree '310-a.md'`)).toBe(false);
      expect(matches(ENTRY, `${TASK_STATUS} --project /elsewhere worker-worktree '310-a.md'`)).toBe(false);
      expect(matches(ENTRY, `${TASK_STATUS} --project ${fs.realpathSync(root)} worktree '310-a.md'`)).toBe(false);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("a chained, redirected, piped, substituted or cd-prefixed call stays sandboxed, and no git worktree add entry is added", () => {
    const { root } = project();
    const ENTRY = entryFor(root);
    const printed = `${TASK_STATUS} --project ${fs.realpathSync(root)} worker-worktree '310-a.md'`;
    // Per the documented rule (maestro-install references/sandbox.md): every chained command must match on its
    // own, and a call with cd, a redirect or $(...) stays sandboxed as a whole.
    const stays = (cmd: string): boolean => /&&|\|\||[;|<>`]|\$\(|(^|\s)cd(\s|$)/.test(cmd) || !matches(ENTRY, cmd);
    expect(stays(printed)).toBe(false);
    for (const cmd of [
      `${printed} && echo ok`,
      `cd /p && ${printed}`,
      `${printed}; echo ok`,
      `${printed} | tee out.txt`,
      `${printed} > out.txt`,
      `${printed} $(id)`,
    ]) {
      expect(stays(cmd), cmd).toBe(true);
    }
    expect(matches(ENTRY, "git worktree add ../310-a -b task-310")).toBe(false);
    expect(matches(ENTRY, `${TASK_STATUS} --project ${fs.realpathSync(root)} *`)).toBe(false);
  });
});

// `369`: the claude-launcher read opt-in. The launcher is the `claude` PATH resolves to (the symlink path, never its
// target), offered only when it is under HOME; the decline and ask-again records and the dry-run verdict follow the herdr pair.
describe("maestro-sandbox-allow.cjs --claude-launcher (369)", () => {
  let c = 0;
  const enabled = { sandbox: { enabled: true } };
  const isRoot = typeof process.getuid === "function" && process.getuid() === 0;
  const recordFile = (root: string) => path.join(root, ".claude", "maestro-sandbox", "claude-launcher-decline.json");
  const allowReadOf = (settingsPath: string): string[] =>
    readSettings(settingsPath).sandbox?.filesystem?.allowRead ?? [];

  // A HOME with a Claude Code install the way the native installer lays it out: ~/.local/bin/claude is a symlink
  // into a version file under ~/.local/share/claude/versions. where: "home" puts the link under HOME on PATH,
  // "outside" puts it in a folder outside HOME, "none" leaves PATH with no claude at all.
  function claudeHome(opts: { where?: "home" | "outside" | "none" } = {}) {
    const hh = path.join(tmp, `claude-home-${c}`);
    const outside = path.join(tmp, `claude-outside-${c++}`);
    fs.mkdirSync(path.join(hh, ".claude"), { recursive: true });
    fs.mkdirSync(outside, { recursive: true });
    recordInstalledPlugin(hh);
    const where = opts.where ?? "home";
    const binDir = where === "home" ? path.join(hh, ".local", "bin") : outside;
    const version = path.join(hh, ".local", "share", "claude", "versions", "9.9.9");
    if (where !== "none") {
      fs.mkdirSync(path.dirname(version), { recursive: true });
      fs.writeFileSync(version, "#!/bin/sh\nexit 0\n", { mode: 0o755 });
      fs.mkdirSync(binDir, { recursive: true });
      fs.symlinkSync(version, path.join(binDir, "claude"));
    }
    const PATH = where === "none" ? outside : `${binDir}${path.delimiter}${process.env.PATH}`;
    return {
      home: hh,
      binDir,
      version,
      launcher: path.join(binDir, "claude"),
      env: { HOME: hh, PATH, HERDR_ENV: "" } as NodeJS.ProcessEnv,
    };
  }

  it("a dry run names the absolute symlink path under HOME, its real target, and writes nothing", () => {
    const h = claudeHome();
    const { root, settingsPath } = project(enabled);
    const before = fs.readFileSync(settingsPath, "utf8");
    const cl = runEnv(h.env, root).out.claudeLauncher;
    expect(cl).toMatchObject({
      optIn: false,
      launcher: h.launcher,
      hidden: false,
      underHome: true,
      target: fs.realpathSync(h.version),
      targetReadable: true,
      present: false,
      ask: true,
      declined: false,
    });
    expect(fs.readFileSync(settingsPath, "utf8")).toBe(before);
  });

  it("the default list has no launcher entry, dry run or --apply, even with claude under HOME", () => {
    const h = claudeHome();
    const { root, settingsPath } = project(enabled);
    const dry = runEnv(h.env, root).out;
    expect(JSON.stringify(dry.entries)).not.toContain(h.launcher);
    expect(dry.applyCommand).not.toMatch(/--claude-launcher/);
    expect(runEnv(h.env, root, "--apply").code).toBe(0);
    expect(fs.readFileSync(settingsPath, "utf8")).not.toContain(h.launcher);
    expect(allowReadOf(settingsPath)).toEqual([]);
  });

  it("--apply --claude-launcher adds the absolute entry once; a re-run is up to date and changes nothing", () => {
    const h = claudeHome();
    const { root, settingsPath } = project(enabled);
    const dry = runEnv(h.env, root, "--claude-launcher").out;
    expect(dry.added).toContainEqual({ kind: "allowRead", value: h.launcher });
    expect(dry.claudeLauncher.optIn).toBe(true);

    expect(runEnv(h.env, root, "--apply", "--claude-launcher").code).toBe(0);
    expect(allowReadOf(settingsPath)).toEqual([h.launcher]);
    const once = fs.readFileSync(settingsPath, "utf8");

    const again = runEnv(h.env, root, "--apply", "--claude-launcher").out;
    expect(again.upToDate).toBe(true);
    expect(fs.readFileSync(settingsPath, "utf8")).toBe(once);
    expect(runEnv(h.env, root, "--claude-launcher").out.claudeLauncher).toMatchObject({ present: true, ask: false });
  });

  it("a launcher outside HOME gets no entry, and the verdict is no", () => {
    const h = claudeHome({ where: "outside" });
    const { root, settingsPath } = project(enabled);
    const out = runEnv(h.env, root, "--claude-launcher").out;
    expect(out.claudeLauncher).toMatchObject({ launcher: h.launcher, underHome: false, ask: false });
    expect(out.added.filter((a: { kind: string }) => a.kind === "allowRead")).toEqual([]);
    expect(runEnv(h.env, root, "--apply", "--claude-launcher").code).toBe(0);
    expect(allowReadOf(settingsPath)).toEqual([]);
  });

  it("with no claude on PATH the launcher is null: no entry and no verdict", () => {
    const h = claudeHome({ where: "none" });
    const { root } = project(enabled);
    expect(runEnv(h.env, root, "--claude-launcher").out.claudeLauncher).toMatchObject({
      launcher: null,
      underHome: false,
      target: null,
      targetReadable: null,
      ask: false,
    });
  });

  it("the first claude PATH resolves to decides: an outside one ahead of the one under HOME means no entry", () => {
    const h = claudeHome();
    const { root, settingsPath } = project(enabled);
    const first = path.join(tmp, `claude-first-${c++}`);
    fs.mkdirSync(first, { recursive: true });
    fs.writeFileSync(path.join(first, "claude"), "#!/bin/sh\nexit 0\n", { mode: 0o755 });
    const env = { ...h.env, PATH: `${first}${path.delimiter}${h.env.PATH}` };
    const cl = runEnv(env, root, "--claude-launcher").out.claudeLauncher;
    expect(cl).toMatchObject({ launcher: path.join(first, "claude"), underHome: false, ask: false });
    expect(runEnv(env, root, "--apply", "--claude-launcher").code).toBe(0);
    expect(allowReadOf(settingsPath)).toEqual([]);
  });

  it("a dangling launcher link is not a launcher: no entry, no target", () => {
    const h = claudeHome();
    const { root } = project(enabled);
    fs.rmSync(h.version);
    // Only the dead link on PATH: this machine's own claude must not be found after it.
    const env = { ...h.env, PATH: h.binDir };
    expect(runEnv(env, root, "--claude-launcher").out.claudeLauncher).toMatchObject({
      launcher: null,
      target: null,
      targetReadable: null,
      ask: false,
    });
  });

  it("--remove --claude-launcher takes out only its entry; herdr and base entries stay", () => {
    const h = claudeHome();
    const herdrBin = path.join(h.binDir, "herdr");
    fs.writeFileSync(herdrBin, "#!/bin/sh\nexit 0\n", { mode: 0o755 });
    const { root, settingsPath } = project(enabled);
    expect(runEnv(h.env, root, "--apply", "--herdr", "--claude-launcher").code).toBe(0);
    const both = readSettings(settingsPath);
    expect(allowReadOf(settingsPath)).toEqual(expect.arrayContaining([h.launcher, herdrBin]));

    expect(runEnv(h.env, root, "--remove", "--claude-launcher").code).toBe(0);
    const after = readSettings(settingsPath);
    expect(after).toEqual({
      ...both,
      sandbox: {
        ...both.sandbox,
        filesystem: { ...both.sandbox.filesystem, allowRead: [herdrBin] },
      },
    });
  });

  it("a plain --remove after --apply --claude-launcher takes the entry out too", () => {
    const h = claudeHome();
    const { root, settingsPath } = project(enabled);
    runEnv(h.env, root, "--apply", "--claude-launcher");
    expect(allowReadOf(settingsPath)).toEqual([h.launcher]);
    expect(runEnv(h.env, root, "--remove").code).toBe(0);
    expect(allowReadOf(settingsPath)).toEqual([]);
    expect(JSON.stringify(readSettings(settingsPath))).not.toContain(h.launcher);
  });

  it("a hand-written ~ form of the launcher counts as present: no duplicate, and --remove --claude-launcher keeps it", () => {
    const h = claudeHome();
    const { root, settingsPath } = project({ sandbox: { filesystem: { allowRead: ["~/.local/bin/claude"] } } });
    const cl = runEnv(h.env, root, "--claude-launcher").out;
    expect(cl.claudeLauncher).toMatchObject({ present: true, ask: false });
    expect(cl.added.filter((a: { kind: string }) => a.kind === "allowRead")).toEqual([]);
    expect(runEnv(h.env, root, "--apply", "--claude-launcher").code).toBe(0);
    expect(allowReadOf(settingsPath)).toEqual(["~/.local/bin/claude"]);
    expect(runEnv(h.env, root, "--remove", "--claude-launcher").code).toBe(0);
    expect(allowReadOf(settingsPath)).toEqual(["~/.local/bin/claude"]);
  });

  it("user-written entries for other claude paths are never touched by apply or either removal", () => {
    const h = claudeHome();
    const userEntries = ["/x/claude", "~/other/claude"];
    const { root, settingsPath } = project({ sandbox: { filesystem: { allowRead: [...userEntries] } } });
    runEnv(h.env, root, "--apply", "--claude-launcher");
    expect(allowReadOf(settingsPath)).toEqual([...userEntries, h.launcher]);
    runEnv(h.env, root, "--remove", "--claude-launcher");
    expect(allowReadOf(settingsPath)).toEqual(userEntries);
    runEnv(h.env, root, "--apply", "--claude-launcher");
    runEnv(h.env, root, "--remove");
    expect(allowReadOf(settingsPath)).toEqual(userEntries);
  });

  it("a plain --apply leaves an existing launcher entry alone", () => {
    const h = claudeHome();
    const { root, settingsPath } = project(enabled);
    runEnv(h.env, root, "--apply", "--claude-launcher");
    const before = fs.readFileSync(settingsPath, "utf8");
    expect(runEnv(h.env, root, "--apply").out.upToDate).toBe(true);
    expect(fs.readFileSync(settingsPath, "utf8")).toBe(before);
  });

  it("the printed apply, remove and decline commands carry the flag only for this opt-in", () => {
    const h = claudeHome();
    const { root } = project(enabled);
    const plain = runEnv(h.env, root).out;
    expect(plain.applyCommand).not.toMatch(/claude-launcher/);
    expect(plain.claudeLauncher.applyCommand).toMatch(/ --apply --claude-launcher$/);
    expect(plain.claudeLauncher.declineCommand).toMatch(/ --dry-run --decline-claude-launcher$/);
    const flagged = runEnv(h.env, root, "--claude-launcher").out;
    expect(flagged.applyCommand).toMatch(/ --apply --claude-launcher$/);
    expect(flagged.removeCommand).toMatch(/ --remove --claude-launcher$/);
  });

  it.skipIf(isRoot)(
    "sandboxed: a PATH folder under HOME the sandbox refuses is the hidden launcher, until a listed entry wins",
    () => {
      const h = claudeHome();
      const { root, settingsPath } = project(enabled);
      const env = { ...h.env, SANDBOX_RUNTIME: "1" };
      fs.chmodSync(h.binDir, 0o000);
      try {
        expect(runEnv(env, root).out.claudeLauncher).toMatchObject({
          launcher: h.launcher,
          hidden: true,
          target: null,
          targetReadable: null,
          underHome: true,
          ask: true,
        });
        // The host's apply (run outside the sandbox) lists it: the sandboxed run now resolves to the listed path.
        fs.writeFileSync(settingsPath, JSON.stringify({ sandbox: { filesystem: { allowRead: [h.launcher] } } }));
        expect(runEnv(env, root).out.claudeLauncher).toMatchObject({
          launcher: h.launcher,
          hidden: false,
          present: true,
          ask: false,
        });
      } finally {
        fs.chmodSync(h.binDir, 0o755);
      }
    }
  );

  it.skipIf(isRoot)(
    "outside the sandbox an unreadable PATH folder is skipped, like command -v: not reported hidden",
    () => {
      const h = claudeHome();
      const { root } = project(enabled);
      fs.chmodSync(h.binDir, 0o000);
      try {
        const cl = runEnv(h.env, root).out.claudeLauncher;
        expect(cl.hidden).toBe(false);
        expect(cl.launcher).not.toBe(h.launcher);
      } finally {
        fs.chmodSync(h.binDir, 0o755);
      }
    }
  );

  describe("decline record", () => {
    it("--decline-claude-launcher writes its record and no settings file; the next run does not ask", () => {
      const h = claudeHome();
      const { root, settingsPath } = project(enabled);
      expect(runEnv(h.env, root, "--claude-launcher").out.claudeLauncher).toMatchObject({ ask: true, declined: false });
      const before = fs.readFileSync(settingsPath, "utf8");
      const rec = runEnv(h.env, root, "--decline-claude-launcher").out.claudeLauncher;
      expect(rec).toMatchObject({ declineRecorded: true, declined: true, ask: false });
      expect(fs.existsSync(recordFile(root))).toBe(true);
      expect(fs.readFileSync(path.join(root, ".claude", "maestro-sandbox", ".gitignore"), "utf8")).toBe("*\n");
      expect(fs.readFileSync(settingsPath, "utf8")).toBe(before);
      expect(runEnv(h.env, root).out.claudeLauncher).toMatchObject({
        ask: false,
        declined: true,
        declineStale: false,
        declineRecorded: false,
      });
    });

    it("--ask-claude-launcher re-asks for one run and leaves the record; the run after it is declined again", () => {
      const h = claudeHome();
      const { root } = project(enabled);
      runEnv(h.env, root, "--decline-claude-launcher");
      expect(runEnv(h.env, root, "--ask-claude-launcher").out.claudeLauncher).toMatchObject({
        ask: true,
        declined: false,
      });
      expect(fs.existsSync(recordFile(root))).toBe(true);
      expect(runEnv(h.env, root).out.claudeLauncher).toMatchObject({ ask: false, declined: true });
    });

    it("an apply with the opt-in adds the entry and clears the record", () => {
      const h = claudeHome();
      const { root, settingsPath } = project(enabled);
      runEnv(h.env, root, "--decline-claude-launcher");
      expect(runEnv(h.env, root, "--apply", "--claude-launcher").code).toBe(0);
      expect(fs.existsSync(recordFile(root))).toBe(false);
      expect(allowReadOf(settingsPath)).toEqual([h.launcher]);
      expect(runEnv(h.env, root).out.claudeLauncher).toMatchObject({ present: true, ask: false, declined: false });
    });

    it("a launcher that moves to another path changes the entry, so it is asked again (declineStale)", () => {
      const h = claudeHome();
      const { root } = project(enabled);
      runEnv(h.env, root, "--decline-claude-launcher");
      const other = path.join(h.home, ".local", "other-bin");
      fs.mkdirSync(other, { recursive: true });
      fs.symlinkSync(h.version, path.join(other, "claude"));
      const moved = { ...h.env, PATH: `${other}${path.delimiter}${h.env.PATH}` };
      expect(runEnv(moved, root).out.claudeLauncher).toMatchObject({
        launcher: path.join(other, "claude"),
        ask: true,
        declined: false,
        declineStale: true,
      });
    });

    it("never asks while the sandbox is off; a recorded decline still holds once it is turned on", () => {
      const h = claudeHome();
      const { root, settingsPath } = project({ sandbox: { enabled: false } });
      expect(runEnv(h.env, root, "--claude-launcher").out.claudeLauncher.ask).toBe(false);
      runEnv(h.env, root, "--decline-claude-launcher");
      fs.writeFileSync(settingsPath, JSON.stringify(enabled));
      expect(runEnv(h.env, root).out.claudeLauncher).toMatchObject({ ask: false, declined: true });
    });
  });

  it("the dry-run verdict: ask is true only with the sandbox known on, the launcher under HOME and the entry missing", () => {
    const h = claudeHome();
    const verdict = (settings: object) => {
      const { root } = project(settings);
      return runEnv(h.env, root).out.claudeLauncher.ask;
    };
    expect(verdict(enabled)).toBe(true);
    expect(verdict({ sandbox: { enabled: false } })).toBe(false);
    expect(verdict({})).toBe(false);
    // A hidden user settings file (sandboxed run, none readable) could set sandbox.enabled: unknown.
    const { root } = project({});
    expect(runEnv({ ...h.env, SANDBOX_RUNTIME: "1" }, root).out.claudeLauncher.ask).toBe(null);
    // The project file decides before a hidden user file does.
    const { root: enabledRoot } = project(enabled);
    expect(runEnv({ ...h.env, SANDBOX_RUNTIME: "1" }, enabledRoot).out.claudeLauncher.ask).toBe(true);
  });
});
