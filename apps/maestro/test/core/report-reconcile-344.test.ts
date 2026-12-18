// `344`: /maestro-update in a sandboxed session. The report reconcile CLI prints a short summary (`list`), one copy's
// texts on request (`show`), applies every approved merge in one run (`apply --manifest`), reads merged texts only
// from inside the project, and turns an unopenable report store into one line naming the exact command. Every script
// the update flow runs with an absolute project folder works from a shell whose folder was deleted. The
// `report-reconcile` sandbox exclusion is written like every other pinned entry.

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync, spawnSync } from "node:child_process";

import { readAgentReportDefault, writeAgentReportDefault } from "../../src/core/report-defaults.js";
import { syncProjectReports } from "../../src/core/report-sync.js";
import { writeConfig } from "../../src/core/config.js";
import {
  EXCLUDED_IDS,
  PINNED_COMMANDS_MIN_VERSION,
  excludedCommands,
  isOursAbsoluteExcluded,
} from "../../src/core/protected-plugin.js";
import { defaultish } from "./fixtures/configs.js";
import { runScript } from "../helpers/run-script.js";
import { pinnedEnv } from "../helpers/env.js";
import { compareRuntimeVersions } from "../../src/core/runtime-version.js";
import { PLUGIN_ROOT, pluginVersion, recordInstalledPlugin } from "../helpers/protected-copy.js";

vi.setConfig({ testTimeout: 30_000 });

const SCRIPTS = path.resolve(__dirname, "../../../../plugins/maestro/scripts");
const CLI = path.join(SCRIPTS, "maestro-report-reconcile.cjs");
const AGENTS = ["backend", "test", "scribe"] as const;

let dir: string;
let root: string;
let home: string;
let dbPath: string;
let env: NodeJS.ProcessEnv;

const reportFile = (agent: string) => path.join(root, ".claude", "reports", `${agent}.md`);
const scratch = (name: string) => path.join(root, ".claude", "logs", "report-reconcile", name);

/** Three copies synced, edited by hand, then their defaults move on. Returns each newest default. */
function threeEditedCopies(): Record<string, string> {
  syncProjectReports(root, dbPath);
  const next: Record<string, string> = {};
  for (const agent of AGENTS) {
    fs.appendFileSync(reportFile(agent), `\nPROJECT RULE for ${agent}.\n`);
    next[agent] = readAgentReportDefault(agent, dbPath)!.content + "\nNEW DEFAULT RULE.\n";
    writeAgentReportDefault(agent, next[agent], dbPath);
  }
  return next;
}

function writeScratch(name: string, text: string): string {
  const file = scratch(name);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
  return file;
}

type Summary = { agent: string; hash: string; defaultAdvanced: boolean };
const list = () => {
  const r = runScript([CLI, "list"], { cwd: root, env });
  expect(r.status, r.stderr).toBe(0);
  return { raw: r.stdout, copies: (JSON.parse(r.stdout) as { copies: Summary[] }).copies };
};

beforeEach(() => {
  dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "rr344-")));
  root = path.join(dir, "project");
  home = path.join(dir, "home");
  fs.mkdirSync(path.join(root, ".claude"), { recursive: true });
  fs.mkdirSync(path.join(home, ".claude"), { recursive: true });
  writeConfig(root, defaultish);
  execFileSync("git", ["init", "-q", root]);
  dbPath = path.join(home, ".claude", "maestro-report-defaults.sqlite");
  env = pinnedEnv(home, { CLAUDE_PROJECT_DIR: root });
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

