// `339` direction 3: a local-directory marketplace whose source folder a sandboxed session can write is never copied into
// the sandbox-exempt build's context. Its folder is made from the protected installed plugin copies (`fromCache`), the
// manifest lists only that marketplace's plugins, and the image tag does not change. Real folders, no mocks.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { imageTag, writeBuildContext, type ImageSpec } from "../../src/core/worker-runtime.js";

let tmp: string;
let pluginDir: string;
let otherDir: string;

function spec(extra: Partial<ImageSpec> = {}): ImageSpec {
  return {
    projectRoot: "/proj",
    uid: 501,
    gid: 20,
    claudeVersion: "2.1.322",
    plugins: [
      { id: "maestro@local-cache", version: "0.16.108", installPath: pluginDir },
      { id: "other@remote-mkt", version: "1.0.0", installPath: otherDir },
    ],
    npmPackages: {},
    marketplaces: [
      {
        name: "local-cache",
        // The source folder does not exist: a build that read it would fail.
        entry: { source: { source: "directory", path: path.join(tmp, "never-read-source") } },
        dir: null,
        fromCache: true,
      },
    ],
    ...extra,
  } as ImageSpec;
}

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "t339-ctx-")));
  pluginDir = path.join(tmp, "cache", "maestro", "0.16.108");
  otherDir = path.join(tmp, "cache", "other", "1.0.0");
  fs.mkdirSync(path.join(pluginDir, ".claude-plugin"), { recursive: true });
  fs.writeFileSync(path.join(pluginDir, ".claude-plugin", "plugin.json"), '{"name":"maestro"}');
  fs.mkdirSync(otherDir, { recursive: true });
  fs.writeFileSync(path.join(otherDir, "plugin.txt"), "other\n");
});

afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

describe("writeBuildContext with a fromCache marketplace (339)", () => {
  it("makes the marketplace folder from the installed plugin copies, never from the source folder", () => {
    const out = path.join(tmp, "ctx");
    expect(() => writeBuildContext(out, spec())).not.toThrow();
    const root = path.join(out, "marketplaces", "local-cache");
    const manifest = JSON.parse(fs.readFileSync(path.join(root, ".claude-plugin", "marketplace.json"), "utf8"));
    const names = (manifest.plugins as { name: string }[]).map((p) => p.name);
    expect(names).toContain("maestro");
    expect(names).not.toContain("other");
    expect(fs.existsSync(path.join(root, "plugins", "maestro", ".claude-plugin", "plugin.json"))).toBe(true);
  });

  it("copies no plugin of another marketplace into it", () => {
    const out = path.join(tmp, "ctx");
    writeBuildContext(out, spec());
    expect(fs.existsSync(path.join(out, "marketplaces", "local-cache", "plugins", "other"))).toBe(false);
  });

  it("points known_marketplaces at the baked folder, not the host source folder", () => {
    const out = path.join(tmp, "ctx");
    writeBuildContext(out, spec());
    const text = fs.readFileSync(path.join(out, "known_marketplaces.json"), "utf8");
    expect(text).toContain("marketplaces/local-cache");
    expect(text).not.toContain("never-read-source");
  });

  it("switching a marketplace to fromCache keeps the image tag: only the host folder changes, not the entry", () => {
    const entry = { source: { source: "directory", path: path.join(tmp, "never-read-source") } };
    const hostCopy = spec({ marketplaces: [{ name: "local-cache", entry, dir: pluginDir, fromCache: false }] });
    const cached = spec({ marketplaces: [{ name: "local-cache", entry, dir: null, fromCache: true }] });
    expect(imageTag(cached)).toBe(imageTag(hostCopy));
  });
});
