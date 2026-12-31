// `262`: the /maestro page edits worker_image (apt packages, a Rust version). No jsdom here, so the wiring
// is pinned at source level like the other renderer tests; the validation itself is parseWorkerImage in main.

import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const read = (rel: string) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), "utf8");
const ROUTE = read("../../src/renderer/src/components/maestro-settings/workers-section.tsx");
const MAIN = read("../../src/main/ipc.ts");

describe("the worker image card on /maestro (262)", () => {
  it("reads and saves through the worker-image IPC and re-renders from the returned value", () => {
    expect(ROUTE).toContain("window.maestro.data.workerImage()");
    expect(ROUTE).toContain("window.maestro.project.workerImageSetting.set({ apt, rust })");
    // `313`: loaded and saved through the shared settings-slice hook; the draft is rebuilt from main's returned value.
    expect(ROUTE).toContain("useSettingsSlice<WorkerImageData, { aptText: string; rust: string }>(");
    expect(ROUTE).toContain('toDraft: (value) => ({ aptText: value.apt.join(" "), rust: value.rust }),');
  });

  it("offers the apt list and the Rust version inputs", () => {
    expect(ROUTE).toContain('aria-label="Worker image apt packages"');
    expect(ROUTE).toContain('aria-label="Worker image Rust version"');
  });

  it("shows a stored value that fails validation instead of hiding it", () => {
    expect(ROUTE).toContain("saved.invalid");
  });

  it("mounts only when the runtime is installed and a project is viewed, and resets with the project", () => {
    expect(ROUTE).toContain("if (!status?.installed || !viewedRoot) return null;");
    expect(ROUTE).toMatch(/<Fragment key=\{viewedRoot\}>[^]*<WorkerImageCard viewedRoot=[^]*<\/Fragment>/);
  });

  it("main validates with the same parseWorkerImage the launcher uses and rejects with its message", () => {
    // `286`: through `workerImageView` / `workerImageSave`, which call parseWorkerImage (tested in test/core).
    expect(MAIN).toContain("return workerImageView(");
    expect(MAIN).toContain("const saved = workerImageSave(");
    expect(MAIN).toContain("if (!saved.ok) throw new Error(saved.message);");
    expect(MAIN).toContain('sliceType: "worker-image"');
  });

  it("shows the dockerfile fragment path read-only (286)", () => {
    expect(ROUTE).toContain('aria-label="Worker image Dockerfile fragment"');
    expect(ROUTE).toContain("{saved.dockerfile}");
    expect(ROUTE).not.toContain("workerImageSetting.set({ apt, rust, dockerfile");
  });
});