describe("list and show (344)", () => {
  it("list prints one short summary per copy, under 30 KB for three edited copies; --full keeps every text", () => {
    threeEditedCopies();
    const { raw, copies } = list();
    expect(raw.length).toBeLessThan(30_000);
    expect(copies.map((c) => c.agent).sort()).toEqual([...AGENTS].sort());
    for (const c of copies) {
      expect(Object.keys(c).sort()).toEqual(
        [
          "agent",
          "reportId",
          "path",
          "defaultVersion",
          "defaultAdvanced",
          "hash",
          "baseKnown",
          "linesAdded",
          "linesRemoved",
        ].sort()
      );
      expect(c).toMatchObject({ defaultAdvanced: true, baseKnown: true, linesAdded: 1, linesRemoved: 1 });
    }
    const full = runScript([CLI, "list", "--full"], { cwd: root, env });
    expect(full.status).toBe(0);
    const fullCopies = (JSON.parse(full.stdout) as { copies: Record<string, unknown>[] }).copies;
    expect(fullCopies[0]).toHaveProperty("defaultText");
    expect(fullCopies[0]).toHaveProperty("diffText");
  });

  it("show <agent> prints that copy's defaultText, baseBody and diffText, without the diff line objects", () => {
    const next = threeEditedCopies();
    const r = runScript([CLI, "show", "backend"], { cwd: root, env });
    expect(r.status, r.stderr).toBe(0);
    const shown = JSON.parse(r.stdout) as Record<string, unknown>;
    expect(shown.defaultText).toBe(next.backend);
    expect(typeof shown.baseBody).toBe("string");
    expect(shown.diffText).toContain("PROJECT RULE for backend.");
    expect(shown).not.toHaveProperty("diff");
  });

  it("show of an agent with no stale-customized copy is one line of JSON and exit 1", () => {
    threeEditedCopies();
    const r = runScript([CLI, "show", "reviewer"], { cwd: root, env });
    expect(r.status).toBe(1);
    expect(r.stdout.trim().split("\n")).toHaveLength(1);
    expect(JSON.parse(r.stdout)).toMatchObject({ ok: false });
  });
});

describe("apply --manifest (344)", () => {
  function manifestFor(next: Record<string, string>, hashes: Record<string, string>): string {
    const merges = AGENTS.map((agent) => ({
      agent,
      file: path.relative(root, writeScratch(`${agent}.md`, next[agent] + `\nPROJECT RULE for ${agent}.\n`)),
      hash: hashes[agent],
    }));
    return writeScratch("manifest.json", JSON.stringify({ merges }));
  }

  it("applies every approved merge in one run; the next list is empty", () => {
    const next = threeEditedCopies();
    const hashes = Object.fromEntries(list().copies.map((c) => [c.agent, c.hash]));
    const manifest = manifestFor(next, hashes);
    const r = runScript([CLI, "apply", "--manifest", path.relative(root, manifest)], { cwd: root, env });
    expect(r.status, r.stdout + r.stderr).toBe(0);
    const out = JSON.parse(r.stdout) as { ok: boolean; results: { ok: boolean; agent: string }[] };
    expect(out.ok).toBe(true);
    expect(out.results.map((x) => [x.agent, x.ok])).toEqual(AGENTS.map((a) => [a, true]));
    for (const agent of AGENTS)
      expect(fs.readFileSync(reportFile(agent), "utf8")).toBe(next[agent] + `\nPROJECT RULE for ${agent}.\n`);
    expect(list().copies).toEqual([]);
  });

  it("a copy that changed since list is refused alone: the others are applied, exit 1", () => {
    const next = threeEditedCopies();
    const hashes = Object.fromEntries(list().copies.map((c) => [c.agent, c.hash]));
    const before = fs.readFileSync(reportFile("test"), "utf8");
    const manifest = manifestFor(next, { ...hashes, test: "0" });
    const r = runScript([CLI, "apply", "--manifest", manifest], { cwd: root, env });
    expect(r.status).toBe(1);
    const out = JSON.parse(r.stdout) as { ok: boolean; results: { ok: boolean; agent: string; refused?: string }[] };
    expect(out.ok).toBe(false);
    expect(out.results.find((x) => x.agent === "test")).toMatchObject({ ok: false, refused: expect.any(String) });
    expect(fs.readFileSync(reportFile("test"), "utf8")).toBe(before);
    expect(fs.readFileSync(reportFile("backend"), "utf8")).toBe(next.backend + "\nPROJECT RULE for backend.\n");
  });

  it("reads only inside the project: a file outside it, through a link or with a second link refuses, writing nothing", () => {
    const next = threeEditedCopies();
    const hash = list().copies.find((c) => c.agent === "backend")!.hash;
    const before = fs.readFileSync(reportFile("backend"), "utf8");
    const outside = path.join(dir, "outside.md");
    fs.writeFileSync(outside, next.backend);
    const linked = scratch("linked.md");
    fs.mkdirSync(path.dirname(linked), { recursive: true });
    fs.symlinkSync(outside, linked);
    const hard = scratch("hard.md");
    fs.linkSync(outside, hard);
    const outsideManifest = path.join(dir, "manifest.json");
    fs.writeFileSync(outsideManifest, JSON.stringify({ merges: [{ agent: "backend", file: "x.md", hash }] }));

    const cases: string[][] = [
      ["apply", "--manifest", outsideManifest],
      ["apply", "--agent", "backend", "--file", outside, "--expect-hash", hash],
      ["apply", "--agent", "backend", "--file", linked, "--expect-hash", hash],
      ["apply", "--agent", "backend", "--file", hard, "--expect-hash", hash],
      [
        "apply",
        "--manifest",
        writeScratch("m2.json", JSON.stringify({ merges: [{ agent: "backend", file: linked, hash }] })),
      ],
    ];
    for (const args of cases) {
      const r = runScript([CLI, ...args], { cwd: root, env });
      expect(r.status, args.join(" ")).toBe(1);
      expect(JSON.parse(r.stdout)).toMatchObject({ ok: false, refused: expect.any(String) });
    }
    expect(fs.readFileSync(reportFile("backend"), "utf8")).toBe(before);
  });
});

