import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  dockerfileFor,
  gatherImageSpec,
  imageTag,
  imageTagInputs,
  parseWorkerImage,
  diffTagInputs,
  withWorkerImage,
  EMPTY_TOOLCHAIN,
  type ImageSpec,
} from "../../src/core/worker-runtime.js";

function spec(extra: Partial<ImageSpec> = {}): ImageSpec {
  return {
    projectRoot: "/proj",
    uid: 1000,
    gid: 1000,
    claudeVersion: "2.1.322",
    plugins: [],
    npmPackages: {},
    ...extra,
  };
}

const setting = (apt: string[], rust: string | null) =>
  withWorkerImage(EMPTY_TOOLCHAIN, { apt, rust, node: [], dockerfile: null });

describe("worker_image setting (262)", () => {
  it("no setting: the Dockerfile and the tag inputs are what they were without the feature", () => {
    const plain = dockerfileFor(spec());
    expect(dockerfileFor(spec({ toolchain: setting([], null) }))).toBe(plain);
    expect(imageTag(spec({ toolchain: setting([], null) }))).toBe(imageTag(spec()));
    expect(JSON.stringify(imageTagInputs(spec({ toolchain: setting([], null) })))).not.toMatch(/extraApt|"rust"/);
    expect(plain).toContain("apt-get install -y --no-install-recommends git ca-certificates bash python3 jq \\");
    expect(plain).not.toMatch(/rustup|cargo/);
  });

  it("apt packages join the install line, sorted, and only for that spec", () => {
    const d = dockerfileFor(spec({ toolchain: setting(["jq", "libssl-dev"], null) }));
    expect(d).toContain("git ca-certificates bash python3 jq libssl-dev \\");
    expect(d).not.toMatch(/rustup/);
  });

  it("a Rust version installs that exact toolchain with rustup, with what it needs", () => {
    const d = dockerfileFor(spec({ toolchain: setting([], "1.80.0") }));
    expect(d).toContain("--default-toolchain 1.80.0");
    expect(d).toContain("curl gcc libc6-dev");
    expect(d).toContain("PATH=/usr/local/cargo/bin:${PATH}");
  });

  it("refuses an invalid apt name or Rust version, with a message, and never writes the Dockerfile", () => {
    for (const bad of ["jq; rm -rf /", "JQ", "a b", "x\nRUN evil", "j", "$(id)", 5]) {
      const r = parseWorkerImage({ apt: [bad] });
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.message).toContain("worker_image.apt");
    }
    for (const bad of ["1.80", "latest", "1.80.0 && x", 1.8, "stable"]) {
      const r = parseWorkerImage({ rust: bad });
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.message).toContain("worker_image.rust");
    }
    expect(parseWorkerImage("jq").ok).toBe(false);
    expect(parseWorkerImage({ pip: [] }).ok).toBe(false);
    expect(() => dockerfileFor(spec({ toolchain: { ...EMPTY_TOOLCHAIN, extraApt: ["jq; x"] } }))).toThrow(
      /not a plain/
    );
    expect(() => dockerfileFor(spec({ toolchain: { ...EMPTY_TOOLCHAIN, rust: "1.0.0\nRUN x" } }))).toThrow(
      /Rust version/
    );
  });

  it("accepts the empty and the valid forms", () => {
    expect(parseWorkerImage(undefined)).toEqual({
      ok: true,
      setting: { apt: [], rust: null, node: [], dockerfile: null },
    });
    expect(parseWorkerImage({ apt: ["jq", "jq", "g++"], rust: "1.80.0" })).toEqual({
      ok: true,
      setting: { apt: ["g++", "jq"], rust: "1.80.0", node: [], dockerfile: null },
    });
  });

  it("changing the setting changes the tag and names the input that differs (a rebuild is expected)", () => {
    const a = spec({ toolchain: setting(["jq"], null) });
    const b = spec({ toolchain: setting(["jq"], "1.80.0") });
    expect(imageTag(a)).not.toBe(imageTag(spec()));
    expect(imageTag(b)).not.toBe(imageTag(a));
    expect(diffTagInputs(imageTagInputs(a), imageTagInputs(b)).join("\n")).toContain("toolchain");
  });

  it("gatherImageSpec reads the setting and refuses an invalid one before any Dockerfile", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "w262-"));
    const g = { home: root, uid: 1, gid: 1, claudeVersion: "2.1.0" };
    const ok = gatherImageSpec(root, { ...g, workerImage: { apt: ["jq"], rust: "1.80.0" } });
    expect(ok.spec.toolchain?.extraApt).toEqual(["jq"]);
    expect(ok.spec.toolchain?.rust).toBe("1.80.0");
    expect(gatherImageSpec(root, g).spec.toolchain?.extraApt).toBeUndefined();
    expect(() => gatherImageSpec(root, { ...g, workerImage: { apt: ["bad name"] } })).toThrow(/worker_image.apt/);
  });
});
