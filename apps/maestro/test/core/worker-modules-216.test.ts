// `216`: a Docker worker runs the project's full verification. Its container-only node_modules sit over
// every <package>/node_modules of the task worktree (so the host's macOS modules in the same folder are
// neither read nor written), a named volume holds the pnpm store, and an install step fills them before
// claude starts. Pure functions in the worker-runtime test style, plus one real-Docker check that skips
// when docker is absent.

import { describe, it, expect, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

import {
  CONTAINER_PNPM_STORE,
  dockerfileFor,
  imageTagInputs,
  installCommandFor,
  moduleFolderName,
  moduleMounts,
  pnpmStoreVolumeName,
  removeWorkerModules,
  workerInstallArgs,
  workerMounts,
  workerModulesDir,
  workerPrepareArgs,
  workerRunArgs,
  workspaceModuleDirs,
  worktreePackageManager,
  detectToolchain,
  EMPTY_TOOLCHAIN,
  JUST_NPM_PACKAGE,
  type ImageSpec,
} from "../../src/core/worker-runtime.js";

const repo = "/home/u/gits/proj";
const wt = "/home/u/gits/proj-task-216";
const hostDir = "/home/u/.cache/maestro/worker-modules/proj-abc/w1";

const tmps: string[] = [];
afterEach(() => {
  for (const d of tmps.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});
function tmp(): string {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "worker-modules-"));
  tmps.push(d);
  return d;
}
function put(root: string, rel: string, text: string): void {
  fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
  fs.writeFileSync(path.join(root, rel), text);
}

/** `261`: an exact `rust-just@X.Y.Z` pin whose minor is 46 or later (the floor the justfile needs). */
function isAcceptedJustPin(spec: string): boolean {
  const m = /^rust-just@(\d+)\.(\d+)\.(\d+)$/.exec(spec);
  return m !== null && (Number(m[1]) > 1 || (Number(m[1]) === 1 && Number(m[2]) >= 46));
}

describe("which folders get their own node_modules (216)", () => {
  it("is the root plus every pnpm workspace package, with globs and a ! pattern", () => {
    const root = tmp();
    put(root, "package.json", "{}");
    put(root, "pnpm-workspace.yaml", "packages:\n  - 'apps/*'\n  - packages/*\n  - '!packages/skip'\n# trailing\n");
    put(root, "apps/maestro/package.json", "{}");
    put(root, "apps/docs-only/readme.md", "no package.json, so no node_modules");
    put(root, "packages/ui/package.json", "{}");
    put(root, "packages/skip/package.json", "{}");
    put(root, "packages/ui/node_modules/x/package.json", "{}");
    expect(workspaceModuleDirs(root)).toEqual(
      [".", "apps/maestro", "packages/skip", "packages/ui"].filter((d) => d !== "packages/skip")
    );
  });

  it("reads package.json workspaces (array and object forms) when there is no pnpm-workspace.yaml", () => {
    const a = tmp();
    put(a, "package.json", JSON.stringify({ workspaces: ["pkgs/*"] }));
    put(a, "pkgs/one/package.json", "{}");
    expect(workspaceModuleDirs(a)).toEqual([".", "pkgs/one"]);
    const b = tmp();
    put(b, "package.json", JSON.stringify({ workspaces: { packages: ["libs/**"] } }));
    put(b, "libs/x/y/package.json", "{}");
    expect(workspaceModuleDirs(b)).toEqual([".", "libs/x/y"]);
  });

  it("a single-package project has only the root, and a folder with no package.json has none", () => {
    const a = tmp();
    put(a, "package.json", "{}");
    expect(workspaceModuleDirs(a)).toEqual(["."]);
    expect(workspaceModuleDirs(tmp())).toEqual([]);
  });

  it("names the package manager from package.json, else the lockfile", () => {
    const a = tmp();
    put(a, "package.json", JSON.stringify({ packageManager: "pnpm@12.10.1+sha1.x" }));
    expect(worktreePackageManager(a)).toBe("pnpm");
    const b = tmp();
    put(b, "package.json", "{}");
    put(b, "yarn.lock", "");
    expect(worktreePackageManager(b)).toBe("yarn");
    const c = tmp();
    put(c, "package.json", "{}");
    expect(worktreePackageManager(c)).toBeNull();
  });
});