describe("apply's write targets (344): the exclusion runs outside the sandbox", () => {
  // Each case links a write target to a file standing in for a protected one (.claude/settings.json), then
  // asks apply for a valid merge: it must refuse and write nothing, neither the copy, maestro.json nor the target.
  const cfgFile = () => path.join(root, ".claude", "maestro.json");
  const protectedFile = () => path.join(root, ".claude", "settings.json");

  type Case = { name: string; arrange: () => void };
  const cases: Case[] = [
    {
      name: "maestro.json is a symlink to a protected file",
      arrange: () => {
        fs.writeFileSync(protectedFile(), fs.readFileSync(cfgFile()));
        fs.rmSync(cfgFile());
        fs.symlinkSync(protectedFile(), cfgFile());
      },
    },
    {
      name: "maestro.json has a second hard link (a protected file)",
      arrange: () => {
        fs.rmSync(protectedFile(), { force: true });
        fs.linkSync(cfgFile(), protectedFile());
      },
    },
    {
      name: "the report copy has a second hard link (a protected file)",
      arrange: () => {
        fs.rmSync(protectedFile(), { force: true });
        fs.linkSync(reportFile("backend"), protectedFile());
      },
    },
    {
      name: "the report copy is a symlink to a protected file",
      arrange: () => {
        fs.writeFileSync(protectedFile(), fs.readFileSync(reportFile("backend")));
        fs.rmSync(reportFile("backend"));
        fs.symlinkSync(protectedFile(), reportFile("backend"));
      },
    },
  ];

  it.each(cases)("refuses, writing nothing, when $name", ({ arrange }) => {
    const next = threeEditedCopies();
    const hash = list().copies.find((c) => c.agent === "backend")!.hash;
    arrange();
    const before = {
      copy: fs.readFileSync(reportFile("backend"), "utf8"),
      cfg: fs.readFileSync(cfgFile(), "utf8"),
      prot: fs.readFileSync(protectedFile(), "utf8"),
    };
    const merged = writeScratch("backend.md", next.backend + "\nPROJECT RULE for backend.\n");
    for (const args of [
      ["apply", "--agent", "backend", "--file", merged, "--expect-hash", hash],
      [
        "apply",
        "--manifest",
        writeScratch("manifest.json", JSON.stringify({ merges: [{ agent: "backend", file: merged, hash }] })),
      ],
    ]) {
      const r = runScript([CLI, ...args], { cwd: root, env });
      expect(r.status, args[1]).toBe(1);
      const out = JSON.parse(r.stdout) as { ok: boolean; refused?: string; results?: { refused?: string }[] };
      expect(out.ok).toBe(false);
      expect(out.refused ?? out.results?.[0]?.refused).toMatch(/is a link|second hard link|not a regular file/);
    }
    expect(fs.readFileSync(reportFile("backend"), "utf8")).toBe(before.copy);
    expect(fs.readFileSync(cfgFile(), "utf8")).toBe(before.cfg);
    expect(fs.readFileSync(protectedFile(), "utf8")).toBe(before.prot);
  });
});

