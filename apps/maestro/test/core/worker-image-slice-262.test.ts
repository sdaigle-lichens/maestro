// `262`: the worker-image slice writes only worker_image and stores empty as absence.

import { describe, it, expect } from "vitest";
import { blankConfig, mergeSlice } from "../../src/core/config.js";

describe("mergeSlice worker-image (262)", () => {
  it("sets apt and rust, replaces them and removes the key when both are empty", () => {
    const base = { ...blankConfig(), worker_model: "haiku" };
    const set = mergeSlice(base, {
      sliceType: "worker-image",
      slice: { worker_image: { apt: ["jq"], rust: "1.80.0" } },
    });
    expect(set.worker_image).toEqual({ apt: ["jq"], rust: "1.80.0" });
    expect(set.worker_model).toBe("haiku");

    const aptOnly = mergeSlice(set, { sliceType: "worker-image", slice: { worker_image: { apt: ["g++"] } } });
    expect(aptOnly.worker_image).toEqual({ apt: ["g++"] });

    const cleared = mergeSlice(set, { sliceType: "worker-image", slice: { worker_image: { apt: [], rust: "" } } });
    expect("worker_image" in cleared).toBe(false);
  });

  it("keeps the node list (273) and a node-only setting is not an empty one", () => {
    const base = blankConfig();
    const set = mergeSlice(base, { sliceType: "worker-image", slice: { worker_image: { node: ["20"] } } });
    expect(set.worker_image).toEqual({ node: ["20"] });
    const cleared = mergeSlice(set, { sliceType: "worker-image", slice: { worker_image: {} } });
    expect("worker_image" in cleared).toBe(false);
  });

  it("other slices leave worker_image alone", () => {
    const base = { ...blankConfig(), worker_image: { apt: ["jq"] } };
    expect(mergeSlice(base, { sliceType: "task-routing", slice: { use_maestro_tasks: true } }).worker_image).toEqual({
      apt: ["jq"],
    });
  });
});
