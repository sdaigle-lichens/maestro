// `175`: the containerized worker runtime — launch command for both runtimes, the mount list, the
// settings.local.json hooks filter, the image-tag inputs and the token handling.

import { describe, it, expect, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";

import { launchCommandFor } from "../../src/core/epics.js";
import { herdrHookSettings } from "../../src/core/worker-herdr-relay.js";
import { blankConfig } from "../../src/core/config.js";
import {
  GIT_REQUIRED_DIRS,
  GIT_WRITABLE_PATHS,
  READONLY_PATHS,
  SHARED_WRITABLE_DIRS,
  WORKER_WORKTREE_ENV,
  WORKTREES_ADMIN_PATH,
  containerSettingsOverride,
  CONTAINER_MANAGED_SETTINGS,
  freshLaunchDir,
  launchEnvPins,
  launchManagedSettingsJson,
  worktreeSettingsPlan,
  liftReadBlock,
  tagInputsLabelValue,
  parseTagInputsLabel,
  missingImageMessage,
  claudeJsonFor,
  trustedPaths,
  isExcludedPath,
  knownMarketplacesJsonFor,
  containerNameFor,
  dockerLaunchCommandFor,
  dockerfileFor,
  enabledPluginIds,
  filterSettingsLocal,
  gatherImageSpec,
  hookPackagesFor,
  imageTag,
  imageTagInputs,
  managedSettingsJson,
  secretFileDenyRules,
  imagePluginProbe,
  installedPluginsJsonFor,
  isContainerWorker,
  refreshRuntimeWords,
  REFRESH_WHO,
  parsePackageManager,
  detectToolchain,
  packageManagerInstall,
  EMPTY_TOOLCHAIN,
  missingPluginMessage,
  parseProbeOutput,
  userSettingsJsonFor,
  parsePackageSpecs,
  pinPlugins,
  readWorkerToken,
  resolveWorkerRuntime,
  tokenSetupMessage,
  workerMounts,
  workerRunArgs,
  worktreeMountPath,
  writeBuildContext,
  type ImageSpec,
} from "../../src/core/worker-runtime.js";
import type { MaestroConfigV3 } from "../../src/core/types.js";

const tmps: string[] = [];
function tmp(): string {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "worker-runtime-"));
  tmps.push(d);
  return d;
}
afterEach(() => {
  for (const d of tmps.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});

const spec = (over: Partial<ImageSpec> = {}): ImageSpec => ({
  projectRoot: "/home/u/gits/proj",
  uid: 1000,
  gid: 1000,
  claudeVersion: "2.1.322",
  plugins: [{ id: "code-graph@code-graph", version: "1.2.3", installPath: "/x" }],
  npmPackages: { "ts-morph": "28.0.0" },
  ...over,
});

describe("launch command per runtime (175)", () => {
  it("host is byte-identical to the pre-175 command, with or without a model", () => {
    expect(launchCommandFor("e-001", "001-a.md")).toBe("claude -n 'e-001' '/maestro .claude/maestro-tasks/001-a.md'");
    expect(launchCommandFor("e-001", "001-a.md", "sonnet", "host")).toBe(
      "claude -n 'e-001' --model 'sonnet' '/maestro .claude/maestro-tasks/001-a.md'"
    );
  });

  it("docker calls the launcher script from the main checkout, quoting every value", () => {
    expect(launchCommandFor("e-001", "dir/001-a.md", undefined, "docker")).toBe(
      "node .claude/scripts/maestro-worker-runtime.cjs run --name 'e-001' '.claude/maestro-tasks/001-a.md'"
    );
    expect(dockerLaunchCommandFor("e-001", "001-a.md", "x'y")).toBe(
      "node .claude/scripts/maestro-worker-runtime.cjs run --name 'e-001' --model 'x'\\''y' '.claude/maestro-tasks/001-a.md'"
    );
  });

  it("resolveWorkerRuntime is docker only for the string docker", () => {
    const cfg = (v: unknown) => ({ ...blankConfig(), worker_runtime: v }) as MaestroConfigV3;
    expect(resolveWorkerRuntime(cfg("docker"))).toBe("docker");
    expect(resolveWorkerRuntime(cfg(" Docker "))).toBe("docker");
    for (const v of ["host", "", "podman", 1, null, undefined]) expect(resolveWorkerRuntime(cfg(v))).toBe("host");
    expect(resolveWorkerRuntime(null)).toBe("host");
  });
});

describe("filterSettingsLocal (175)", () => {
  it("removes hooks and keeps everything else", () => {
    const out = JSON.parse(
      filterSettingsLocal(
        JSON.stringify({ permissions: { allow: ["Bash(ls)"] }, hooks: { PreToolUse: [] }, env: { A: "1" } })
      )
    );
    expect(out).toEqual({ permissions: { allow: ["Bash(ls)"] }, env: { A: "1" } });
  });

  it("keeps a file with no hooks as it is and refuses non-objects", () => {
    expect(JSON.parse(filterSettingsLocal('{"a":1}'))).toEqual({ a: 1 });
    expect(() => filterSettingsLocal("[]")).toThrow();
    expect(() => filterSettingsLocal("not json")).toThrow();
  });
});

describe("the read block is dropped from the mounted settings (186)", () => {
  const settings = {
    permissions: { blockReadsOutsideWorkingDirectories: true, deny: ["Read(.env)"] },
    hooks: { PreToolUse: [] },
    sandbox: { enabled: true },
  };

  it("settings.local.json loses the read block and the hooks, nothing else", () => {
    expect(JSON.parse(filterSettingsLocal(JSON.stringify(settings)))).toEqual({
      permissions: { deny: ["Read(.env)"] },
      sandbox: { enabled: true },
    });
  });

  it("settings.json loses only the read block and keeps its hooks", () => {
    expect(JSON.parse(liftReadBlock(JSON.stringify(settings))!)).toEqual({
      permissions: { deny: ["Read(.env)"] },
      hooks: { PreToolUse: [] },
      sandbox: { enabled: true },
    });
  });

  it("settings.json without the key, or unreadable, is left to be mounted as it is", () => {
    for (const text of ['{"permissions":{"deny":[]}}', '{"hooks":{}}', '{"permissions":[]}', "[]", "null", "not json"])
      expect(liftReadBlock(text)).toBeNull();
  });

  it("a given settings.json copy replaces the mount source, only when the real file exists", () => {
    const input = {
      repoRoot: "/r",
      worktreePath: null,
      filteredSettingsLocal: null,
      worktreeAdmin: "/r/.git/worktrees/task-1",
      filteredSettings: "/f/s.json",
    };
    const target = "/r/.claude/settings.json";
    expect(workerMounts({ ...input, exists: () => true }).find((m) => m.target === target)).toEqual({
      source: "/f/s.json",
      target,
      readonly: true,
    });
    expect(workerMounts({ ...input, exists: () => false }).some((m) => m.target === target)).toBe(false);
  });
});

describe("workerMounts and workerRunArgs (175)", () => {
  const repo = "/home/u/gits/proj";
  const wt = "/home/u/gits/proj-task-175";

  it("mounts the repo, the existing read-only paths, the filtered settings.local and the worktree", () => {
    const existing = new Set(READONLY_PATHS.map((p) => path.join(repo, p)));
    const m = workerMounts({
      repoRoot: repo,
      worktreePath: wt,
      filteredSettingsLocal: "/tmp/f/settings.local.json",
      exists: (p) => existing.has(p),
    });
    // `256`: the repo root is read-only now; the read-only paths sit over it after it.
    expect(m[0]).toEqual({ source: repo, target: repo, readonly: true });
    expect(m.filter((x) => x.readonly).map((x) => x.target)).toEqual([
      repo,
      ...READONLY_PATHS.map((p) => path.join(repo, p)),
    ]);
    expect(m.find((x) => x.target === `${repo}/.claude/settings.local.json`)?.source).toBe(
      "/tmp/f/settings.local.json"
    );
    expect(m[m.length - 1]).toEqual({ source: wt, target: wt, readonly: false });
  });

  it("skips read-only paths that do not exist, and settings.local when there is no copy", () => {
    const m = workerMounts({ repoRoot: repo, worktreePath: null, filteredSettingsLocal: null, exists: () => false });
    expect(m).toEqual([{ source: repo, target: repo, readonly: true }]);
  });

  it("292: the worktree's own git-ignored settings.local.json and untracked settings.json get read-only overlays, only when they exist", () => {
    const base = {
      repoRoot: repo,
      worktreePath: wt,
      filteredSettingsLocal: "/tmp/f/l.json",
      worktreeSettings: "/tmp/f/s.json",
    };
    const overlays = (m: ReturnType<typeof workerMounts>) =>
      m.filter((x) => x.target.startsWith(`${wt}/.claude/`)).map((x) => [x.source, x.target, x.readonly]);
    const both = new Set([`${wt}/.claude/settings.local.json`, `${wt}/.claude/settings.json`]);
    expect(overlays(workerMounts({ ...base, exists: (p) => both.has(p) }))).toEqual([
      ["/tmp/f/l.json", `${wt}/.claude/settings.local.json`, true],
      ["/tmp/f/s.json", `${wt}/.claude/settings.json`, true],
    ]);
    // a file the worktree does not have is never mounted over (docker would create it root-owned: git status dirty)
    expect(overlays(workerMounts({ ...base, exists: () => false }))).toEqual([]);
    // a tracked settings.json is never mounted over: the launcher passes no worktreeSettings for it
    const local = new Set([`${wt}/.claude/settings.local.json`, `${wt}/.claude/settings.json`]);
    expect(
      overlays(workerMounts({ ...base, worktreeSettings: undefined, exists: (p) => local.has(p) })).map((o) => o[1])
    ).toEqual([`${wt}/.claude/settings.local.json`]);
    // a launcher step that runs no agent has an empty mount point: no file mount inside it
    expect(overlays(workerMounts({ ...base, agentFree: true, exists: () => true }))).toEqual([]);
  });

  it("292: the managed settings file is mounted read-only over the one path Claude Code reads, never in an agent-free step", () => {
    const base = {
      repoRoot: repo,
      worktreePath: wt,
      filteredSettingsLocal: null,
      managedSettings: "/tmp/f/m.json",
      exists: () => false,
    };
    expect(workerMounts(base)).toContainEqual({
      source: "/tmp/f/m.json",
      target: CONTAINER_MANAGED_SETTINGS,
      readonly: true,
    });
    expect(CONTAINER_MANAGED_SETTINGS).toBe("/etc/claude-code/managed-settings.json");
    expect(workerMounts({ ...base, agentFree: true }).some((x) => x.target === CONTAINER_MANAGED_SETTINGS)).toBe(false);
  });

  it("292: the worktree's tracked settings.json with the read block refuses; an untracked copy is lifted or stripped", () => {
    const blocked = JSON.stringify({ permissions: { blockReadsOutsideWorkingDirectories: true, allow: ["Bash(ls)"] } });
    const tracked = worktreeSettingsPlan(blocked, true, true);
    expect(tracked.copy).toBeNull();
    expect(tracked.refusal).toContain("blockReadsOutsideWorkingDirectories");
    expect(tracked.refusal).toContain(".claude/settings.local.json");
    // tracked with no read block, unparseable, or absent: left alone
    expect(worktreeSettingsPlan(JSON.stringify({ permissions: {} }), true, true)).toEqual({
      refusal: null,
      copy: null,
    });
    expect(worktreeSettingsPlan("not json", true, true)).toEqual({ refusal: null, copy: null });
    expect(worktreeSettingsPlan(null, false, true)).toEqual({ refusal: null, copy: null });
    // untracked (ignored-mode install, 222): a copy with no read block, with or without project hooks
    for (const hooks of [true, false]) {
      const plan = worktreeSettingsPlan(blocked, false, hooks);
      expect(plan.refusal).toBeNull();
      expect(JSON.parse(plan.copy!).permissions).toEqual({ allow: ["Bash(ls)"] });
    }
  });

  it("292: the old layout (repo-root) mounts no overlay inside the worktree", () => {
    const m = workerMounts({
      repoRoot: repo,
      worktreePath: wt,
      launchDir: "repo-root",
      filteredSettingsLocal: "/tmp/f/l.json",
      worktreeSettings: "/tmp/f/s.json",
      worktreeAdmin: path.join(repo, ".git/worktrees/task-175"),
      exists: () => true,
    });
    expect(m.some((x) => x.target.startsWith(`${wt}/.claude/`))).toBe(false);
  });

  it("292: launchEnvPins reads the launch's own guard variables off the run args, never a bare name", () => {
    const args = workerRunArgs({
      tag: "img:1",
      name: "n",
      taskRel: ".claude/maestro-tasks/175-x.md",
      repoRoot: repo,
      mounts: [],
      baseCommit: "abc",
      projectHooks: true,
    });
    const pins = launchEnvPins(args, "img:1");
    expect(pins.MAESTRO_WORKER_RUNTIME).toBe("docker");
    expect(pins.MAESTRO_WORKER_HOOKS).toBe("project");
    expect(pins.MAESTRO_WORKER_BASE).toBe("abc");
    expect(pins).not.toHaveProperty("CLAUDE_CODE_OAUTH_TOKEN");
    expect(pins).not.toHaveProperty("CLAUDE_PROJECT_DIR");
    const json = JSON.parse(launchManagedSettingsJson(repo, pins, true));
    expect(json.env).toEqual(pins);
    expect(json.hooks).toBeDefined();
    expect(JSON.parse(launchManagedSettingsJson(repo, {}, false))).not.toHaveProperty("hooks");
  });

  it("the worktree path is the sibling <repo>-task-N", () => {
    expect(worktreeMountPath(repo, "175-x.md")).toBe(wt);
    expect(worktreeMountPath(repo, "x.md")).toBeNull();
  });

  it("builds docker run with the token by name only, the marker env, no herdr socket, and the host claude launch", () => {
    const mounts = workerMounts({
      repoRoot: repo,
      worktreePath: wt,
      filteredSettingsLocal: null,
      exists: () => true,
      worktreeAdmin: path.join(repo, ".git/worktrees/task-175"),
    });
    const args = workerRunArgs({
      tag: "img:1",
      name: "e1-175",
      taskRel: ".claude/maestro-tasks/175-x.md",
      model: "sonnet",
      repoRoot: repo,
      mounts,
      gitIdentity: { name: "A B", email: "a@b.c" },
    });
    expect(args.slice(0, 6)).toEqual(["run", "-it", "--rm", "--init", "--name", "maestro-worker-e1-175"]);
    expect(args).toContain("CLAUDE_CODE_OAUTH_TOKEN");
    expect(args.join(" ")).not.toMatch(/CLAUDE_CODE_OAUTH_TOKEN=/);
    expect(args).toContain("MAESTRO_WORKER_RUNTIME=docker");
    expect(args).toContain("CLAUDE_GUARDRAILS=off");
    expect(args).toContain("GIT_AUTHOR_EMAIL=a@b.c");
    // `217`: only the hook script and its state-file env mention herdr: no socket, no HERDR_* variable, no mount.
    expect(args.join(" ")).not.toContain("herdr.sock");
    expect(args.filter((a) => /^HERDR_/.test(a))).toEqual([]);
    // `256`: the repo root is mounted read-only; the shared folders and the worktree are writable over it.
    expect(args).toContain(`${repo}:${repo}:ro`);
    expect(args).toContain(`${repo}/.claude/maestro-tasks:${repo}/.claude/maestro-tasks`);
    expect(args).toContain(`${WORKER_WORKTREE_ENV}=${wt}`);
    expect(args).toContain(`${repo}/.git/config:${repo}/.git/config:ro`);
    expect(args.slice(args.indexOf("img:1"))).toEqual([
      "img:1",
      "claude",
      "-n",
      "e1-175",
      "--settings",
      containerSettingsOverride(repo),
      "--model",
      "sonnet",
      "/maestro .claude/maestro-tasks/175-x.md",
    ]);
    // `292`: the claude starts in the task worktree, whose directory is its project directory.
    expect(args[args.indexOf("-w") + 1]).toBe(wt);
    expect(args).toContain(`CLAUDE_PROJECT_DIR=${wt}`);
  });

  it("292: a task with no number has no worktree and starts in the repo root, with no CLAUDE_PROJECT_DIR", () => {
    const args = workerRunArgs({
      tag: "t",
      name: "n",
      taskRel: ".claude/maestro-tasks/x.md",
      repoRoot: repo,
      mounts: [],
    });
    expect(args[args.indexOf("-w") + 1]).toBe(repo);
    expect(args.some((a) => a.startsWith("CLAUDE_PROJECT_DIR="))).toBe(false);
    expect(freshLaunchDir(repo, ".claude/maestro-tasks/x.md")).toBe("repo-root");
    expect(freshLaunchDir(repo, ".claude/maestro-tasks/175-x.md")).toBe("task-worktree");
  });

  it("292: the old layout (launchDir repo-root) is today's launch: -w repo, no CLAUDE_PROJECT_DIR, the worktree as the extra directory", () => {
    const args = workerRunArgs({
      tag: "t",
      name: "n",
      taskRel: ".claude/maestro-tasks/175-x.md",
      repoRoot: repo,
      mounts: [],
      launchDir: "repo-root",
    });
    expect(args[args.indexOf("-w") + 1]).toBe(repo);
    expect(args.some((a) => a.startsWith("CLAUDE_PROJECT_DIR="))).toBe(false);
    expect(JSON.parse(args[args.indexOf("--settings") + 1]).permissions.additionalDirectories).toEqual([wt]);
  });

  it("184/186/292: the override turns the Bash sandbox off and adds the folder the claude does not start in (the main checkout)", () => {
    const override = (taskRel: string) => {
      const args = workerRunArgs({ tag: "t", name: "n", taskRel, repoRoot: repo, mounts: [] });
      return JSON.parse(args[args.indexOf("--settings") + 1]);
    };
    // `406`: next to the managed file's own protections (worker-launch-settings-406.test.ts).
    const withWorktree = override(".claude/maestro-tasks/175-x.md");
    expect(withWorktree).toMatchObject({
      permissions: { additionalDirectories: [repo] },
      sandbox: { enabled: false },
      hooks: herdrHookSettings(),
    });
    // `406` round 2: the values pinned exactly, not by subset.
    expect(withWorktree.sandbox).toEqual({ enabled: false });
    expect(withWorktree.permissions.additionalDirectories).toEqual([repo]);
    const noWorktree = override(".claude/maestro-tasks/x.md");
    expect(noWorktree).toMatchObject({ sandbox: { enabled: false }, hooks: herdrHookSettings() });
    expect(noWorktree.sandbox).toEqual({ enabled: false });
    expect(noWorktree.permissions).not.toHaveProperty("additionalDirectories");
  });

  it("184: host launch commands are unchanged (no --settings)", () => {
    expect(dockerLaunchCommandFor("n", "184-x.md")).not.toContain("--settings");
    expect(launchCommandFor("n", "184-x.md")).toBe("claude -n 'n' '/maestro .claude/maestro-tasks/184-x.md'");
  });

  it("184: the tag inputs label round-trips, and a missing image names each input that changed", () => {
    const older = spec({ claudeVersion: "2.1.300" });
    const current = spec({
      plugins: [{ id: "code-graph@code-graph", version: "1.3.0", installPath: "/x" }],
    });
    const label = tagInputsLabelValue(older);
    const inputs = parseTagInputsLabel(label)!;
    expect(inputs).toEqual(JSON.parse(JSON.stringify(imageTagInputs(older))));
    const tag = imageTag(current);
    const msg = missingImageMessage(tag, { tag: imageTag(older), inputs }, imageTagInputs(current));
    expect(msg).toContain(`the worker image ${tag} does not exist. Build it first:`);
    expect(msg).toContain("a rebuild is expected");
    expect(msg).toContain("claude: 2.1.300 -> 2.1.322");
    expect(msg).toContain("plugins: -code-graph@code-graph@1.2.3 +code-graph@code-graph@1.3.0");
    expect(msg).not.toContain("uid:");
  });

  it("184: with no labelled older image, or nothing different, the message is the original one", () => {
    const s = spec();
    const original = `the worker image ${imageTag(s)} does not exist. Build it first: node .claude/scripts/maestro-worker-runtime.cjs image`;
    expect(missingImageMessage(imageTag(s), null, imageTagInputs(s))).toBe(original);
    const same = JSON.parse(tagInputsLabelValue(s));
    expect(missingImageMessage(imageTag(s), { tag: "x:1", inputs: same }, imageTagInputs(s))).toBe(original);
    for (const bad of [undefined, "", "not json", "[1]", "null", 5]) expect(parseTagInputsLabel(bad)).toBeNull();
  });

  it("omits --model when none is set and sanitises the container name", () => {
    const args = workerRunArgs({ tag: "t", name: "a b/c", taskRel: "r", repoRoot: "/r", mounts: [] });
    expect(args).not.toContain("--model");
    expect(containerNameFor("a b/c")).toBe("maestro-worker-a-b-c");
  });
});

describe("worker token (175)", () => {
  it("a missing or blank file gives the setup message and never a token", () => {
    const dir = tmp();
    const p = path.join(dir, "worker-token");
    const missing = readWorkerToken(p);
    expect(missing).toEqual({ ok: false, message: tokenSetupMessage(p) });
    expect(missing.ok === false && missing.message).toContain("claude setup-token");
    fs.writeFileSync(p, "  \n");
    expect(readWorkerToken(p).ok).toBe(false);
  });

  it("returns the trimmed token when present", () => {
    const p = path.join(tmp(), "worker-token");
    fs.writeFileSync(p, "tok-123\n");
    expect(readWorkerToken(p)).toEqual({ ok: true, token: "tok-123" });
  });
});

describe("image tag inputs (175)", () => {
  it("is stable for unchanged inputs and independent of plugin order", () => {
    const a = spec({
      plugins: [
        { id: "b@m", version: "1", installPath: "/b" },
        { id: "a@m", version: "2", installPath: "/a" },
      ],
    });
    const b = spec({ plugins: [...a.plugins].reverse() });
    expect(imageTag(a)).toBe(imageTag(b));
    expect(imageTag(spec())).toBe(imageTag(spec()));
    expect(imageTag(spec())).toMatch(/^maestro-worker-proj:[0-9a-f]{12}$/);
  });

  it("changes with a plugin version, a hook dependency, the Claude Code version, the uid and the project path", () => {
    const base = imageTag(spec());
    const bumped = spec({ plugins: [{ id: "code-graph@code-graph", version: "1.2.4", installPath: "/x" }] });
    expect(imageTag(bumped)).not.toBe(base);
    expect(imageTag(spec({ npmPackages: {} }))).not.toBe(base);
    expect(imageTag(spec({ claudeVersion: "2.2.0" }))).not.toBe(base);
    expect(imageTag(spec({ uid: 1001 }))).not.toBe(base);
    expect(imageTag(spec({ projectRoot: "/home/u/gits/other" }))).not.toBe(base);
  });

  it("the tag inputs name plugins at pinned versions and the hook packages, and nothing secret", () => {
    const inputs = imageTagInputs(spec());
    expect(inputs.plugins).toEqual(["code-graph@code-graph@1.2.3"]);
    expect(inputs.npm).toEqual(["ts-morph@28.0.0"]);
    expect(JSON.stringify(inputs)).not.toMatch(/token|secret/i);
  });

  it("the tag inputs carry a hash of the managed settings baked into the image (233)", () => {
    const hash = crypto.createHash("sha256").update(managedSettingsJson()).digest("hex").slice(0, 16);
    expect(imageTagInputs(spec()).managedSettings).toBe(hash);
    expect(tagInputsLabelValue(spec())).toContain(hash);
    expect(imageTagInputs(spec()).layout).toBe(12);
  });

  it("managed settings exclude the guardrails rule, keep the sandbox off and the deny rules, and the tag follows (272)", () => {
    const settings = JSON.parse(managedSettingsJson());
    expect(settings.claudeMdExcludes).toEqual([
      "**/.claude/rules/guardrails.md",
      "**/.claude/rules/guardrails-worktree-install.md",
    ]);
    expect(settings.sandbox).toEqual({ enabled: false });
    expect(settings.permissions.deny).toEqual(secretFileDenyRules());
    const without = { ...settings };
    delete without.claudeMdExcludes;
    const hashOf = (t: string) => crypto.createHash("sha256").update(t).digest("hex").slice(0, 16);
    expect(imageTagInputs(spec()).managedSettings).toBe(hashOf(managedSettingsJson()));
    expect(imageTagInputs(spec()).managedSettings).not.toBe(hashOf(`${JSON.stringify(without, null, 2)}\n`));
  });

  it("pins enabled plugins to the installed version and reports ones with no install", () => {
    const installed = {
      plugins: {
        "a@m": [{ scope: "user", installPath: "/cache/a/1", version: "1" }],
        "b@m": [{ scope: "project", installPath: "/cache/b/2", version: "2" }],
      },
    };
    expect(enabledPluginIds({ enabledPlugins: { "a@m": true, "b@m": true, "c@m": true, "d@m": false } })).toEqual([
      "a@m",
      "b@m",
      "c@m",
    ]);
    expect(pinPlugins(["b@m", "a@m", "c@m"], installed)).toEqual({
      pins: [
        { id: "a@m", version: "1", installPath: "/cache/a/1" },
        { id: "b@m", version: "2", installPath: "/cache/b/2" },
      ],
      missing: ["c@m"],
    });
  });

  it("hook packages: a hook script naming ts-morph gets it; extras are merged and must carry a version", () => {
    const withHook = tmp();
    fs.mkdirSync(path.join(withHook, "node_modules", "dep"), { recursive: true });
    fs.writeFileSync(path.join(withHook, "stop.cjs"), 'const m = requireFromProject("ts-morph");');
    fs.writeFileSync(path.join(withHook, "node_modules", "dep", "i.js"), 'require("ts-morph")');
    const without = tmp();
    fs.writeFileSync(path.join(without, "a.cjs"), "// mentions ts-morph in a comment only\nrequire('fs');");
    const own = tmp();
    fs.writeFileSync(path.join(own, "lib.cjs"), 'const KNOWN_HOOK_PACKAGES = {"ts-morph":"1"};');
    expect(hookPackagesFor([withHook])).toEqual({ "ts-morph": "28.0.0" });
    expect(hookPackagesFor([without, own, path.join(without, "missing")])).toEqual({});
    expect(hookPackagesFor([without], parsePackageSpecs(["@scope/p@1.0.0", "q@2"]))).toEqual({
      "@scope/p": "1.0.0",
      q: "2",
    });
    expect(() => parsePackageSpecs(["nover"])).toThrow();
    expect(() => parsePackageSpecs(["trailing@"])).toThrow();
  });

  it("gatherImageSpec reads the project's settings and the host's installed plugins", () => {
    const home = tmp();
    const proj = tmp();
    fs.mkdirSync(path.join(home, ".claude", "plugins"), { recursive: true });
    const cdir = path.join(home, "cache-c");
    fs.mkdirSync(cdir);
    fs.writeFileSync(
      path.join(home, ".claude", "plugins", "installed_plugins.json"),
      JSON.stringify({ plugins: { "code-graph@code-graph": [{ scope: "user", installPath: cdir, version: "9" }] } })
    );
    fs.mkdirSync(path.join(proj, ".claude"));
    fs.mkdirSync(path.join(proj, ".claude", "hooks"));
    fs.writeFileSync(path.join(proj, ".claude", "hooks", "h.mjs"), 'await import("ts-morph");');
    fs.writeFileSync(
      path.join(proj, ".claude", "settings.json"),
      JSON.stringify({ enabledPlugins: { "code-graph@code-graph": true } })
    );
    const { spec: s, missing } = gatherImageSpec(proj, { home, uid: 5, gid: 6, claudeVersion: "2.0.0" });
    expect(missing).toEqual([]);
    expect(s.plugins).toEqual([{ id: "code-graph@code-graph", version: "9", installPath: cdir }]);
    expect(s.npmPackages).toEqual({ "ts-morph": "28.0.0" });
    expect([s.uid, s.gid, s.claudeVersion]).toEqual([5, 6, "2.0.0"]);
    expect(s.marketplaces).toEqual([]);
  });

  it("gatherImageSpec bakes the marketplace metadata of the pinned plugins only", () => {
    const home = tmp();
    const proj = tmp();
    const mdir = path.join(home, ".claude", "plugins", "marketplaces", "code-graph");
    fs.mkdirSync(mdir, { recursive: true });
    fs.writeFileSync(
      path.join(home, ".claude", "plugins", "installed_plugins.json"),
      JSON.stringify({ plugins: { "p@code-graph": [{ scope: "user", installPath: mdir, version: "1" }] } })
    );
    fs.writeFileSync(
      path.join(home, ".claude", "plugins", "known_marketplaces.json"),
      JSON.stringify({
        "code-graph": { source: { source: "github", repo: "o/r" }, installLocation: mdir },
        other: { source: { source: "github", repo: "o/x" }, installLocation: "/nope" },
      })
    );
    fs.mkdirSync(path.join(proj, ".claude"));
    fs.writeFileSync(
      path.join(proj, ".claude", "settings.json"),
      JSON.stringify({ enabledPlugins: { "p@code-graph": true } })
    );
    const { spec: s } = gatherImageSpec(proj, { home, uid: 1, gid: 1, claudeVersion: "2" });
    expect(s.marketplaces?.map((m) => [m.name, m.dir])).toEqual([["code-graph", mdir]]);
  });
});

describe("image files (175)", () => {
  it("the pre-filled claude.json completes onboarding, sets the theme and trusts the real path", () => {
    const j = JSON.parse(claudeJsonFor("/home/u/gits/proj"));
    expect(j.hasCompletedOnboarding).toBe(true);
    expect(j.theme).toBe("dark");
    expect(j.projects["/home/u/gits/proj"]).toEqual({ hasTrustDialogAccepted: true });
  });

  it("the Dockerfile installs the pinned Claude Code and hook packages, uses the host uid, and copies no credential", () => {
    const d = dockerfileFor(spec({ uid: 1234, gid: 4321 }));
    expect(d).toContain("@anthropic-ai/claude-code@2.1.322 ts-morph@28.0.0");
    expect(d).toContain("useradd -m -u 1234 -g 4321");
    expect(d).toContain("USER 1234:4321");
    expect(d).not.toMatch(/OAUTH|worker-token|credentials|\.env/i);
  });

  it("installed_plugins.json points each plugin at its container path", () => {
    const j = JSON.parse(installedPluginsJsonFor(spec().plugins));
    expect(j.plugins["code-graph@code-graph"][0].installPath).toBe(
      "/home/worker/.claude/plugins/cache/code-graph/code-graph/1.2.3"
    );
  });

  it("writeBuildContext writes the files and copies each pinned plugin, nothing else", () => {
    const plugin = tmp();
    fs.writeFileSync(path.join(plugin, "hook.js"), "x");
    const ctx = path.join(tmp(), "ctx");
    writeBuildContext(ctx, spec({ plugins: [{ id: "p@m", version: "3", installPath: plugin }] }));
    expect(fs.readdirSync(ctx).sort()).toEqual([
      ".dockerignore",
      "Dockerfile",
      "claude.json",
      "herdr-state.cjs",
      "installed_plugins.json",
      "known_marketplaces.json",
      "managed-settings.json",
      "marketplaces",
      "plugins",
      "user-settings.json",
    ]);
    expect(fs.existsSync(path.join(ctx, "plugins", "m", "p", "3", "hook.js"))).toBe(true);
  });

  function fakeMarketplace(): string {
    const dir = tmp();
    fs.writeFileSync(path.join(dir, "marketplace.json"), "{}");
    fs.writeFileSync(path.join(dir, ".env"), "SECRET=1");
    fs.writeFileSync(path.join(dir, ".env.local"), "SECRET=2");
    fs.writeFileSync(path.join(dir, ".npmrc"), "//registry:_authToken=x");
    fs.writeFileSync(path.join(dir, ".credentials.json"), "{}");
    fs.writeFileSync(path.join(dir, "key.pem"), "k");
    fs.writeFileSync(path.join(dir, "id_rsa"), "k");
    fs.mkdirSync(path.join(dir, ".git"));
    fs.writeFileSync(path.join(dir, ".git", "config"), "x");
    fs.mkdirSync(path.join(dir, "node_modules", "d"), { recursive: true });
    fs.writeFileSync(path.join(dir, "node_modules", "d", "i.js"), "x");
    fs.mkdirSync(path.join(dir, "sub"));
    fs.writeFileSync(path.join(dir, "sub", ".env"), "SECRET=3");
    fs.writeFileSync(path.join(dir, "sub", "ok.md"), "ok");
    return dir;
  }

  function listAll(root: string, rel = ""): string[] {
    return fs.readdirSync(path.join(root, rel), { withFileTypes: true }).flatMap((e) => {
      const r = path.join(rel, e.name);
      return e.isDirectory() ? listAll(root, r) : [r];
    });
  }

  it("no secret, .git or node_modules lands in the context, with or without git's file list", () => {
    for (const tracked of [
      null,
      [".env", ".npmrc", "marketplace.json", "sub/.env", "sub/ok.md", "gone.md", ".git/config"],
    ]) {
      const ctx = path.join(tmp(), "ctx");
      const dir = fakeMarketplace();
      writeBuildContext(ctx, spec({ plugins: [], marketplaces: [{ name: "m", entry: { source: {} }, dir }] }), {
        trackedFiles: () => tracked,
      });
      expect(listAll(path.join(ctx, "marketplaces", "m")).sort()).toEqual([
        "marketplace.json",
        path.join("sub", "ok.md"),
      ]);
      const all = listAll(ctx).join("\n");
      expect(all).not.toMatch(/\.env|\.npmrc|\.credentials|\.pem|id_rsa|node_modules|\.git[\\/]/);
    }
  });

  it("plugin cache copies get the same exclusions, and .dockerignore lists them", () => {
    const plugin = fakeMarketplace();
    const ctx = path.join(tmp(), "ctx");
    writeBuildContext(ctx, spec({ plugins: [{ id: "p@m", version: "1", installPath: plugin }] }));
    expect(listAll(path.join(ctx, "plugins", "m", "p", "1")).sort()).toEqual([
      "marketplace.json",
      path.join("sub", "ok.md"),
    ]);
    const ignore = fs.readFileSync(path.join(ctx, ".dockerignore"), "utf8");
    for (const n of [".git", "node_modules", ".env*", ".credentials.json", "*.pem", "id_rsa*", ".npmrc"])
      expect(ignore).toContain(`**/${n}`);
    expect(isExcludedPath("a/.env.production")).toBe(true);
    expect(isExcludedPath("a/b.md")).toBe(false);
  });

  it("the layout marker is part of the tag inputs", () => {
    expect(imageTagInputs(spec()).layout).toBe(12);
  });

  it("trusts the project and its parent, so a sibling <repo>-task-N worktree needs no prompt", () => {
    expect(trustedPaths("/home/u/gits/proj")).toEqual(["/home/u/gits/proj", "/home/u/gits"]);
    expect(trustedPaths("/proj")).toEqual(["/proj"]);
    const projects = JSON.parse(claudeJsonFor("/home/u/gits/proj")).projects;
    expect(Object.keys(projects).sort()).toEqual(["/home/u/gits", "/home/u/gits/proj"]);
    expect(imageTag(spec())).not.toBe(imageTag(spec({ projectRoot: "/home/u/other/proj" })));
  });

  it("known_marketplaces.json keeps the non-secret entry, retargets the install location, and refuses a credentialed URL", () => {
    const entry = { source: { source: "github", repo: "o/r" }, lastUpdated: "t", installLocation: "/host/m" };
    const j = JSON.parse(knownMarketplacesJsonFor([{ name: "m", entry, dir: null }]));
    expect(j.m.source).toEqual({ source: "github", repo: "o/r" });
    expect(j.m.installLocation).toBe("/home/worker/.claude/plugins/marketplaces/m");
    const bad = { source: { source: "git", url: "https://user:pw@host/r.git" } };
    expect(() => knownMarketplacesJsonFor([{ name: "x", entry: bad, dir: null }])).toThrow(/credentials/);
  });

  it("writeBuildContext copies a marketplace directory and the marketplace source feeds the tag", () => {
    const dir = tmp();
    fs.writeFileSync(path.join(dir, "marketplace.json"), "{}");
    const ctx = path.join(tmp(), "ctx");
    const withM = spec({ plugins: [], marketplaces: [{ name: "m", entry: { source: { repo: "o/r" } }, dir }] });
    writeBuildContext(ctx, withM);
    expect(fs.existsSync(path.join(ctx, "marketplaces", "m", "marketplace.json"))).toBe(true);
    expect(imageTag(withM)).not.toBe(imageTag(spec()));
    expect(dockerfileFor(withM)).toContain("known_marketplaces.json");
  });
});

describe("user-scope plugins in the image (176)", () => {
  function host(userEnabled: Record<string, boolean>) {
    const home = tmp();
    const proj = tmp();
    const plugins: Record<string, unknown> = {};
    for (const id of ["maestro@maestro", "code-graph@code-graph", "gone@m"]) {
      const d = path.join(home, "cache", id);
      if (id !== "gone@m") fs.mkdirSync(d, { recursive: true });
      plugins[id] = [{ scope: "user", installPath: d, version: "1" }];
    }
    fs.mkdirSync(path.join(home, ".claude", "plugins"), { recursive: true });
    fs.writeFileSync(path.join(home, ".claude", "plugins", "installed_plugins.json"), JSON.stringify({ plugins }));
    fs.writeFileSync(path.join(home, ".claude", "settings.json"), JSON.stringify({ enabledPlugins: userEnabled }));
    fs.mkdirSync(path.join(proj, ".claude"));
    fs.writeFileSync(
      path.join(proj, ".claude", "settings.json"),
      JSON.stringify({ enabledPlugins: { "code-graph@code-graph": true } })
    );
    return { home, proj };
  }

  it("pins plugins enabled at user scope as well as the project's, once each", () => {
    const { home, proj } = host({ "maestro@maestro": true, "code-graph@code-graph": true, "off@m": false });
    const g = gatherImageSpec(proj, { home, uid: 1, gid: 1, claudeVersion: "2" });
    expect(g.missing).toEqual([]);
    expect(g.spec.plugins.map((p) => p.id)).toEqual(["code-graph@code-graph", "maestro@maestro"]);
    expect(g.spec.userPlugins).toEqual(["code-graph@code-graph", "maestro@maestro"]);
    expect(imageTagInputs(g.spec).userPlugins).toEqual(["code-graph@code-graph", "maestro@maestro"]);
  });

  it("an enabled plugin whose install files are gone is missing, not silently dropped", () => {
    const { home, proj } = host({ "gone@m": true });
    const g = gatherImageSpec(proj, { home, uid: 1, gid: 1, claudeVersion: "2" });
    expect(g.missing).toEqual(["gone@m"]);
    expect(g.spec.plugins.map((p) => p.id)).toEqual(["code-graph@code-graph"]);
  });

  it("the image enables the user plugins in its own user settings and the Dockerfile copies them", () => {
    expect(JSON.parse(userSettingsJsonFor(["b@m", "a@m", "a@m"]))).toEqual({
      enabledPlugins: { "a@m": true, "b@m": true },
    });
    expect(dockerfileFor(spec())).toContain("user-settings.json /home/worker/.claude/settings.json");
    const ctx = path.join(tmp(), "ctx");
    writeBuildContext(ctx, spec({ plugins: [], userPlugins: ["maestro@maestro"] }));
    expect(JSON.parse(fs.readFileSync(path.join(ctx, "user-settings.json"), "utf8"))).toEqual({
      enabledPlugins: { "maestro@maestro": true },
    });
    expect(imageTag(spec({ userPlugins: ["maestro@maestro"] }))).not.toBe(imageTag(spec()));
  });

  it("a local-directory marketplace is retargeted to its copy in the image", () => {
    const entry = { source: { source: "directory", path: "/host/repo" }, installLocation: "/host/repo" };
    const j = JSON.parse(knownMarketplacesJsonFor([{ name: "maestro", entry, dir: "/host/repo" }]));
    expect(j.maestro.source).toEqual({
      source: "directory",
      path: "/home/worker/.claude/plugins/marketplaces/maestro",
    });
    expect(j.maestro.installLocation).toBe("/home/worker/.claude/plugins/marketplaces/maestro");
  });

  it("the probe lists what the image lacks; output parses sorted and unique; the refusal names plugin and fix", () => {
    const s = spec({
      plugins: [{ id: "maestro@maestro", version: "0.1", installPath: "/x" }],
      userPlugins: ["maestro@maestro"],
    });
    const script = imagePluginProbe(s);
    expect(script).toContain("maestro@maestro");
    expect(script).toContain("settings.json");
    expect(imagePluginProbe(spec({ plugins: [] }))).toBe(":");
    expect(parseProbeOutput("b@m\n\na@m\nb@m\n")).toEqual(["a@m", "b@m"]);
    const msg = missingPluginMessage("maestro-worker-p:abc", ["maestro@maestro"]);
    expect(msg).toContain("maestro@maestro");
    expect(msg).toContain("maestro-worker-runtime.cjs image");
  });

  it("isContainerWorker is true only for the docker marker", () => {
    expect(isContainerWorker({ MAESTRO_WORKER_RUNTIME: "docker" })).toBe(true);
    expect(isContainerWorker({ MAESTRO_WORKER_RUNTIME: " Docker " })).toBe(true);
    expect(isContainerWorker({ MAESTRO_WORKER_RUNTIME: "host" })).toBe(false);
    expect(isContainerWorker({})).toBe(false);
  });
});

describe("project toolchain in the image (179)", () => {
  const write = (root: string, rel: string, text: string) => {
    fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
    fs.writeFileSync(path.join(root, rel), text);
  };

  it("parsePackageManager keeps name@version and drops the hash; rejects anything else", () => {
    expect(parsePackageManager("pnpm@12.10.1+sha512.abc")).toBe("pnpm@12.10.1");
    expect(parsePackageManager("yarn@4.1.0")).toBe("yarn@4.1.0");
    expect(parsePackageManager("pnpm")).toBeNull();
    expect(parsePackageManager("deno@1.2.3")).toBeNull();
    expect(parsePackageManager(undefined)).toBeNull();
  });

  it("detectToolchain reads the package manager, playwright browser and verify apt from the project", () => {
    const root = tmp();
    write(root, "package.json", JSON.stringify({ packageManager: "pnpm@12.10.1+sha1.x" }));
    write(root, "apps/web/package.json", JSON.stringify({ devDependencies: { playwright: "1.64.0" } }));
    write(
      root,
      "apps/web/vitest.config.ts",
      'import { playwright } from "@vitest/browser-playwright"; export default { browser: { instances: [{ browser: "chromium" }] } };'
    );
    expect(detectToolchain(root, "make check && pnpm verify")).toEqual({
      packageManager: "pnpm@12.10.1",
      playwright: "1.64.0",
      browsers: ["chromium"],
      apt: ["make"],
      just: false,
    });
  });

  it("detectToolchain reports no browser without a pinned playwright or without a playwright config", () => {
    const root = tmp();
    write(root, "package.json", "{}");
    write(root, "vitest.config.ts", 'export default { test: { browser: "chromium" } };');
    expect(detectToolchain(root)).toEqual(EMPTY_TOOLCHAIN);
    write(root, "package.json", JSON.stringify({ devDependencies: { playwright: "^1.50.0" } }));
    expect(detectToolchain(root).browsers).toEqual([]);
  });

  it("the Dockerfile installs python3, the pinned package manager and the browser, and no identity", () => {
    const df = dockerfileFor(
      spec({
        toolchain: {
          packageManager: "pnpm@12.10.1",
          playwright: "1.64.0",
          browsers: ["chromium"],
          apt: ["make"],
          just: false,
        },
      })
    );
    expect(df).toMatch(/apt-get install -y --no-install-recommends git ca-certificates bash python3 jq make/);
    expect(df).toContain("corepack prepare pnpm@12.10.1 --activate");
    // The binary is fetched at build time and the corepack home is writable by the non-root worker.
    expect(df).toMatch(/--activate && pnpm --version && chmod -R a\+rwX \/usr\/local\/share\/corepack/);
    expect(packageManagerInstall("yarn@4.1.0").join("\n")).toMatch(/yarn --version/);
    expect(packageManagerInstall("bun@1.1.0")).toEqual(["RUN npm install -g bun@1.1.0 && npm cache clean --force"]);
    expect(packageManagerInstall(null)).toEqual([]);
    expect(df).toContain("playwright@1.64.0 -- install --with-deps chromium");
    expect(df).toContain("PLAYWRIGHT_BROWSERS_PATH=/ms-playwright");
    expect(df).not.toMatch(/GIT_AUTHOR|GIT_COMMITTER|user\.(name|email)|OAUTH/);
    expect(dockerfileFor(spec())).not.toContain("corepack");
    expect(dockerfileFor(spec())).toContain("python3");
  });

  it("a different pinned package manager, browser or apt package changes the tag; the same input does not", () => {
    const tc = {
      packageManager: "pnpm@12.10.1",
      playwright: "1.64.0",
      browsers: ["chromium"],
      apt: [] as string[],
      just: false,
    };
    const base = imageTag(spec({ toolchain: tc }));
    expect(imageTag(spec({ toolchain: { ...tc } }))).toBe(base);
    expect(imageTag(spec({ toolchain: { ...tc, packageManager: "pnpm@12.10.2" } }))).not.toBe(base);
    expect(imageTag(spec({ toolchain: { ...tc, browsers: ["chromium", "firefox"] } }))).not.toBe(base);
    expect(imageTag(spec({ toolchain: { ...tc, apt: ["make"] } }))).not.toBe(base);
    expect(imageTag(spec())).not.toBe(base);
  });

  it("gatherImageSpec carries the toolchain read from the project", () => {
    const root = tmp();
    const home = tmp();
    write(root, "package.json", JSON.stringify({ packageManager: "pnpm@9.0.0" }));
    const { spec: s } = gatherImageSpec(root, {
      home,
      uid: 1,
      gid: 1,
      claudeVersion: "2.0.0",
      verifyCommand: "make test",
    });
    expect(s.toolchain).toMatchObject({ packageManager: "pnpm@9.0.0", apt: ["make"] });
  });

  it("git identity is passed at launch as environment, never written into the build context", () => {
    const args = workerRunArgs({
      tag: "t",
      name: "n",
      taskRel: "r",
      repoRoot: "/r",
      mounts: [],
      gitIdentity: { name: "Ada L", email: "ada@example.com" },
    });
    for (const k of [
      "GIT_AUTHOR_NAME=Ada L",
      "GIT_COMMITTER_NAME=Ada L",
      "GIT_AUTHOR_EMAIL=ada@example.com",
      "GIT_COMMITTER_EMAIL=ada@example.com",
    ])
      expect(args).toContain(k);
    const none = workerRunArgs({ tag: "t", name: "n", taskRel: "r", repoRoot: "/r", mounts: [] });
    expect(none.join(" ")).not.toMatch(/GIT_(AUTHOR|COMMITTER)_/);
    const ctx = tmp();
    writeBuildContext(ctx, spec(), { copyDir: () => undefined });
    for (const f of fs.readdirSync(ctx))
      if (fs.statSync(path.join(ctx, f)).isFile())
        expect(fs.readFileSync(path.join(ctx, f), "utf8")).not.toMatch(/ada@example\.com|GIT_AUTHOR/);
  });

  it("refreshRuntimeWords tells a container worker to run it on the host; both name the worktree and the three who-to-ask cases (452)", () => {
    const container = refreshRuntimeWords({ MAESTRO_WORKER_RUNTIME: "docker" });
    expect(container).toContain("on the HOST");
    expect(container).toContain("read-only");
    expect(container).not.toContain("sandboxed agent");
    expect(container).toContain("BEFORE THE REVIEW");
    expect(container).toContain(REFRESH_WHO);
    expect(container).toContain("ask again only if a later fix changes plugin files");
    // `298`: after the refresh, the parity test and the affected tests; the full verification is the landing's.
    expect(container).toContain("re-run the parity test and the tests your change affects, not the full verification");
    expect(container).toContain("git rev-parse --show-toplevel");
    expect(container).toContain("manager");
    const named = refreshRuntimeWords({ MAESTRO_WORKER_RUNTIME: "docker" }, "/home/u/repo-task-258");
    expect(named).toContain("`pnpm --dir /home/u/repo-task-258 refresh:runtime`");
    expect(named).not.toContain("git rev-parse");
    const host = refreshRuntimeWords({});
    expect(host).toContain("`pnpm --dir <worktree> refresh:runtime`");
    expect(host).toContain(REFRESH_WHO);
    expect(host).not.toContain("on the HOST");
    expect(refreshRuntimeWords({ MAESTRO_WORKER_RUNTIME: "host" })).toBe(host);
    expect(refreshRuntimeWords({}, "/home/u/repo-task-258")).toContain(
      "`pnpm --dir /home/u/repo-task-258 refresh:runtime`"
    );
  });
});

describe("the writable folders of the main checkout (256)", () => {
  const repo = "/home/u/gits/proj";
  const wt = "/home/u/gits/proj-task-256";
  const own = path.join(repo, WORKTREES_ADMIN_PATH, "task-256");
  const base = {
    repoRoot: repo,
    worktreePath: wt,
    filteredSettingsLocal: "/tmp/f/settings.local.json",
    worktreeAdmin: own,
  };
  const everything = () => true;

  it("the repository root is mounted read-only, once, and first", () => {
    const m = workerMounts({ ...base, exists: everything });
    expect(m[0]).toEqual({ source: repo, target: repo, readonly: true });
    expect(m.filter((x) => x.target === repo)).toHaveLength(1);
  });

  it("the shared folders are the fixed list (queue and epics included), each one whole-folder writable mount", () => {
    expect([...SHARED_WRITABLE_DIRS]).toEqual([
      ".claude/maestro-tasks",
      ".claude/epics",
      ".claude/managed-tasks",
      ".claude/channels",
      ".claude/maestro_sessions",
      ".claude/maestro-metrics",
      ".claude/logs",
    ]);
    const m = workerMounts({ ...base, exists: everything });
    for (const rel of SHARED_WRITABLE_DIRS) {
      const target = path.join(repo, rel);
      expect(
        m.filter((x) => x.target === target),
        rel
      ).toEqual([{ source: target, target, readonly: false }]);
    }
  });

  it("a shared folder that does not exist yet is not mounted at all", () => {
    const shared = SHARED_WRITABLE_DIRS.map((rel) => path.join(repo, rel));
    const m = workerMounts({ ...base, exists: (p) => !shared.includes(p) });
    for (const target of shared)
      expect(
        m.some((x) => x.target === target),
        target
      ).toBe(false);
  });

  it("no writable mount is a single file: every writable mount is a directory, and the exact writable set is the shared folders, the writable git directories and the own worktree entry", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "maestro-256-"));
    try {
      const root = path.join(tmp, "proj");
      const dirs = [
        ...SHARED_WRITABLE_DIRS,
        ...GIT_REQUIRED_DIRS,
        ...GIT_WRITABLE_PATHS,
        ".git/hooks",
        ".git/worktrees/task-256",
        ".claude/scripts",
        ".claude/hooks",
        ".claude/maestro-tasks/claims",
        ".claude/epics/some-epic/inbox",
      ];
      for (const rel of dirs) fs.mkdirSync(path.join(root, rel), { recursive: true });
      // The records a container rewrites, and files a worker must not get a mount of its own.
      for (const rel of [
        ".claude/maestro-tasks/status.json",
        ".claude/epics/some-epic/state.json",
        ".claude/maestro.json",
        ".claude/settings.json",
        ".git/config",
        ".git/HEAD",
        ".git/index",
      ]) {
        fs.writeFileSync(path.join(root, rel), "{}");
      }
      const m = workerMounts({
        repoRoot: root,
        worktreePath: null,
        filteredSettingsLocal: null,
        exists: (p) => fs.existsSync(p),
        worktreeAdmin: path.join(root, WORKTREES_ADMIN_PATH, "task-256"),
      });
      const writable = m.filter((x) => !x.readonly);
      for (const x of writable) expect(fs.statSync(x.source).isDirectory(), x.target).toBe(true);
      const expected = [
        ...SHARED_WRITABLE_DIRS,
        ...GIT_WRITABLE_PATHS,
        path.join(WORKTREES_ADMIN_PATH, "task-256"),
      ].map((rel) => path.join(root, rel));
      expect(writable.map((x) => x.target).sort()).toEqual(expected.sort());
      for (const file of [
        ".claude/maestro-tasks/status.json",
        ".claude/epics/some-epic/state.json",
        ".git/HEAD",
        ".git/index",
      ]) {
        expect(writable.map((x) => x.target)).not.toContain(path.join(root, file));
      }
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it(".git/worktrees stays read-only with only the worker's own entry writable over it (281 kept)", () => {
    const worktrees = path.join(repo, WORKTREES_ADMIN_PATH);
    const m = workerMounts({ ...base, exists: everything });
    expect(m).toContainEqual({ source: worktrees, target: worktrees, readonly: true });
    expect(m).toContainEqual({ source: own, target: own, readonly: false });
    expect(m.some((x) => x.target === worktrees && !x.readonly)).toBe(false);
  });

  it("MAESTRO_WORKER_WORKTREE names the task worktree in the run arguments, and is absent for a task with no worktree", () => {
    const args = workerRunArgs({
      tag: "img:1",
      name: "e1-256",
      taskRel: ".claude/maestro-tasks/256-x.md",
      model: "sonnet",
      repoRoot: repo,
      mounts: workerMounts({ ...base, exists: everything }),
    });
    expect(WORKER_WORKTREE_ENV).toBe("MAESTRO_WORKER_WORKTREE");
    expect(args).toContain(`${WORKER_WORKTREE_ENV}=${wt}`);
    const none = workerRunArgs({
      tag: "img:1",
      name: "e1-256",
      taskRel: "x.md",
      model: "sonnet",
      repoRoot: repo,
      mounts: [],
    });
    expect(none.some((a) => a.startsWith(`${WORKER_WORKTREE_ENV}=`))).toBe(false);
  });
});
