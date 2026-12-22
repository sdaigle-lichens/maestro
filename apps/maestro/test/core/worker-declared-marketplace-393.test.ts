// `393`: the project's declared marketplace source reaches the image's known_marketplaces.json, so the container's
// claude finds no source change to reinstall at start. Also covers the no-declaration ./plugins/<name> layout (`176`,
// `339`), the declaration reader's precedence rules, the credentials check and the image-tag input. Real folders, no mocks.

import { afterEach, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import {
  declaredMarketplaceSources,
  gatherImageSpec,
  imageTag,
  knownMarketplacesJsonFor,
  writeBuildContext,
  type ImageSpec,
  type MarketplacePin,
} from "../../src/core/worker-runtime.js";

const made: string[] = [];
function tmp(): string {
  const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "t393-mkt-")));
  made.push(d);
  return d;
}
afterEach(() => {
  for (const d of made.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});

const CONTAINER_LOC = "/home/worker/.claude/plugins/marketplaces/code-graph";
const GITHUB = { source: "github", repo: "o/code-graph" };

/** A host with code-graph installed from a host 'directory' marketplace, and a project declaring `settings`. */
function host(projectSettings: Record<string, unknown> | null, localSettings: Record<string, unknown> | null = null) {
  const home = tmp();
  const proj = tmp();
  const hostMkt = path.join(home, ".claude", "plugins", "marketplaces", "code-graph");
  fs.mkdirSync(path.join(hostMkt, ".claude-plugin"), { recursive: true });
  fs.writeFileSync(
    path.join(hostMkt, ".claude-plugin", "marketplace.json"),
    JSON.stringify({ name: "code-graph", plugins: [{ name: "code-graph", source: "./plugin" }] })
  );
  const install = path.join(home, "cache-cg", "1.0.0");
  fs.mkdirSync(path.join(install, "scripts"), { recursive: true });
  fs.writeFileSync(path.join(install, "scripts", "code-graph.cjs"), "// cg\n");
  fs.mkdirSync(path.join(home, ".claude", "plugins"), { recursive: true });
  fs.writeFileSync(
    path.join(home, ".claude", "plugins", "installed_plugins.json"),
    JSON.stringify({
      plugins: { "code-graph@code-graph": [{ scope: "user", installPath: install, version: "1.0.0" }] },
    })
  );
  fs.writeFileSync(
    path.join(home, ".claude", "plugins", "known_marketplaces.json"),
    JSON.stringify({
      "code-graph": { source: { source: "directory", path: hostMkt }, installLocation: hostMkt },
    })
  );
  fs.mkdirSync(path.join(proj, ".claude"), { recursive: true });
  const enabled = { enabledPlugins: { "code-graph@code-graph": true } };
  fs.writeFileSync(
    path.join(proj, ".claude", "settings.json"),
    JSON.stringify({ ...enabled, ...(projectSettings ?? {}) })
  );
  if (localSettings)
    fs.writeFileSync(
      path.join(proj, ".claude", "settings.local.json"),
      JSON.stringify({ ...enabled, ...localSettings })
    );
  return { home, proj, hostMkt, install };
}

function specWith(marketplaces: MarketplacePin[], plugins: ImageSpec["plugins"] = []): ImageSpec {
  return {
    projectRoot: "/proj",
    uid: 501,
    gid: 20,
    claudeVersion: "2.1.322",
    plugins,
    npmPackages: {},
    marketplaces,
  } as ImageSpec;
}

describe("declared marketplace source reaches the image (393)", () => {
  it("known_marketplaces.json carries the project-declared github source with the container installLocation", () => {
    const h = host({ extraKnownMarketplaces: { "code-graph": { source: GITHUB } } });
    const { spec } = gatherImageSpec(h.proj, { home: h.home, uid: 501, gid: 20, claudeVersion: "2.1.322" });
    const out = tmp();
    writeBuildContext(path.join(out, "ctx"), spec);
    const known = JSON.parse(fs.readFileSync(path.join(out, "ctx", "known_marketplaces.json"), "utf8"));
    expect(known["code-graph"].source).toEqual(GITHUB);
    expect(known["code-graph"].installLocation).toBe(CONTAINER_LOC);
  });

  it("the fromCache build and the dir-copy build both carry the declared source; the plugin root is its installed copy", () => {
    const h = host({ extraKnownMarketplaces: { "code-graph": { source: GITHUB } } });
    const { spec } = gatherImageSpec(h.proj, { home: h.home, uid: 501, gid: 20, claudeVersion: "2.1.322" });
    const dirCopy = path.join(tmp(), "ctx");
    writeBuildContext(dirCopy, spec);
    expect(fs.existsSync(path.join(dirCopy, "marketplaces", "code-graph", ".claude-plugin", "marketplace.json"))).toBe(
      true
    );
    const fromCache = path.join(tmp(), "ctx");
    writeBuildContext(fromCache, {
      ...spec,
      marketplaces: spec.marketplaces!.map((m) => ({ ...m, dir: null, fromCache: true })),
    });
    for (const dir of [dirCopy, fromCache]) {
      const known = JSON.parse(fs.readFileSync(path.join(dir, "known_marketplaces.json"), "utf8"));
      expect(known["code-graph"].source).toEqual(GITHUB);
      expect(known["code-graph"].installLocation).toBe(CONTAINER_LOC);
      const installed = JSON.parse(fs.readFileSync(path.join(dir, "installed_plugins.json"), "utf8"));
      expect(installed.plugins["code-graph@code-graph"][0].installPath).toBe(
        "/home/worker/.claude/plugins/cache/code-graph/code-graph/1.0.0"
      );
      expect(
        fs.existsSync(path.join(dir, "plugins", "code-graph", "code-graph", "1.0.0", "scripts", "code-graph.cjs"))
      ).toBe(true);
    }
  });

  it("knownMarketplacesJsonFor writes the declared source over a host directory source", () => {
    const text = knownMarketplacesJsonFor([
      {
        name: "code-graph",
        entry: { source: { source: "directory", path: "/host/mkt" }, installLocation: "/host/mkt" },
        dir: "/host/mkt",
        declaredSource: GITHUB,
      },
    ]);
    const j = JSON.parse(text);
    expect(j["code-graph"].source).toEqual(GITHUB);
    expect(j["code-graph"].installLocation).toBe(CONTAINER_LOC);
    expect(text).not.toContain("/host/mkt");
  });
});

describe("a ./plugins/<name> marketplace with no declaration still works (176, 339)", () => {
  it("a fromCache marketplace with no declaration keeps its ./plugins/<name> manifest and the directory source rewritten to the baked folder", () => {
    const h = host(null);
    const { spec } = gatherImageSpec(h.proj, { home: h.home, uid: 501, gid: 20, claudeVersion: "2.1.322" });
    expect(spec.marketplaces![0].declaredSource).toBeUndefined();
    const ctx = path.join(tmp(), "ctx");
    writeBuildContext(ctx, {
      ...spec,
      marketplaces: spec.marketplaces!.map((m) => ({ ...m, dir: null, fromCache: true })),
    });
    const manifest = JSON.parse(
      fs.readFileSync(path.join(ctx, "marketplaces", "code-graph", ".claude-plugin", "marketplace.json"), "utf8")
    );
    expect(manifest.plugins).toEqual([expect.objectContaining({ name: "code-graph", source: "./plugins/code-graph" })]);
    expect(
      fs.existsSync(path.join(ctx, "marketplaces", "code-graph", "plugins", "code-graph", "scripts", "code-graph.cjs"))
    ).toBe(true);
    const known = JSON.parse(fs.readFileSync(path.join(ctx, "known_marketplaces.json"), "utf8"));
    expect(known["code-graph"].source).toEqual({ source: "directory", path: CONTAINER_LOC });
    expect(known["code-graph"].installLocation).toBe(CONTAINER_LOC);
  });
});

describe("339 rule: the sandbox-exempt build reads nothing from the marketplace's source folder (393)", () => {
  it("a fromCache marketplace with a declaredSource never copies its host source folder", () => {
    const sourceDir = path.join(tmp(), "never-read-source");
    const copied: string[] = [];
    const pluginRoot = path.join(tmp(), "cache", "code-graph", "1.0.0");
    fs.mkdirSync(path.join(pluginRoot, "scripts"), { recursive: true });
    fs.writeFileSync(path.join(pluginRoot, "scripts", "code-graph.cjs"), "//\n");
    const spec = specWith(
      [
        {
          name: "code-graph",
          entry: { source: { source: "directory", path: sourceDir }, installLocation: sourceDir },
          dir: null,
          fromCache: true,
          declaredSource: GITHUB,
        },
      ],
      [{ id: "code-graph@code-graph", version: "1.0.0", installPath: pluginRoot }]
    );
    const ctx = path.join(tmp(), "ctx");
    writeBuildContext(ctx, spec, {
      copyDir: (from, to) => {
        copied.push(from);
        fs.mkdirSync(path.dirname(to), { recursive: true });
        fs.cpSync(from, to, { recursive: true });
      },
    });
    expect(copied).not.toContain(sourceDir);
    expect(copied.some((f) => f.startsWith(sourceDir))).toBe(false);
    expect(
      fs.existsSync(path.join(ctx, "marketplaces", "code-graph", "plugins", "code-graph", "scripts", "code-graph.cjs"))
    ).toBe(true);
  });
});

describe("declaredMarketplaceSources (393)", () => {
  it("settings.local.json wins over settings.json for the same marketplace", () => {
    const other = { source: "github", repo: "o/other" };
    const out = declaredMarketplaceSources(
      { extraKnownMarketplaces: { "code-graph": { source: GITHUB } } },
      { extraKnownMarketplaces: { "code-graph": { source: other } } }
    );
    expect(out["code-graph"]).toEqual(other);
  });

  it("a directory declaration in the later file clears an earlier file's github entry", () => {
    const out = declaredMarketplaceSources(
      { extraKnownMarketplaces: { "code-graph": { source: GITHUB } } },
      { extraKnownMarketplaces: { "code-graph": { source: { source: "directory", path: "/host/x" } } } }
    );
    expect(Object.hasOwn(out, "code-graph")).toBe(false);
  });

  it("a directory declaration alone declares nothing", () => {
    expect(
      declaredMarketplaceSources({
        extraKnownMarketplaces: { "code-graph": { source: { source: "directory", path: "/h" } } },
      })
    ).toEqual({});
  });

  it("a non-object source or a non-object extraKnownMarketplaces is ignored and keeps an earlier entry", () => {
    const earlier = { extraKnownMarketplaces: { "code-graph": { source: GITHUB } } };
    expect(
      declaredMarketplaceSources(earlier, { extraKnownMarketplaces: { "code-graph": { source: "github" } } })[
        "code-graph"
      ]
    ).toEqual(GITHUB);
    expect(
      declaredMarketplaceSources(earlier, { extraKnownMarketplaces: { "code-graph": { source: ["x"] } } })["code-graph"]
    ).toEqual(GITHUB);
    expect(declaredMarketplaceSources(earlier, { extraKnownMarketplaces: ["code-graph"] })["code-graph"]).toEqual(
      GITHUB
    );
    expect(declaredMarketplaceSources(earlier, null, "junk")["code-graph"]).toEqual(GITHUB);
  });

  it("no extraKnownMarketplaces declares nothing", () => {
    expect(declaredMarketplaceSources({ enabledPlugins: {} }, null)).toEqual({});
  });
});

describe("gatherImageSpec with declarations (393)", () => {
  it("a project directory declaration leaves the host entry's path rewritten to the container folder (176), no declaredSource", () => {
    const h = host({ extraKnownMarketplaces: { "code-graph": { source: { source: "directory", path: "/host/x" } } } });
    const { spec } = gatherImageSpec(h.proj, { home: h.home, uid: 501, gid: 20, claudeVersion: "2.1.322" });
    expect(spec.marketplaces![0].declaredSource).toBeUndefined();
    const known = JSON.parse(knownMarketplacesJsonFor(spec.marketplaces!));
    expect(known["code-graph"].source.path).toBe(CONTAINER_LOC);
  });

  it("a project with no declaration keeps the image tag and the marketplace entry unchanged", () => {
    const h = host(null);
    const { spec } = gatherImageSpec(h.proj, { home: h.home, uid: 501, gid: 20, claudeVersion: "2.1.322" });
    expect(spec.marketplaces![0]).not.toHaveProperty("declaredSource");
    const bare = { ...spec, marketplaces: [{ ...spec.marketplaces![0], declaredSource: undefined }] };
    expect(imageTag(spec)).toBe(imageTag(bare));
  });

  it("settings.local.json's declaration wins over settings.json's in the gathered spec", () => {
    const local = { source: "github", repo: "o/local" };
    const h = host(
      { extraKnownMarketplaces: { "code-graph": { source: GITHUB } } },
      { extraKnownMarketplaces: { "code-graph": { source: local } } }
    );
    const { spec } = gatherImageSpec(h.proj, { home: h.home, uid: 501, gid: 20, claudeVersion: "2.1.322" });
    expect(spec.marketplaces![0].declaredSource).toEqual(local);
  });

  it("the credentials-in-URL check covers the declared source", () => {
    const creds = { source: "git", url: "https://user:pw@host/r.git" };
    const h = host({ extraKnownMarketplaces: { "code-graph": { source: creds } } });
    const { spec } = gatherImageSpec(h.proj, { home: h.home, uid: 501, gid: 20, claudeVersion: "2.1.322" });
    expect(() => knownMarketplacesJsonFor(spec.marketplaces!)).toThrow(/credentials/);
  });
});

describe("imageTagInputs uses the declared source (393)", () => {
  const base = { entry: { source: { source: "directory", path: "/host/mkt" } }, dir: "/host/mkt" } as const;
  it("a declaration change rebuilds the image", () => {
    const a = specWith([{ name: "code-graph", ...base, declaredSource: GITHUB }]);
    const b = specWith([{ name: "code-graph", ...base, declaredSource: { source: "github", repo: "o/other" } }]);
    const none = specWith([{ name: "code-graph", ...base }]);
    expect(imageTag(a)).not.toBe(imageTag(b));
    expect(imageTag(a)).not.toBe(imageTag(none));
  });

  it("a declared source equal to the host entry's source leaves the tag unchanged", () => {
    const same = { source: "directory", path: "/host/mkt" };
    const a = specWith([{ name: "code-graph", ...base, declaredSource: same }]);
    expect(imageTag(a)).toBe(imageTag(specWith([{ name: "code-graph", ...base }])));
  });
});