describe("the container-only mounts (216)", () => {
  const input = {
    worktreeAdmin: path.join(repo, ".git/worktrees/task-216"),
    repoRoot: repo,
    worktreePath: wt,
    filteredSettingsLocal: null,
    exists: () => true,
  };

  it("lays one writable mount over each <package>/node_modules, host folders named by package", () => {
    const m = moduleMounts(wt, hostDir, [".", "apps/maestro", "packages/ui"]);
    expect(m).toEqual([
      { source: path.join(hostDir, "root"), target: path.join(wt, "node_modules"), readonly: false },
      {
        source: path.join(hostDir, "apps__maestro"),
        target: path.join(wt, "apps/maestro/node_modules"),
        readonly: false,
      },
      {
        source: path.join(hostDir, "packages__ui"),
        target: path.join(wt, "packages/ui/node_modules"),
        readonly: false,
      },
    ]);
    expect(moduleFolderName(".")).toBe("root");
  });

  it("puts them after the worktree mount, so a later mount wins over the host's own node_modules", () => {
    const m = workerMounts({ ...input, modules: { hostDir, dirs: [".", "apps/maestro"] }, pnpmStoreVolume: "vol" });
    const at = (t: string) => m.findIndex((x) => x.target === t);
    expect(at(wt)).toBeGreaterThanOrEqual(0);
    expect(at(path.join(wt, "node_modules"))).toBeGreaterThan(at(wt));
    expect(at(path.join(wt, "apps/maestro/node_modules"))).toBeGreaterThan(at(wt));
    expect(m.find((x) => x.target === CONTAINER_PNPM_STORE)).toEqual({
      source: "vol",
      target: CONTAINER_PNPM_STORE,
      readonly: false,
    });
  });

  it("changes nothing without modules, or without a worktree path", () => {
    const plain = workerMounts(input);
    expect(workerMounts({ ...input, modules: null, pnpmStoreVolume: null })).toEqual(plain);
    expect(workerMounts({ ...input, worktreePath: null, modules: { hostDir, dirs: ["."] } })).toEqual(
      workerMounts({ ...input, worktreePath: null })
    );
  });

  it("never mounts the host's own node_modules or the host store path", () => {
    const m = workerMounts({ ...input, modules: { hostDir, dirs: ["."] }, pnpmStoreVolume: "vol" });
    expect(m.some((x) => x.source === path.join(wt, "node_modules"))).toBe(false);
    for (const x of m.filter((y) => y.target.endsWith("node_modules"))) expect(x.source.startsWith(hostDir)).toBe(true);
  });

  it("the worker's docker run points pnpm at the shared store when it is mounted", () => {
    const mounts = workerMounts({ ...input, modules: { hostDir, dirs: ["."] }, pnpmStoreVolume: "vol" });
    const base = { tag: "t", name: "w1", taskRel: ".claude/maestro-tasks/216-x.md", repoRoot: repo };
    const on = workerRunArgs({ ...base, mounts });
    expect(on).toContain(`npm_config_store_dir=${CONTAINER_PNPM_STORE}`);
    expect(on).toContain(`vol:${CONTAINER_PNPM_STORE}`);
    expect(workerRunArgs({ ...base, mounts: workerMounts(input) }).join(" ")).not.toContain("npm_config_store_dir");
  });
});

