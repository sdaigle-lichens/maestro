// QA for task 273: the trixie base, extra node majors in worker_image, the stale-image message and the card save.
// Gaps the implementer tests (worker-image-273.test.ts, worker-image-slice-262.test.ts) do not pin.

import { describe, expect, it } from "vitest";
import { blankConfig, mergeSlice } from "../../src/core/config.js";
import {
  EMPTY_TOOLCHAIN,
  EXTRA_NODE_DIR,
  dockerfileFor,
  diffTagInputs,
  imageTag,
  imageTagInputs,
  missingImageMessage,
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

const withNode = (node: string[]) => withWorkerImage(EMPTY_TOOLCHAIN, { apt: [], rust: null, node });
const ARABIC_TWENTY = String.fromCharCode(1634, 1632);

describe("QA 273: worker_image.node grammar edges", () => {
  it("an absent or null node key is the empty list (the payload grammar)", () => {
    expect(parseWorkerImage({ node: null })).toMatchObject({ ok: true, setting: { node: [] } });
  });

  it("refuses every malformed string form, including shell and whitespace tricks", () => {
    for (const bad of ["020", "1000", " 20", "20 ", "+20", "2.0", "20 AS x", "node:20", ARABIC_TWENTY, "2 0", "-20"]) {
      expect(parseWorkerImage({ node: [bad] }).ok, bad).toBe(false);
    }
  });

  it("accepts the boundary majors 10 and 999", () => {
    expect(parseWorkerImage({ node: ["10", "999"] })).toMatchObject({ ok: true, setting: { node: ["10", "999"] } });
  });

  it("the Dockerfile builder refuses hand-built node input that parse would refuse", () => {
    for (const bad of [["22"], ["v20"], ["7"], ["20 AS x"], [20]]) {
      expect(
        () => dockerfileFor(spec({ toolchain: { ...EMPTY_TOOLCHAIN, node: bad as unknown as string[] } })),
        String(bad)
      ).toThrow(/worker_image/);
    }
  });
});

describe("QA 273: the stale-image message names a node change", () => {
  it("names the node change when the older image had a long toolchain", () => {
    const older = spec({
      toolchain: {
        ...EMPTY_TOOLCHAIN,
        packageManager: "pnpm@9.15.0",
        playwright: "1.49.0",
        browsers: ["chromium", "firefox"],
        apt: ["make", "g++"],
        just: true,
        extraApt: ["jq", "libsqlite3-dev"],
        rust: "1.80.0",
      },
    });
    const current = spec({ toolchain: { ...older.toolchain!, node: ["20"] } });
    const msg = missingImageMessage(
      "maestro-worker:abc",
      { tag: "maestro-worker:old", inputs: imageTagInputs(older) },
      imageTagInputs(current)
    );
    expect(msg).toContain("older image maestro-worker:old");
    expect(msg).toContain("toolchain.node");
    expect(msg).toContain("20");
  });

  it("names the git source (base image) change", () => {
    const older = spec({ baseImage: "node:22-bookworm-slim" });
    const msg = missingImageMessage("t", { tag: "old", inputs: imageTagInputs(older) }, imageTagInputs(spec()));
    expect(msg).toContain("node:22-bookworm-slim");
    expect(msg).toContain("node:22-trixie-slim");
  });

  it("a removed node major is named as removed", () => {
    const d = diffTagInputs(
      imageTagInputs(spec({ toolchain: withNode(["20", "24"]) })),
      imageTagInputs(spec({ toolchain: withNode(["24"]) }))
    );
    expect(d.join("\n")).toContain("toolchain");
    expect(d.join("\n")).toContain("toolchain.node: -20");
  });
});

describe("QA 273: the Dockerfile keeps everything else on the trixie base", () => {
  it("combined node + rust + apt + just + playwright: every line survives, node COPY before the claude install", () => {
    const d = dockerfileFor(
      spec({
        toolchain: withWorkerImage(
          { ...EMPTY_TOOLCHAIN, just: true, playwright: "1.49.0", browsers: ["chromium"] },
          { apt: ["jq"], rust: "1.80.0", node: ["20", "24"] }
        ),
      })
    );
    expect(d.split("\n")[0]).toBe("FROM node:22-trixie-slim");
    expect(d).toMatch(/apt-get install -y --no-install-recommends [^\n]*\bgit\b[^\n]*\bpython3\b[^\n]*\bjq\b/);
    expect(d).toContain("--default-toolchain 1.80.0");
    expect(d).toContain("rust-just@1.59.0");
    expect(d).toContain("@anthropic-ai/claude-code@2.1.322");
    expect(d).toContain("playwright@1.49.0");
    expect(d).toContain("COPY --from=node:20-trixie-slim /usr/local/ " + EXTRA_NODE_DIR + "/20/");
    expect(d).toContain("COPY --from=node:24-trixie-slim /usr/local/ " + EXTRA_NODE_DIR + "/24/");
  });

  it("the extra node COPY lines appear before the first USER directive", () => {
    const d = dockerfileFor(spec({ toolchain: withNode(["20"]) }));
    const copy = d.indexOf("node:20-trixie-slim");
    const user = d.search(/^USER /m);
    expect(copy).toBeGreaterThan(0);
    if (user >= 0) expect(copy).toBeLessThan(user);
  });
});

describe("QA 273: the card save keeps node when apt and rust are cleared", () => {
  it("clearing apt and rust on the card leaves a stored node list in place", () => {
    const base = { ...blankConfig(), worker_image: { apt: ["jq"], rust: "1.80.0", node: ["20"] } };
    const cleared = mergeSlice(base, {
      sliceType: "worker-image",
      slice: { worker_image: { apt: [], rust: "", node: ["20"] } },
    });
    expect(cleared.worker_image).toEqual({ node: ["20"] });
  });
});

describe("QA 273: same-class probes for the truncated stale diff", () => {
  const longOlder = spec({
    toolchain: {
      ...EMPTY_TOOLCHAIN,
      packageManager: "pnpm@9.15.0",
      playwright: "1.49.0",
      browsers: ["chromium", "firefox"],
      apt: ["make", "g++"],
      just: true,
      extraApt: ["jq", "libsqlite3-dev"],
      rust: "1.80.0",
    },
  });
  it("a rust version bump in a long toolchain names the new version", () => {
    const current = spec({ toolchain: { ...longOlder.toolchain!, rust: "1.81.0" } });
    const msg = missingImageMessage("t", { tag: "old", inputs: imageTagInputs(longOlder) }, imageTagInputs(current));
    expect(msg).toContain("1.81.0");
  });
  it("an extra apt package added to a long toolchain is named", () => {
    const current = spec({ toolchain: { ...longOlder.toolchain!, extraApt: ["jq", "libsqlite3-dev", "zstd"] } });
    const msg = missingImageMessage("t", { tag: "old", inputs: imageTagInputs(longOlder) }, imageTagInputs(current));
    expect(msg).toContain("zstd");
  });
});

describe("QA 273: tag stability", () => {
  it("the same node set in another order or with repeats gives the same tag", () => {
    const a = parseWorkerImage({ node: ["24", "20"] });
    const b = parseWorkerImage({ node: ["20", "24", "20"] });
    expect(a.ok && b.ok).toBe(true);
    if (!a.ok || !b.ok) return;
    expect(imageTag(spec({ toolchain: withWorkerImage(EMPTY_TOOLCHAIN, a.setting) }))).toBe(
      imageTag(spec({ toolchain: withWorkerImage(EMPTY_TOOLCHAIN, b.setting) }))
    );
  });
});
