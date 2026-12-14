// QA round 2 for task 273: per-field diff probes (gaps beyond worker-image-273-qa.test.ts).
import { describe, expect, it } from "vitest";
import {
  EMPTY_TOOLCHAIN,
  diffTagInputs,
  imageTagInputs,
  missingImageMessage,
  parseWorkerImage,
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
const tc = (over: Record<string, unknown>) =>
  spec({ toolchain: { ...EMPTY_TOOLCHAIN, ...over } as ImageSpec["toolchain"] });

describe("QA 273 round 2: explicit null parses as absent", () => {
  it("apt, rust and node all null equal the empty setting", () => {
    expect(parseWorkerImage({ apt: null, rust: null, node: null })).toEqual({
      ok: true,
      setting: { apt: [], rust: null, node: [], dockerfile: null },
    });
  });
  it("apt null alone and rust null alone", () => {
    expect(parseWorkerImage({ apt: null })).toMatchObject({ ok: true, setting: { apt: [], rust: null, node: [] } });
    expect(parseWorkerImage({ rust: null })).toMatchObject({ ok: true, setting: { apt: [], rust: null, node: [] } });
  });
  it("explicit null still refuses a non-null wrong type for node", () => {
    expect(parseWorkerImage({ node: ["v20"] }).ok).toBe(false);
    expect(parseWorkerImage({ node: "20" }).ok).toBe(false);
  });
  it("null node with a valid apt keeps apt", () => {
    expect(parseWorkerImage({ apt: ["jq"], node: null })).toMatchObject({
      ok: true,
      setting: { apt: ["jq"], node: [] },
    });
  });
});

describe("QA 273 round 2: per-field diff gaps", () => {
  it("a field added inside toolchain is named with its dotted path", () => {
    const d = diffTagInputs(imageTagInputs(tc({ just: false })), imageTagInputs(tc({ just: true })));
    expect(d.join("\n")).toContain("toolchain.just");
    expect(d).toHaveLength(1);
  });
  it("a string array field gets +/- lines, not a full-array dump", () => {
    const d = diffTagInputs(
      imageTagInputs(tc({ extraApt: ["jq", "make"] })),
      imageTagInputs(tc({ extraApt: ["jq", "zstd"] }))
    );
    expect(d).toEqual([expect.stringMatching(/^toolchain\.extraApt: .*-make.*\+zstd/)]);
  });
  it("toolchain absent on the older side is compared against empty, every set field named", () => {
    const older = { projectRoot: "/x", claudeVersion: "2.1.322" };
    const d = diffTagInputs(older as Record<string, unknown>, imageTagInputs(tc({ rust: "1.80.0" })));
    expect(d.join("\n")).toContain("toolchain.rust");
  });
  it("toolchain absent on the current side is named as well", () => {
    const d = diffTagInputs(imageTagInputs(tc({ rust: "1.80.0" })), { projectRoot: "/x" } as Record<string, unknown>);
    expect(d.join("\n")).toContain("toolchain.rust");
  });
  it("a removed node major from an array with other content keeps the rest unnamed", () => {
    const d = diffTagInputs(imageTagInputs(tc({ node: ["20", "24"] })), imageTagInputs(tc({ node: ["24"] })));
    expect(d).toHaveLength(1);
    expect(d[0]).toContain("toolchain.node: -20");
    expect(d[0]).not.toContain("24");
  });
  it("a non-toolchain input change keeps the old 'a -> b' format and is not dotted", () => {
    const d = diffTagInputs(
      imageTagInputs(spec({ claudeVersion: "2.1.322" })),
      imageTagInputs(spec({ claudeVersion: "2.1.400" }))
    );
    expect(d).toHaveLength(1);
    expect(d[0]).toBe("claude: 2.1.322 -> 2.1.400");
  });
  it("identical inputs give no diff and the original message", () => {
    const inp = imageTagInputs(tc({ node: ["20"] }));
    expect(diffTagInputs(inp, inp)).toEqual([]);
    expect(missingImageMessage("t", { tag: "old", inputs: inp }, inp)).not.toContain("older image");
  });
  it("a long toolchain change still names every changed field (no cut-off)", () => {
    const older = tc({
      packageManager: "pnpm@9.15.0",
      playwright: "1.49.0",
      browsers: ["chromium", "firefox", "webkit"],
      apt: ["make", "g++", "git"],
      just: true,
      extraApt: ["jq", "libsqlite3-dev", "zstd"],
      rust: "1.80.0",
    });
    const current = tc({
      packageManager: "pnpm@9.15.0",
      playwright: "1.50.0",
      browsers: ["chromium", "firefox", "webkit"],
      apt: ["make", "g++", "git"],
      just: true,
      extraApt: ["jq", "libsqlite3-dev", "zstd"],
      rust: "1.81.0",
      node: ["20"],
    });
    const msg = missingImageMessage("t", { tag: "old", inputs: imageTagInputs(older) }, imageTagInputs(current));
    for (const f of ["toolchain.playwright", "toolchain.rust", "toolchain.node"]) expect(msg).toContain(f);
  });
});
