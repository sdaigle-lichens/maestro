import { describe, expect, it } from "vitest";
import {
  BASE_IMAGE,
  EMPTY_TOOLCHAIN,
  EXTRA_NODE_DIR,
  dockerfileFor,
  diffTagInputs,
  imageTag,
  imageTagInputs,
  parseWorkerImage,
  withWorkerImage,
  type ImageSpec,
} from "../../src/core/worker-runtime.js";

function spec(extra: Partial<ImageSpec> = {}): ImageSpec {
  return {
    projectRoot: "/home/u/proj",
    uid: 1000,
    gid: 1000,
    claudeVersion: "2.1.322",
    plugins: [],
    npmPackages: {},
    ...extra,
  };
}

const withNode = (node: string[]) => withWorkerImage(EMPTY_TOOLCHAIN, { apt: [], rust: null, node, dockerfile: null });

describe("git 2.42+ and extra node versions in the worker image (273)", () => {
  it("the base image is Debian trixie (bookworm has git 2.39 and backports has no git)", () => {
    expect(BASE_IMAGE).toBe("node:22-trixie-slim");
    expect(dockerfileFor(spec()).split("\n")[0]).toBe("FROM node:22-trixie-slim");
  });

  it("everything the image provided before is still installed", () => {
    const d = dockerfileFor(spec({ toolchain: { ...EMPTY_TOOLCHAIN, just: true, extraApt: ["jq"], rust: "1.80.0" } }));
    expect(d).toMatch(/apt-get install -y --no-install-recommends [^\n]*\bgit\b[^\n]*\bpython3\b/);
    expect(d).toContain("@anthropic-ai/claude-code@2.1.322");
    expect(d).toContain("rust-just@");
    expect(d).toContain("--default-toolchain 1.80.0");
    expect(d).toContain("jq");
  });

  it("no node list: no extra node lines, and the node setting is empty", () => {
    expect(dockerfileFor(spec())).not.toContain(EXTRA_NODE_DIR);
    expect(parseWorkerImage({ apt: ["jq"] })).toMatchObject({ ok: true, setting: { node: [] } });
  });

  it("each listed major is copied from the official image to /opt/node/<major>, sorted by version, PATH untouched", () => {
    const d = dockerfileFor(spec({ toolchain: withNode(["24", "20"]) }));
    const a = d.indexOf("COPY --from=node:20-trixie-slim /usr/local/ /opt/node/20/");
    const b = d.indexOf("COPY --from=node:24-trixie-slim /usr/local/ /opt/node/24/");
    expect(a).toBeGreaterThan(0);
    expect(b).toBeGreaterThan(a);
    expect(d).not.toMatch(/ENV[^\n]*PATH=[^\n]*\/opt\/node/);
  });

  it("accepts a list of majors, merges repeats and sorts numerically", () => {
    expect(parseWorkerImage({ node: ["24", "20", "20", "100"] })).toMatchObject({
      ok: true,
      setting: { node: ["20", "24", "100"] },
    });
  });

  it("refuses a malformed entry with the fix, and the Dockerfile builder refuses it too", () => {
    for (const bad of [20, "v20", "20.1", "0", "7", "20; RUN x", "", "lts", null, "22"]) {
      const r = parseWorkerImage({ node: [bad] });
      expect(r.ok).toBe(false);
      if (!r.ok) {
        expect(r.message).toContain("worker_image.node");
        expect(r.message).toContain("Fix `worker_image`");
      }
    }
    expect(parseWorkerImage({ node: "20" }).ok).toBe(false);
    expect(() => dockerfileFor(spec({ toolchain: { ...EMPTY_TOOLCHAIN, node: ["20\nRUN x"] } }))).toThrow(
      /worker_image\.node/
    );
  });

  it("changing the node list changes the tag and the stale-image message names it", () => {
    const a = spec({ toolchain: withNode(["20"]) });
    const b = spec({ toolchain: withNode(["20", "24"]) });
    expect(imageTag(a)).not.toBe(imageTag(spec()));
    expect(imageTag(b)).not.toBe(imageTag(a));
    expect(diffTagInputs(imageTagInputs(a), imageTagInputs(b)).join("\n")).toContain("toolchain");
  });

  it("an explicit null is the same as absent for apt, rust, node and dockerfile", () => {
    expect(parseWorkerImage({ apt: null, rust: null, node: null, dockerfile: null })).toEqual({
      ok: true,
      setting: { apt: [], rust: null, node: [], dockerfile: null },
    });
  });

  it("the base image is a tag input, so moving off bookworm changes the tag", () => {
    expect(imageTag(spec({ baseImage: "node:22-bookworm-slim" }))).not.toBe(imageTag(spec()));
  });
});