describe("the prepare and install steps (216)", () => {
  const mounts = workerMounts({
    repoRoot: repo,
    worktreePath: wt,
    filteredSettingsLocal: null,
    exists: () => false,
    modules: { hostDir, dirs: ["."] },
    pnpmStoreVolume: "vol",
  });

  it("the install is reproducible from the lockfile, with the shared store", () => {
    expect(installCommandFor("pnpm")).toEqual([
      "pnpm",
      "install",
      "--frozen-lockfile",
      "--config.confirmModulesPurge=false",
      "--store-dir",
      CONTAINER_PNPM_STORE,
    ]);
    expect(installCommandFor("npm")).toEqual(["npm", "ci"]);
    expect(installCommandFor("yarn")).toEqual(["yarn", "install", "--frozen-lockfile"]);
    expect(installCommandFor(null)).toBeNull();
  });

  it("the install runs in the worktree with the same mounts, CI on, no token, removed afterwards", () => {
    const args = workerInstallArgs({
      tag: "img",
      name: "w1",
      worktreePath: wt,
      mounts,
      command: installCommandFor("pnpm")!,
    });
    expect(args.slice(0, 5)).toEqual(["run", "--rm", "--init", "--name", "maestro-worker-w1-install"]);
    expect(args).toContain("CI=true");
    expect(args).toContain("MAESTRO_WORKER_RUNTIME=docker");
    expect(args).not.toContain("CLAUDE_CODE_OAUTH_TOKEN");
    expect(args).toContain(`${path.join(hostDir, "root")}:${path.join(wt, "node_modules")}`);
    expect(args).toContain(`vol:${CONTAINER_PNPM_STORE}`);
    const w = args.indexOf("-w");
    expect(args.slice(w, w + 4)).toEqual(["-w", wt, "img", "pnpm"]);
  });

  it("the prepare step makes the worktree BEFORE any node_modules mount exists", () => {
    const plain = workerMounts({ repoRoot: repo, worktreePath: wt, filteredSettingsLocal: null, exists: () => false });
    const args = workerPrepareArgs({
      tag: "img",
      name: "w1",
      filename: "216-x.md",
      repoRoot: repo,
      mounts: plain,
      baseCommit: "abc123",
    });
    expect(args).toContain("MAESTRO_WORKER_RUNTIME=docker");
    expect(args).toContain("MAESTRO_WORKER_BASE=abc123");
    expect(args).toContain("MAESTRO_WORKER_INSTALL_FOLLOWS=1"); // 220
    expect(args.some((a) => a.includes("node_modules"))).toBe(false);
    expect(args.slice(-5)).toEqual([
      "img",
      "node",
      ".claude/scripts/maestro-task-status.cjs",
      "worker-worktree",
      "216-x.md",
    ]);
  });
});

