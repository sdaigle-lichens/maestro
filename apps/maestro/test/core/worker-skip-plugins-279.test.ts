// `279`: the Docker worker image leaves out `@builtin` plugins and the plugins `worker_skip_plugins` lists.
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { blankConfig, mergeSlice, writeConfig } from "../../src/core/config.js";
import { installRuntime, findUpPluginRoot } from "../../src/core/install.js";
import { defaultish } from "./fixtures/configs.js";
import { runScript } from "../helpers/run-script.js";
import {
  WORKER_SKIP_PLUGINS_KEY,
  gatherImageSpec,
  imagePluginProbe,
  imageTag,
  isBuiltinPlugin,
  parseWorkerSkipPlugins,
  pinPlugins,
  userSettingsJsonFor,
  writeBuildContext,
} from "../../src/core/worker-runtime.js";

const tmps: string[] = [];
function tmp(): string {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "w279-"));
  tmps.push(d);
  return d;
}
afterEach(() => {
  for (const d of tmps.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});

/**
 * A host with `maestro@maestro`, `code-graph@code-graph` and `theme@ui` installed (files present) and
 * `nohost@ui` enabled but never installed, like a real `@builtin` plugin. The user settings enable `userEnabled`;
 * the project settings enable `code-graph@code-graph`.
 */
function host(userEnabled: Record<string, boolean>) {
  const home = tmp();
  const proj = tmp();
  const plugins: Record<string, unknown> = {};
  for (const id of ["maestro@maestro", "code-graph@code-graph", "theme@ui"]) {
    const d = path.join(home, "cache", id);
    fs.mkdirSync(d, { recursive: true });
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
  return { home, proj, g: { home, uid: 1, gid: 1, claudeVersion: "2" } };
}

describe("@builtin plugins (279)", () => {
  it("isBuiltinPlugin matches only the builtin marketplace", () => {
    expect(isBuiltinPlugin("cc-plugin-tips@builtin")).toBe(true);
    expect(isBuiltinPlugin("builtin@maestro")).toBe(false);
    expect(isBuiltinPlugin("x@builtins")).toBe(false);
  });

  it("pinPlugins neither pins nor reports a @builtin id", () => {
    expect(pinPlugins(["cc-plugin-tips@builtin"], { plugins: {} })).toEqual({ pins: [], missing: [] });
  });

  it("a settings file enabling a @builtin plugin is not copied, not enabled in the image and never refuses", () => {
    const { proj, g } = host({ "maestro@maestro": true, "cc-plugin-tips@builtin": true });
    fs.writeFileSync(
      path.join(proj, ".claude", "settings.local.json"),
      JSON.stringify({ enabledPlugins: { "cc-plugin-plugin-authoring@builtin": true } })
    );
    const { spec, missing } = gatherImageSpec(proj, g);
    expect(missing).toEqual([]);
    expect(spec.plugins.map((p) => p.id)).toEqual(["code-graph@code-graph", "maestro@maestro"]);
    expect(spec.userPlugins).toEqual(["maestro@maestro"]);
    expect(JSON.parse(userSettingsJsonFor(spec.userPlugins ?? [])).enabledPlugins).not.toHaveProperty(
      "cc-plugin-tips@builtin"
    );
    expect(imagePluginProbe(spec)).not.toContain("@builtin");
    // The same host without the builtin entries builds the same image.
    const plain = host({ "maestro@maestro": true });
    expect(imageTag(gatherImageSpec(plain.proj, { ...plain.g }).spec)).toBe(
      imageTag({ ...spec, projectRoot: plain.proj })
    );
  });
});

describe("worker_skip_plugins (279)", () => {
  it("parses absent, null and an empty list as nothing skipped; keeps order and drops repeats", () => {
    expect(parseWorkerSkipPlugins(undefined)).toEqual({ ok: true, plugins: [] });
    expect(parseWorkerSkipPlugins(null)).toEqual({ ok: true, plugins: [] });
    expect(parseWorkerSkipPlugins([])).toEqual({ ok: true, plugins: [] });
    expect(parseWorkerSkipPlugins(["b@m", "a@m", "b@m"])).toEqual({ ok: true, plugins: ["b@m", "a@m"] });
    expect(parseWorkerSkipPlugins(["x@builtin"]).ok).toBe(true);
  });

  it.each([
    ["a string", "theme@ui"],
    ["an object", { theme: "ui" }],
    ["a number entry", [1]],
    ["an id without a marketplace", ["theme"]],
    ["an empty marketplace", ["theme@"]],
    ["an empty name", ["@ui"]],
    ["two @", ["a@b@c"]],
    ["a space", ["my theme@ui"]],
    ["a blank entry", [""]],
  ])("refuses %s, naming the setting", (_label, value) => {
    const r = parseWorkerSkipPlugins(value);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.message).toContain(WORKER_SKIP_PLUGINS_KEY);
  });

  it("refuses the maestro plugin from any marketplace, naming the setting", () => {
    for (const id of ["maestro@maestro", "maestro@other-market"]) {
      const r = parseWorkerSkipPlugins(["theme@ui", id]);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.message).toMatch(/worker_skip_plugins.*maestro plugin/);
    }
    expect(parseWorkerSkipPlugins(["maestro-extras@m"]).ok).toBe(true);
  });

  it("gatherImageSpec throws the parse message on an invalid value", () => {
    const { proj, g } = host({ "maestro@maestro": true });
    expect(() => gatherImageSpec(proj, { ...g, workerSkipPlugins: "theme@ui" })).toThrow(/worker_skip_plugins/);
    expect(() => gatherImageSpec(proj, { ...g, workerSkipPlugins: ["maestro@maestro"] })).toThrow(
      /worker_skip_plugins/
    );
  });

  it("a skipped plugin is left out of the image, its user settings and the probe", () => {
    const { proj, g } = host({ "maestro@maestro": true, "theme@ui": true });
    const { spec, missing } = gatherImageSpec(proj, { ...g, workerSkipPlugins: ["theme@ui"] });
    expect(missing).toEqual([]);
    expect(spec.plugins.map((p) => p.id)).toEqual(["code-graph@code-graph", "maestro@maestro"]);
    expect(spec.userPlugins).toEqual(["maestro@maestro"]);
    expect(imagePluginProbe(spec)).not.toContain("theme@ui");
    const ctx = path.join(tmp(), "ctx");
    writeBuildContext(ctx, spec);
    expect(fs.existsSync(path.join(ctx, "plugins", "ui"))).toBe(false);
    expect(fs.readFileSync(path.join(ctx, "installed_plugins.json"), "utf8")).not.toContain("theme@ui");
  });

  it("a project-scope plugin can be skipped too", () => {
    const { proj, g } = host({ "maestro@maestro": true });
    const { spec } = gatherImageSpec(proj, { ...g, workerSkipPlugins: ["code-graph@code-graph"] });
    expect(spec.plugins.map((p) => p.id)).toEqual(["maestro@maestro"]);
  });

  it("an enabled plugin with no host install no longer refuses once it is skipped", () => {
    const { proj, g } = host({ "maestro@maestro": true, "nohost@ui": true });
    expect(gatherImageSpec(proj, g).missing).toEqual(["nohost@ui"]);
    expect(gatherImageSpec(proj, { ...g, workerSkipPlugins: ["nohost@ui"] }).missing).toEqual([]);
  });

  it("the tag changes when the list removes a plugin the image carried", () => {
    const { proj, g } = host({ "maestro@maestro": true, "theme@ui": true });
    const before = imageTag(gatherImageSpec(proj, g).spec);
    const after = imageTag(gatherImageSpec(proj, { ...g, workerSkipPlugins: ["theme@ui"] }).spec);
    expect(after).not.toBe(before);
  });

  it("the tag is unchanged when the list names only plugins that are not enabled", () => {
    const { proj, g } = host({ "maestro@maestro": true, "theme@ui": false });
    const before = imageTag(gatherImageSpec(proj, g).spec);
    const after = imageTag(
      gatherImageSpec(proj, { ...g, workerSkipPlugins: ["theme@ui", "never-installed@x", "y@builtin"] }).spec
    );
    expect(after).toBe(before);
  });
});