describe("an unopenable report store (344)", () => {
  it("is one line of JSON naming the exact command to run instead, never a stack trace", () => {
    threeEditedCopies();
    // A folder where the store file should be: the open fails as a hidden store does under the sandbox.
    const hidden = path.join(dir, "hidden-home");
    fs.mkdirSync(path.join(hidden, ".claude", "maestro-report-defaults.sqlite"), { recursive: true });
    const henv = pinnedEnv(hidden, { CLAUDE_PROJECT_DIR: root });
    writeScratch("backend.md", "merged\n");
    const manifest = writeScratch(
      "manifest.json",
      JSON.stringify({ merges: [{ agent: "backend", file: ".claude/logs/report-reconcile/backend.md", hash: "h" }] })
    );
    for (const [args, tail] of [
      [["list"], "list"],
      [["show", "backend"], "show backend"],
      [["apply", "--manifest", path.relative(root, manifest)], `apply --manifest ${manifest}`],
    ] as const) {
      const r = runScript([CLI, ...args], { cwd: root, env: henv });
      expect(r.status).toBe(1);
      expect(r.stdout.trim().split("\n")).toHaveLength(1);
      expect(r.stderr).not.toMatch(/\n\s+at /);
      const out = JSON.parse(r.stdout) as { ok: boolean; refused: string; run: string };
      expect(out.refused).toMatch(/could not be opened/);
      expect(out.run).toBe(
        `! node ${path.join(root, ".claude", "scripts", "maestro-report-reconcile.cjs")} --project ${root} ${tail}`
      );
    }
  });
});

describe("the report-reconcile exclusion (344)", () => {
  it("is written like the other pinned entries, names the installed copy, and the floor is the version that ships it", () => {
    recordInstalledPlugin(home);
    fs.writeFileSync(
      path.join(home, ".claude", "settings.json"),
      JSON.stringify({ enabledPlugins: { "maestro@lichens-test": true } })
    );
    expect(EXCLUDED_IDS).toContain("report-reconcile");
    // the floor is the version that first shipped the pinned commands: never newer than the plugin
    expect(compareRuntimeVersions(pluginVersion(), PINNED_COMMANDS_MIN_VERSION)).not.toBe("older");
    const res = excludedCommands(root, {
      env: { HOME: home, CLAUDE_CONFIG_DIR: path.join(home, ".claude"), SANDBOX_RUNTIME: "0" },
    });
    const entry = res.entries.find((e) => e.id === "report-reconcile");
    expect(entry?.value).toBe(
      `node ${path.join(fs.realpathSync(PLUGIN_ROOT), "scripts", "maestro-report-reconcile.cjs")} --project ${root} *`
    );
    expect(isOursAbsoluteExcluded(entry?.value)).toBe(true);
  });
});

describe("a shell whose folder was deleted (344)", () => {
  /** Runs `node <args>` from a folder removed just before, as a `!` shell left in a deleted worktree does. */
  function fromDeletedCwd(args: string[]) {
    const gone = fs.mkdtempSync(path.join(dir, "gone-"));
    return spawnSync("sh", ["-c", 'cd "$1" && rmdir "$1" && shift && exec node "$@"', "sh", gone, ...args], {
      env: pinnedEnv(home),
      encoding: "utf8",
    });
  }

  it("every script the update flow runs with an absolute project folder works without a cwd", () => {
    threeEditedCopies();
    const install = fromDeletedCwd([path.join(SCRIPTS, "maestro-install.js"), root]);
    expect(install.status, install.stdout + install.stderr).toBe(0);
    const runs: string[][] = [
      [path.join(SCRIPTS, "maestro-sandbox-allow.cjs"), root],
      [path.join(SCRIPTS, "maestro-render-orchestrator.cjs"), root],
      [path.join(SCRIPTS, "maestro-agent-forks.cjs"), "--project", root, "list"],
      [CLI, "--project", root, "list"],
      [path.join(SCRIPTS, "maestro-stale-refs.cjs"), root],
      [path.join(SCRIPTS, "maestro-workflow-drift.cjs"), root],
    ];
    for (const args of runs) {
      const r = fromDeletedCwd(args);
      expect(r.stdout + r.stderr, path.basename(args[0]!)).not.toMatch(/uv_cwd|ENOENT/);
      expect(r.status, `${path.basename(args[0]!)}: ${r.stdout}${r.stderr}`).toBe(0);
    }
    const listed = fromDeletedCwd([CLI, "--project", root, "list"]);
    expect((JSON.parse(listed.stdout) as { copies: unknown[] }).copies).toHaveLength(3);
  });
});