describe("the store, the worker folders and the image (216)", () => {
  it("one store volume per project, and a per-worker folder that finishing the worker removes", () => {
    expect(pnpmStoreVolumeName("/a/proj")).toBe(pnpmStoreVolumeName("/a/proj"));
    expect(pnpmStoreVolumeName("/a/proj")).not.toBe(pnpmStoreVolumeName("/b/proj"));
    const home = tmp();
    const dir = workerModulesDir(home, repo, "w1");
    expect(dir.startsWith(home)).toBe(true);
    expect(workerModulesDir(home, repo, "w2")).not.toBe(dir);
    fs.mkdirSync(path.join(dir, "root"), { recursive: true });
    expect(removeWorkerModules(home, repo, "w1")).toBe(true);
    expect(fs.existsSync(dir)).toBe(false);
    expect(removeWorkerModules(home, repo, "w1")).toBe(false);
  });

  const spec = (toolchain = EMPTY_TOOLCHAIN): ImageSpec => ({
    projectRoot: repo,
    uid: 1000,
    gid: 1000,
    claudeVersion: "1.0.0",
    plugins: [],
    npmPackages: {},
    toolchain,
  });

  it("the image makes the store folder owned by the worker, so the volume starts writable", () => {
    expect(dockerfileFor(spec())).toContain(
      `mkdir -p ${CONTAINER_PNPM_STORE} && chown 1000:1000 ${CONTAINER_PNPM_STORE}`
    );
  });

  it("a project with a justfile gets just in the image, and the tag changes with it", () => {
    const root = tmp();
    put(root, "package.json", "{}");
    expect(detectToolchain(root).just).toBe(false);
    put(root, "justfile", "verify:\n  true\n");
    const tc = detectToolchain(root);
    expect(tc.just).toBe(true);
    expect(dockerfileFor(spec(tc))).toContain("npm install -g rust-just@");
    expect(dockerfileFor(spec())).not.toContain("rust-just");
    expect(imageTagInputs(spec(tc))).not.toEqual(imageTagInputs(spec()));
  });

  it("pins rust-just to an exact X.Y.Z at minor 46 or later, and the image installs exactly that pin (261)", () => {
    expect(isAcceptedJustPin(JUST_NPM_PACKAGE), JUST_NPM_PACKAGE).toBe(true);
    const root = tmp();
    put(root, "package.json", "{}");
    put(root, "justfile", "verify:\n  true\n");
    const line = dockerfileFor(spec(detectToolchain(root)))
      .split("\n")
      .find((l) => l.includes("rust-just"));
    expect(line).toBe(`RUN npm install -g ${JUST_NPM_PACKAGE} && npm cache clean --force`);
  });

  it("the pin check rejects every form that would not pin a just 1.46 or later (261 sweep)", () => {
    // accepted: exact pin at the boundary and above
    for (const ok of ["rust-just@1.46.0", "rust-just@1.59.0", "rust-just@2.0.0", "rust-just@1.100.3"]) {
      expect(isAcceptedJustPin(ok), ok).toBe(true);
    }
    // rejected: just below the boundary, not exact, unpinned, or a range or tag
    for (const bad of [
      "rust-just@1.45.9",
      "rust-just@1.40.0",
      "rust-just@0.99.0",
      "rust-just@1.59",
      "rust-just@^1.59.0",
      "rust-just@~1.59.0",
      "rust-just@latest",
      "rust-just",
      "just@1.59.0",
    ]) {
      expect(isAcceptedJustPin(bad), bad).toBe(false);
    }
  });
});

// The one real check: needs a docker daemon and an already-present image (never pulled here), else skipped.
const IMAGE = "node:22-bookworm-slim";
const dockerReady = spawnSync("docker", ["image", "inspect", IMAGE], { stdio: "ignore" }).status === 0;

describe.skipIf(!dockerReady)("a container-only node_modules over the host's (216, real docker)", () => {
  it("the container writes its own modules; the host's node_modules in the same folder is untouched", () => {
    const root = tmp();
    fs.mkdirSync(path.join(root, "node_modules"), { recursive: true });
    fs.writeFileSync(path.join(root, "node_modules", "host-marker"), "mac");
    const modules = path.join(tmp(), "root");
    fs.mkdirSync(modules, { recursive: true });
    const mounts = [
      { source: root, target: root, readonly: false },
      ...moduleMounts(root, path.dirname(modules), ["."]),
    ];
    const args = [
      "run",
      "--rm",
      "-u",
      `${process.getuid?.() ?? 1000}:${process.getgid?.() ?? 1000}`,
      ...mounts.flatMap((m) => ["-v", `${m.source}:${m.target}`]),
      IMAGE,
      "sh",
      "-c",
      `test ! -e ${root}/node_modules/host-marker && echo linux > ${root}/node_modules/container-marker`,
    ];
    const r = spawnSync("docker", args, { encoding: "utf8" });
    expect(r.status, r.stderr).toBe(0);
    expect(fs.readFileSync(path.join(modules, "container-marker"), "utf8").trim()).toBe("linux");
    expect(fs.readdirSync(path.join(root, "node_modules"))).toEqual(["host-marker"]);
  });
});