describe("the worker-skip-plugins config slice (279)", () => {
  it("writes the trimmed, de-duplicated list and leaves every other key untouched", () => {
    const current = { ...blankConfig(), worker_services: ["postgres"] };
    const next = mergeSlice(current, {
      sliceType: "worker-skip-plugins",
      slice: { worker_skip_plugins: [" theme@ui ", "x@m", "theme@ui", ""] },
    });
    expect(next.worker_skip_plugins).toEqual(["theme@ui", "x@m"]);
    expect(next.worker_services).toEqual(["postgres"]);
  });

  it("an empty list clears the setting (absence)", () => {
    const set = mergeSlice(blankConfig(), {
      sliceType: "worker-skip-plugins",
      slice: { worker_skip_plugins: ["theme@ui"] },
    });
    const cleared = mergeSlice(set, { sliceType: "worker-skip-plugins", slice: { worker_skip_plugins: [] } });
    expect("worker_skip_plugins" in cleared).toBe(false);
  });
});

/**
 * The installed launcher (`.claude/scripts/maestro-worker-runtime.cjs`) with `image --print-tag`, which makes the
 * same `gatherImageSpec` call `specFor` and the current-tag helper make, with `worker_skip_plugins` read from
 * `.claude/maestro.json`. One installed project is built once; each test rewrites maestro.json and the host
 * settings. `claude` is a stub on PATH; `--print-tag` never reaches docker.
 */
