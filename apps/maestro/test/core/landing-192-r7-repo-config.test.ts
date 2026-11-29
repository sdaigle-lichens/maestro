// Task 192, test round 7: this repository's own `.claude/maestro.json` carries the code-graph landing
// settings (acceptance criterion 7 and the manager-direction note on the never-commit head file). Every
// other landing test writes its own fixture config, so this is the one place that reads the real file.

import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// apps/maestro/test/core -> the repository root.
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");

function landing(): Record<string, unknown> {
  const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, ".claude", "maestro.json"), "utf8"));
  return cfg.landing;
}

describe("this repo's landing settings name the code-graph paths", () => {
  it("auto-commits the code-graph output and config", () => {
    const paths = landing().auto_commit_paths as string[];
    expect(paths).toContain("scribe-output/**");
    expect(paths).toContain("scribe.config.json");
  });

  it("never commits the head file, and it is also covered by the auto-commit glob (so it must be the never-commit one)", () => {
    expect(landing().never_commit_paths).toEqual(["scribe-output/.update-skills.head"]);
    const auto = landing().auto_commit_paths as string[];
    expect(auto.some((glob) => glob === "scribe-output/**")).toBe(true);
  });

  it("waits on the refresh lock with a bounded timeout", () => {
    expect(landing().lock_files).toEqual(["scribe-output/.refresh-skills.lock"]);
    expect(landing().lock_timeout_seconds).toBeGreaterThan(0);
  });

  it("regenerates the AST output with a non-empty command", () => {
    const rules = landing().regenerate as Array<{ paths: string[]; command: string }>;
    const rule = rules.find((r) => r.paths.includes("scribe-output/*.ast.json"));
    expect(rule, "a regenerate rule for scribe-output/*.ast.json").toBeDefined();
    expect(rule!.command.trim().length).toBeGreaterThan(0);
  });
});
