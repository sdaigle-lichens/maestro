// `262`: the /maestro page edits worker_image (apt packages, a Rust version). No jsdom here, so the wiring
// is pinned at source level like the other renderer tests; the validation itself is parseWorkerImage in main.

import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const read = (rel: string) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), "utf8");
const ROUTE = read("../../src/renderer/src/routes/maestro.tsx");
const MAIN = read("../../src/main/ipc.ts");

describe("the worker image card on /maestro (262)", () => {
  it("reads and saves through the worker-image IPC and re-renders from the returned value", () => {
    expect(ROUTE).toContain("window.maestro.data.workerImage()");
    expect(ROUTE).toContain("window.maestro.project.workerImageSetting.set({ apt, rust })");
    expect(ROUTE).toContain('setAptText(res.value.apt.join(" "))');
  });

  it("offers the apt list and the Rust version inputs", () => {
    expect(ROUTE).toContain('aria-label="Worker image apt packages"');
    expect(ROUTE).toContain('aria-label="Worker image Rust version"');
  });

  it("shows a stored value that fails validation instead of hiding it", () => {
    expect(ROUTE).toContain("saved.invalid");
  });

  it("mounts only when the runtime is installed and a project is viewed", () => {
    expect(ROUTE).toContain(
      "{status?.installed && viewedRoot && <WorkerImageCard key={viewedRoot} viewedRoot={viewedRoot} />}"
    );
  });

  it("main validates with the same parseWorkerImage the launcher uses and rejects with its message", () => {
    expect(MAIN).toContain("parseWorkerImage({");
    expect(MAIN).toContain("if (!parsed.ok) throw new Error(parsed.message);");
    expect(MAIN).toContain('sliceType: "worker-image"');
  });
});
