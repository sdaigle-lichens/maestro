import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const repo = path.resolve(__dirname, "../../../..");
const launcher = path.join(repo, "plugins/maestro/scripts/maestro-worker-runtime.cjs");
const lib = path.join(repo, "plugins/maestro/scripts/lib/maestro-worker-runtime.cjs");

describe("launcher and generated worker-runtime lib", () => {
  it("the generated lib exports every rt.<name> the launcher uses", () => {
    const used = [
      ...new Set([...readFileSync(launcher, "utf8").matchAll(/\brt\.([A-Za-z_][A-Za-z0-9_]*)/g)].map((m) => m[1])),
    ];
    const exported = createRequire(import.meta.url)(lib) as Record<string, unknown>;
    const missing = used.filter((n) => !(n in exported));
    expect(missing).toEqual([]);
    expect(typeof exported.workerPrepareArgs).toBe("function");
  });
});
