// `437`: the Docker worker's own runtime refresh (scripts/refresh-runtime.mjs in a container). Every fixture is a
// throwaway folder under /tmp/claude-<uid>/ and a throwaway HOME, never the real settings files. The installer is the
// real maestro-install.js; the build and render steps are stubbed to succeed, as in refresh-runtime-script.test.ts.
import { describe, it, expect, afterEach, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { pinnedEnv } from "../helpers/env.js";
import { runScript } from "../helpers/run-script.js";
import { PLUGIN_ROOT, pluginVersion } from "../helpers/protected-copy.js";

// @ts-expect-error plain .mjs script with no type declarations
import {
  refresh,
  refreshSteps,
  containerMode,
  containerCheckoutRefusal,
  conflictedConfigRefusal,
  sharedSettingsDrift,
  HOST_NEEDED_EXIT,
  REFRESH_COMMAND,
} from "../../../../scripts/refresh-runtime.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const SETTINGS_FILES = [".claude/settings.json", ".claude/settings.local.json"];

const dirsToClean: string[] = [];
afterEach(() => {
  for (const d of dirsToClean.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});

function scratch(): string {
  const uidRoot = path.join("/tmp", `claude-${process.getuid?.() ?? 0}`);
  fs.mkdirSync(uidRoot, { recursive: true });
  const base = fs.mkdtempSync(path.join(uidRoot, "maestro-437-"));
  dirsToClean.push(base);
  return base;
}

function envFor(home: string): NodeJS.ProcessEnv {
  const env = pinnedEnv(home);
  delete env.CLAUDE_CONFIG_DIR;
  return env;
}

/** A throwaway HOME whose user settings enable the maestro plugin. */
function makeHome(base: string): string {
  const home = path.join(base, "home");
  fs.mkdirSync(path.join(home, ".claude"), { recursive: true });
  fs.writeFileSync(
    path.join(home, ".claude", "settings.json"),
    JSON.stringify({ enabledPlugins: { "maestro@lichens-test": true } })
  );
  const file = path.join(home, ".claude", "plugins", "installed_plugins.json");
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(
    file,
    JSON.stringify({
      version: 2,
      plugins: { "maestro@lichens-test": [{ scope: "user", installPath: PLUGIN_ROOT, version: pluginVersion() }] },
    })
  );
  return home;
}

const SEED_SETTINGS = {
  permissions: { deny: ["Bash(rm -rf /)"] },
  hooks: {
    PreToolUse: [
      {
        matcher: "Bash",
        hooks: [{ type: "command", command: 'node "$CLAUDE_PROJECT_DIR/.claude/hooks/use-just-commands.mjs"' }],
      },
    ],
  },
};

const git = (cwd: string, env: NodeJS.ProcessEnv, ...args: string[]) =>
  execFileSync("git", args, { cwd, env, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();

/**
 * A checkout with the changes a branch brings: a stale mirror (the changed script), a retired mirror, a
 * STEPS region tampered with (the template), a stale version stamp and an old settings.json. The plugins folder
 * is a link to this repo's plugins, so the installer copies the real runtime.
 */
function seedChecked(dir: string, env: NodeJS.ProcessEnv): void {
  fs.mkdirSync(path.join(dir, ".claude", "scripts"), { recursive: true });
  fs.mkdirSync(path.join(dir, ".claude", "skills", "maestro"), { recursive: true });
  fs.symlinkSync(path.join(ROOT, "plugins"), path.join(dir, "plugins"));
  fs.writeFileSync(path.join(dir, "README.md"), "x\n");
  fs.writeFileSync(path.join(dir, ".claude", "settings.json"), JSON.stringify(SEED_SETTINGS, null, 2));
  fs.writeFileSync(
    path.join(dir, ".claude", "maestro.json"),
    JSON.stringify({ version: 3, runtimeVersion: "0.0.1" }, null, 2) + "\n"
  );
  fs.writeFileSync(path.join(dir, ".claude", "scripts", "maestro-task-status.cjs"), "stale copy\n");
  fs.writeFileSync(path.join(dir, ".claude", "scripts", "bash-validation.sh"), "retired\n");
  const template = fs.readFileSync(path.join(ROOT, "plugins/maestro/templates/maestro/SKILL.md"), "utf8");
  fs.writeFileSync(
    path.join(dir, ".claude", "skills", "maestro", "SKILL.md"),
    template.replace("<!-- Maestro:STEPS:START -->", "<!-- Maestro:STEPS:START -->\nSTALE LINE")
  );
  git(dir, env, "add", "-A");
  git(dir, env, "commit", "-q", "-m", "seed");
}

/** A main checkout holding the seed, and a linked worktree of it: the worker's own checkout. */
function mainAndWorktree(base: string, env: NodeJS.ProcessEnv, name: string): { main: string; wt: string } {
  const main = path.join(base, `main-${name}`);
  fs.mkdirSync(main, { recursive: true });
  git(main, env, "init", "-q");
  seedChecked(main, env);
  const wt = path.join(base, `wt-${name}`);
  git(main, env, "worktree", "add", "-q", "-b", `task-437-${name}`, wt);
  return { main, wt };
}

/** Runs refresh(): the install is the real script; build and render succeed without running. */
function runRefresh(
  root: string,
  env: NodeJS.ProcessEnv
): { status: number; out: string; err: string; calls: string[] } {
  const out: string[] = [];
  const err: string[] = [];
  const calls: string[] = [];
  const outSpy = vi.spyOn(process.stdout, "write").mockImplementation((c: unknown) => (out.push(String(c)), true));
  const errSpy = vi.spyOn(process.stderr, "write").mockImplementation((c: unknown) => (err.push(String(c)), true));
  try {
    const run = (_cmd: string, args: string[], opts: { cwd: string; env: NodeJS.ProcessEnv }) => {
      calls.push(path.basename(args[0]));
      if (path.basename(args[0]) !== "maestro-install.js") return { status: 0 };
      const r = runScript(args as [string, ...string[]], { cwd: opts.cwd, env: opts.env });
      if (r.status !== 0) err.push(r.stderr);
      return { status: r.status };
    };
    const status: number = refresh(root, run, env);
    return { status, out: out.join(""), err: err.join(""), calls };
  } finally {
    outSpy.mockRestore();
    errSpy.mockRestore();
  }
}

const containerEnv = (home: string, worktree: string) => ({
  ...envFor(home),
  MAESTRO_WORKER_RUNTIME: "docker",
  MAESTRO_WORKER_WORKTREE: worktree,
});

/** Every regular file under root (no .git, no symlink), relative path to its bytes, the settings files left out. */
function tree(root: string, rel = "", out = new Map<string, string>()): Map<string, string> {
  for (const e of fs.readdirSync(path.join(root, rel), { withFileTypes: true })) {
    const r = path.join(rel, e.name);
    if (e.name === ".git" || e.isSymbolicLink()) continue;
    if (e.isDirectory()) tree(root, r, out);
    else if (!SETTINGS_FILES.includes(r)) out.set(r, fs.readFileSync(path.join(root, r), "latin1"));
  }
  return out;
}

/** The git exclude file and the hooks folder, which git keeps in the common directory. */
function gitSide(root: string, env: NodeJS.ProcessEnv): Record<string, string> {
  const common = git(root, env, "rev-parse", "--path-format=absolute", "--git-common-dir");
  const snap: Record<string, string> = {};
  const ex = path.join(common, "info", "exclude");
  if (fs.existsSync(ex)) snap["info/exclude"] = fs.readFileSync(ex, "latin1");
  const hooks = path.join(common, "hooks");
  if (fs.existsSync(hooks))
    for (const n of fs.readdirSync(hooks).sort()) snap[`hooks/${n}`] = fs.readFileSync(path.join(hooks, n), "latin1");
  return snap;
}

const bytes = (root: string, rel: string) =>
  fs.existsSync(path.join(root, rel)) ? fs.readFileSync(path.join(root, rel), "latin1") : null;

describe("437: the refresh steps and the container mode switch", () => {
  it("container mode is read from the marker, trimmed and any case, and nothing else", () => {
    expect(containerMode({ MAESTRO_WORKER_RUNTIME: " Docker " })).toBe(true);
    expect(containerMode({ MAESTRO_WORKER_RUNTIME: "host" })).toBe(false);
    expect(containerMode({})).toBe(false);
  });

  it("the host steps are as before; the container steps skip settings in the install and drop the strip", () => {
    const host = refreshSteps(ROOT);
    expect(host[1].args).not.toContain("--skip-settings");
    expect(host[1].stripMaestroHooks).toBe(true);
    const box = refreshSteps(ROOT, true);
    expect(box.map((s: { args: string[] }) => path.basename(s.args[0]))).toEqual([
      "build-plugin-libs.mjs",
      "maestro-install.js",
      "maestro-render-orchestrator.cjs",
    ]);
    expect(box[1].args).toContain("--skip-settings");
    expect(box[1].args).toContain("--checkout-seeds");
    expect(box[1].stripMaestroHooks).toBeUndefined();
    expect(box[1].label).toContain("settings skipped in this container");
  });

  it("the command the messages name is unchanged", () => {
    expect(REFRESH_COMMAND).toBe("pnpm refresh:runtime");
    expect(HOST_NEEDED_EXIT).toBe(2);
  });
});

describe("437: container checkout refusal", () => {
  it("refuses when MAESTRO_WORKER_WORKTREE is unset", () => {
    const base = scratch();
    const home = makeHome(base);
    const env = envFor(home);
    const { wt } = mainAndWorktree(base, env, "unset");
    expect(containerCheckoutRefusal(wt, env)).toContain("MAESTRO_WORKER_WORKTREE is not set");
  });

  it("refuses the main checkout, and a worktree that is not the worker's own; accepts its own linked worktree", () => {
    const base = scratch();
    const home = makeHome(base);
    const env = envFor(home);
    const { main, wt } = mainAndWorktree(base, env, "refuse");
    const other = mainAndWorktree(base, env, "other").wt;
    expect(containerCheckoutRefusal(main, { ...env, MAESTRO_WORKER_WORKTREE: main })).toContain("is a main checkout");
    expect(containerCheckoutRefusal(main, { ...env, MAESTRO_WORKER_WORKTREE: wt })).toContain("not " + main);
    expect(containerCheckoutRefusal(other, { ...env, MAESTRO_WORKER_WORKTREE: wt })).toContain("not " + other);
    expect(containerCheckoutRefusal(wt, { ...env, MAESTRO_WORKER_WORKTREE: wt })).toBeNull();
  });

  it("refuses a folder git cannot read", () => {
    const base = scratch();
    const plain = path.join(base, "plain");
    fs.mkdirSync(plain);
    expect(containerCheckoutRefusal(plain, { MAESTRO_WORKER_WORKTREE: plain })).toContain("git cannot read");
  });

  it("refresh() in container mode runs no step on the main checkout or a foreign worktree", () => {
    const base = scratch();
    const home = makeHome(base);
    const env = envFor(home);
    const { main, wt } = mainAndWorktree(base, env, "steps");
    const onMain = runRefresh(main, containerEnv(home, main));
    expect(onMain.status).toBe(1);
    expect(onMain.calls).toEqual([]);
    expect(onMain.err).toContain("own task worktree");
    const foreign = runRefresh(main, containerEnv(home, wt));
    expect(foreign.status).toBe(1);
    expect(foreign.calls).toEqual([]);
  });
});

describe("437: a maestro.json with conflict markers is refused in both modes", () => {
  const conflicted = '<<<<<<< HEAD\n{"a":1}\n=======\n{"a":2}\n>>>>>>> task-437\n';

  it("names the file, says to resolve it and run the refresh again", () => {
    const base = scratch();
    const root = path.join(base, "root");
    fs.mkdirSync(path.join(root, ".claude"), { recursive: true });
    fs.writeFileSync(path.join(root, ".claude", "maestro.json"), conflicted);
    const msg = conflictedConfigRefusal(root);
    expect(msg).toContain(".claude/maestro.json has merge conflict markers");
    expect(msg).toContain("Resolve it");
    expect(msg).toContain("run pnpm refresh:runtime again");
  });

  it("a clean maestro.json and a missing one are not refused; a bare seven-equals line is", () => {
    const base = scratch();
    const root = path.join(base, "root");
    fs.mkdirSync(path.join(root, ".claude"), { recursive: true });
    expect(conflictedConfigRefusal(root)).toBeNull();
    fs.writeFileSync(path.join(root, ".claude", "maestro.json"), "{}\n");
    expect(conflictedConfigRefusal(root)).toBeNull();
    fs.writeFileSync(path.join(root, ".claude", "maestro.json"), "{\n=======\n}\n");
    expect(conflictedConfigRefusal(root)).not.toBeNull();
  });

  it("host mode and container mode both stop before the first step", () => {
    const base = scratch();
    const home = makeHome(base);
    const { wt } = mainAndWorktree(base, envFor(home), "conflict");
    fs.writeFileSync(path.join(wt, ".claude", "maestro.json"), conflicted);
    const host = runRefresh(wt, envFor(home));
    expect(host.status).toBe(1);
    expect(host.calls).toEqual([]);
    expect(host.err).toContain("Resolve it");
    const box = runRefresh(wt, containerEnv(home, wt));
    expect(box.status).toBe(1);
    expect(box.calls).toEqual([]);
    expect(box.err).toContain("run pnpm refresh:runtime again");
  });
});

describe("437: container mode in a worker's own linked worktree", () => {
  it("leaves both settings files, the git excludes and the git hooks byte-identical, and exits 2 with the exact host line when settings.json would change", () => {
    const base = scratch();
    const home = makeHome(base);
    const { wt } = mainAndWorktree(base, envFor(home), "box");
    const settingsBefore = bytes(wt, ".claude/settings.json");
    const localBefore = bytes(wt, ".claude/settings.local.json");
    const gitBefore = gitSide(wt, envFor(home));
    const r = runRefresh(wt, containerEnv(home, wt));
    expect(r.status).toBe(HOST_NEEDED_EXIT);
    expect(r.out).toContain(`refresh: .claude/settings.json needs the host: the install would change `);
    expect(r.out).toContain(`pnpm --dir ${wt} refresh:runtime`);
    expect(r.out).toContain("settings skipped in this container");
    expect(bytes(wt, ".claude/settings.json")).toBe(settingsBefore);
    expect(bytes(wt, ".claude/settings.local.json")).toBe(localBefore);
    expect(gitSide(wt, envFor(home))).toEqual(gitBefore);
    // The drift names the changed top-level keys and is the same answer when asked directly.
    const drift = sharedSettingsDrift(wt, containerEnv(home, wt));
    expect(drift.differs).toBe(true);
    expect(drift.keys.length).toBeGreaterThan(0);
    // The mirrors and the version stamp were still refreshed.
    expect(bytes(wt, ".claude/scripts/maestro-task-status.cjs")).not.toBe("stale copy\n");
    expect(bytes(wt, ".claude/scripts/bash-validation.sh")).toBeNull();
    expect(bytes(wt, ".claude/maestro.json")).not.toContain("0.0.1");
  }, 60000);

  it("an ordinary change in a fresh worktree exits 0 with no host request once settings.json matches, and re-runs change nothing", () => {
    const base = scratch();
    const home = makeHome(base);
    const { main, wt } = mainAndWorktree(base, envFor(home), "ordinary");
    // The host writes the tracked settings once (its own run, with the hook strip), then the container run has nothing to ask.
    expect(runRefresh(wt, envFor(home)).status).toBe(0);
    expect(sharedSettingsDrift(wt, envFor(home)).differs).toBe(false);
    // An ordinary script change: a mirror that has gone stale again.
    fs.writeFileSync(path.join(wt, ".claude/scripts/maestro-task-status.cjs"), "changed again\n");
    const settingsBefore = bytes(wt, ".claude/settings.json");
    const first = runRefresh(wt, containerEnv(home, wt));
    expect(first.status).toBe(0);
    expect(first.out).toContain("no host run needed");
    expect(first.out).not.toContain("needs the host");
    expect(bytes(wt, ".claude/settings.json")).toBe(settingsBefore);
    const once = tree(wt);
    expect(runRefresh(wt, containerEnv(home, wt)).status).toBe(0);
    expect(tree(wt)).toEqual(once);
    expect(main).not.toBe(wt);
  }, 60000);

  it("passes when settings.local.json cannot be replaced (a directory in its place)", () => {
    const base = scratch();
    const home = makeHome(base);
    const { wt } = mainAndWorktree(base, envFor(home), "locked");
    fs.mkdirSync(path.join(wt, ".claude", "settings.local.json"));
    fs.writeFileSync(path.join(wt, ".claude", "settings.local.json", "keep"), "x");
    const r = runRefresh(wt, containerEnv(home, wt));
    expect([0, HOST_NEEDED_EXIT]).toContain(r.status);
    expect(r.err).not.toMatch(/settings\.local/);
    expect(fs.readFileSync(path.join(wt, ".claude", "settings.local.json", "keep"), "utf8")).toBe("x");
  }, 60000);
});

describe("437: the tracked files of a container run match a host run on the same checkout", () => {
  it("identical except the settings files, tracked ignore files included", () => {
    const base = scratch();
    const home = makeHome(base);
    const env = envFor(home);
    const { wt: box } = mainAndWorktree(base, env, "cmp-box");
    const host = path.join(base, "host");
    fs.mkdirSync(host);
    git(host, env, "init", "-q");
    seedChecked(host, env);
    // Both start from the same seed. The host run writes the settings too; the container run must not.
    const h = runRefresh(host, envFor(home));
    expect(h.status).toBe(0);
    const c = runRefresh(box, containerEnv(home, box));
    expect([0, HOST_NEEDED_EXIT]).toContain(c.status);
    const hostTree = tree(host);
    const boxTree = tree(box);
    expect([...boxTree.keys()].sort()).toEqual([...hostTree.keys()].sort());
    const differing = [...hostTree.keys()].filter((k) => hostTree.get(k) !== boxTree.get(k));
    expect(differing).toEqual([]);
    // The refresh did write the checkout's mirrors, seeds and stamp (not an empty run).
    expect(hostTree.get(".claude/scripts/maestro-task-status.cjs")).not.toBe("stale copy\n");
    expect(hostTree.has(".claude/scripts/bash-validation.sh")).toBe(false);
  }, 90000);
});

describe("437: host mode and the installer's other callers are unchanged", () => {
  it("the installer without the flag still writes the settings and the secret-scan summary", () => {
    const base = scratch();
    const home = makeHome(base);
    const { wt } = mainAndWorktree(base, envFor(home), "installer");
    const r = runScript(
      [path.join(ROOT, "plugins/maestro/scripts/maestro-install.js"), wt, "--checkout-seeds"] as [string, ...string[]],
      {
        cwd: wt,
        env: envFor(home),
      }
    );
    expect(r.status).toBe(0);
    const last = r.stdout
      .trim()
      .split("\n")
      .filter((l: string) => l.startsWith("{"))
      .pop();
    expect(last).toBeDefined();
    const summary = JSON.parse(last!);
    expect(summary.settingsSkipped).toBe(false);
    expect(summary.secretScan).not.toBeNull();
    expect(bytes(wt, ".claude/settings.json")).not.toBe(JSON.stringify(SEED_SETTINGS, null, 2));
  }, 60000);

  it("with --skip-settings: settingsSkipped, no secret scan, settings bytes untouched, mirrors and the version stamp still written", () => {
    const base = scratch();
    const home = makeHome(base);
    const { wt } = mainAndWorktree(base, envFor(home), "skipflag");
    const settingsBefore = bytes(wt, ".claude/settings.json");
    const localBefore = bytes(wt, ".claude/settings.local.json");
    const gitBefore = gitSide(wt, envFor(home));
    const r = runScript(
      [path.join(ROOT, "plugins/maestro/scripts/maestro-install.js"), wt, "--checkout-seeds", "--skip-settings"] as [
        string,
        ...string[],
      ],
      {
        cwd: wt,
        env: envFor(home),
      }
    );
    expect(r.status).toBe(0);
    const last = r.stdout
      .trim()
      .split("\n")
      .filter((l: string) => l.startsWith("{"))
      .pop();
    const summary = JSON.parse(last!);
    expect(summary.settingsSkipped).toBe(true);
    expect(summary.secretScan).toBeNull();
    expect(bytes(wt, ".claude/settings.json")).toBe(settingsBefore);
    expect(bytes(wt, ".claude/settings.local.json")).toBe(localBefore);
    expect(gitSide(wt, envFor(home))).toEqual(gitBefore);
    expect(bytes(wt, ".claude/scripts/maestro-task-status.cjs")).not.toBe("stale copy\n");
    expect(bytes(wt, ".claude/maestro.json")).not.toContain("0.0.1");
  }, 60000);
});