describe("apply's write targets (344): paths and links the cases above do not reach", () => {
  const cfgFile = () => path.join(root, ".claude", "maestro.json");

  it("refuses, writing nothing, when the reports folder on the copy's path is a symlink to a folder outside the project", () => {
    const next = threeEditedCopies();
    const hash = list().copies.find((c) => c.agent === "backend")!.hash;
    const reportsDir = path.join(root, ".claude", "reports");
    const elsewhere = path.join(dir, "elsewhere-reports");
    fs.mkdirSync(elsewhere, { recursive: true });
    fs.cpSync(reportsDir, elsewhere, { recursive: true });
    fs.rmSync(reportsDir, { recursive: true, force: true });
    fs.symlinkSync(elsewhere, reportsDir);
    const before = {
      copy: fs.readFileSync(path.join(elsewhere, "backend.md"), "utf8"),
      cfg: fs.readFileSync(cfgFile(), "utf8"),
    };
    const merged = writeScratch("backend.md", next.backend + "\nPROJECT RULE for backend.\n");
    const r = runScript([CLI, "apply", "--agent", "backend", "--file", merged, "--expect-hash", hash], {
      cwd: root,
      env,
    });
    expect(r.status).toBe(1);
    expect(JSON.parse(r.stdout)).toMatchObject({ ok: false, refused: expect.stringMatching(/is a link/) });
    expect(fs.readFileSync(path.join(elsewhere, "backend.md"), "utf8")).toBe(before.copy);
    expect(fs.readFileSync(cfgFile(), "utf8")).toBe(before.cfg);
  });

  it("refuses, writing nothing, when the report copy is hard-linked to another file inside the project", () => {
    const next = threeEditedCopies();
    const hash = list().copies.find((c) => c.agent === "backend")!.hash;
    const sibling = scratch("sibling.md");
    fs.mkdirSync(path.dirname(sibling), { recursive: true });
    fs.rmSync(sibling, { force: true });
    fs.linkSync(reportFile("backend"), sibling);
    const before = { copy: fs.readFileSync(reportFile("backend"), "utf8"), sib: fs.readFileSync(sibling, "utf8") };
    const merged = writeScratch("backend.md", next.backend + "\nPROJECT RULE for backend.\n");
    const r = runScript([CLI, "apply", "--agent", "backend", "--file", merged, "--expect-hash", hash], {
      cwd: root,
      env,
    });
    expect(r.status).toBe(1);
    expect(JSON.parse(r.stdout)).toMatchObject({ ok: false, refused: expect.stringMatching(/second hard link/) });
    expect(fs.readFileSync(reportFile("backend"), "utf8")).toBe(before.copy);
    expect(fs.readFileSync(sibling, "utf8")).toBe(before.sib);
  });

  it("refuses, writing nothing, when maestro.json is not a regular file (a folder in its place)", () => {
    const next = threeEditedCopies();
    const hash = list().copies.find((c) => c.agent === "backend")!.hash;
    const before = fs.readFileSync(reportFile("backend"), "utf8");
    fs.rmSync(cfgFile());
    fs.mkdirSync(cfgFile());
    try {
      const merged = writeScratch("backend.md", next.backend + "\nPROJECT RULE for backend.\n");
      const r = runScript([CLI, "apply", "--agent", "backend", "--file", merged, "--expect-hash", hash], {
        cwd: root,
        env,
      });
      expect(r.status).toBe(1);
      expect(JSON.parse(r.stdout)).toMatchObject({ ok: false, refused: expect.any(String) });
      expect(fs.readFileSync(reportFile("backend"), "utf8")).toBe(before);
      expect(fs.statSync(cfgFile()).isDirectory()).toBe(true);
    } finally {
      fs.rmSync(cfgFile(), { recursive: true, force: true });
    }
  });
});