describe("the installed launcher reads worker_skip_plugins (279)", () => {
  let launchTmp = "";
  let launchHome = "";
  let launchRoot = "";
  let launchBin = "";

  function setHost(enabled: Record<string, boolean>, installed: string[]): void {
    const plugins: Record<string, unknown> = {};
    for (const id of installed) {
      const d = path.join(launchHome, "cache", id);
      fs.mkdirSync(d, { recursive: true });
      plugins[id] = [{ scope: "user", installPath: d, version: "1" }];
    }
    fs.mkdirSync(path.join(launchHome, ".claude", "plugins"), { recursive: true });
    fs.writeFileSync(
      path.join(launchHome, ".claude", "plugins", "installed_plugins.json"),
      JSON.stringify({ plugins })
    );
    fs.writeFileSync(path.join(launchHome, ".claude", "settings.json"), JSON.stringify({ enabledPlugins: enabled }));
  }

  function setSkip(value: unknown): void {
    const file = path.join(launchRoot, ".claude", "maestro.json");
    const cfg = JSON.parse(fs.readFileSync(file, "utf8"));
    if (value === undefined) delete cfg.worker_skip_plugins;
    else cfg.worker_skip_plugins = value;
    fs.writeFileSync(file, JSON.stringify(cfg, null, 2));
  }

  function printTag(): { code: number; out: string } {
    const res = runScript(
      [path.join(launchRoot, ".claude", "scripts", "maestro-worker-runtime.cjs"), "image", "--print-tag"],
      {
        encoding: "utf8",
        env: {
          PATH: `${launchBin}:${process.env.PATH ?? ""}`,
          HOME: launchHome,
          TMPDIR: launchTmp,
          CLAUDE_PROJECT_DIR: launchRoot,
        },
      }
    );
    return { code: res.status ?? -1, out: (res.stdout ?? "") + (res.stderr ?? "") };
  }

  beforeAll(async () => {
    launchTmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "w279-launch-")));
    launchHome = path.join(launchTmp, "home");
    launchBin = path.join(launchTmp, "bin");
    launchRoot = path.join(launchTmp, "p");
    fs.mkdirSync(launchHome, { recursive: true });
    fs.mkdirSync(launchBin, { recursive: true });
    fs.mkdirSync(launchRoot, { recursive: true });
    fs.writeFileSync(path.join(launchBin, "claude"), `#!/bin/sh\necho "2.1.322 (Claude Code)"\n`, { mode: 0o755 });
    const git = (...args: string[]) =>
      execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...args], { cwd: launchRoot, stdio: "ignore" });
    git("init", "-q", "-b", "main");
    writeConfig(launchRoot, defaultish);
    const pluginRoot = findUpPluginRoot(path.dirname(fileURLToPath(import.meta.url)))!;
    await installRuntime(
      launchRoot,
      pluginRoot,
      path.join(launchTmp, "report-defaults.sqlite"),
      path.join(launchTmp, "project-tags.sqlite"),
      path.join(launchTmp, "handoff-defaults.sqlite")
    );
  });

  afterAll(() => {
    fs.rmSync(launchTmp, { recursive: true, force: true });
  });

  it("refuses a malformed value before docker, naming worker_skip_plugins", () => {
    setHost({ "maestro@maestro": true }, ["maestro@maestro"]);
    setSkip("theme@ui");
    const r = printTag();
    expect(r.code).not.toBe(0);
    expect(r.out).toContain("worker_skip_plugins");
  });

  it("refuses a list that names the maestro plugin, naming worker_skip_plugins", () => {
    setHost({ "maestro@maestro": true }, ["maestro@maestro"]);
    setSkip(["maestro@maestro"]);
    const r = printTag();
    expect(r.code).not.toBe(0);
    expect(r.out).toContain("worker_skip_plugins");
  });

  it("an enabled plugin with no host install refuses, and the same plugin listed in worker_skip_plugins does not", () => {
    setHost({ "maestro@maestro": true, "nohost@ui": true }, ["maestro@maestro"]);
    setSkip(undefined);
    expect(printTag().code).not.toBe(0);
    setSkip(["nohost@ui"]);
    const skipped = printTag();
    expect(skipped.code, skipped.out).toBe(0);
    expect(skipped.out.trim()).toMatch(/\S/);
  });

  it("the printed tag changes when the list removes an installed, enabled plugin, and not for ids that are not enabled", () => {
    setHost({ "maestro@maestro": true, "theme@ui": true }, ["maestro@maestro", "theme@ui"]);
    setSkip(undefined);
    const base = printTag();
    expect(base.code, base.out).toBe(0);
    setSkip(["theme@ui"]);
    const skipped = printTag();
    expect(skipped.code, skipped.out).toBe(0);
    expect(skipped.out.trim()).not.toBe(base.out.trim());
    setSkip(["never-enabled@x", "y@builtin"]);
    const unrelated = printTag();
    expect(unrelated.out.trim()).toBe(base.out.trim());
  });
});
