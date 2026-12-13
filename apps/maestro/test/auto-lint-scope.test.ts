import { afterAll, describe, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

// The Claude auto-lint-format hook and its scope check live at the repo root, outside any workspace
// package. They are tested here because this is the one vitest project the root `test` (turbo run
// test) and `verify` reach. The hook and the check run as real processes, against the real repo or
// against a small fixture repo built in the OS temp dir (TMPDIR in the sandbox): no mocks.

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const CHECK = path.join(REPO, "scripts", "check-auto-lint-scope.mjs");
const HOOK_CONFIG = path.join(".claude", "hooks", "auto-lint-format.json");
const HOOK_MODULE = path.join(REPO, ".claude", "hooks", "auto-lint-format.mjs");

type Rule = { match: string[]; ignore?: string[]; commands: string[]; cwd?: string };
type HookConfig = { ignore: string[]; rules: Rule[] };
const hookConfig = JSON.parse(fs.readFileSync(path.join(REPO, HOOK_CONFIG), "utf8")) as HookConfig;
const { rulesFor } = (await import(HOOK_MODULE)) as {
  rulesFor: (config: HookConfig, relPath: string) => Rule[];
};

const isLint = (rule: Rule) => rule.commands.some((c) => c.includes("lint-file"));
const isFormat = (rule: Rule) => rule.commands.some((c) => c.includes("format-file"));

describe("auto-lint-format hook scope (real config)", () => {
  it("gives scribe-output files no rules at all", () => {
    expect(rulesFor(hookConfig, "scribe-output/agent-fork-sync.ast.json")).toEqual([]);
    expect(rulesFor(hookConfig, "scribe-output/agent-fork-sync.enriched.json")).toEqual([]);
  });

  it("lints maestro-tasks.cjs without formatting it, and leaves the other generated libs alone", () => {
    const maestroTasks = rulesFor(hookConfig, "plugins/maestro/scripts/lib/maestro-tasks.cjs");
    expect(maestroTasks.some(isLint)).toBe(true);
    expect(maestroTasks.some(isFormat)).toBe(false);

    const generated = rulesFor(hookConfig, "plugins/maestro/scripts/lib/maestro-advance-branch.cjs");
    expect(generated).toEqual([]);
  });

  it("lints the eslint-config package's own files", () => {
    expect(rulesFor(hookConfig, "packages/eslint-config/node.js").some(isLint)).toBe(true);
  });

  it("gives the real routeTree.gen.ts path no rules", () => {
    expect(rulesFor(hookConfig, "apps/maestro/src/renderer/src/routeTree.gen.ts")).toEqual([]);
  });
});

describe("scripts/check-auto-lint-scope.mjs", () => {
  it("passes on the real repo: the hook's lint scope matches every ESLint config", () => {
    const result = spawnSync(process.execPath, [CHECK], { cwd: REPO, encoding: "utf8", timeout: 120_000 });
    expect(result.stderr).toBe("");
    expect(result.status).toBe(0);
    expect(result.stdout).toMatch(/check-auto-lint-scope: ok, \d+ files checked/);
  });

  describe("on a fixture repo", () => {
    const made: string[] = [];

    // A copy of the real hook config, check, hook and root/claude-fs ESLint configs, plus one
    // clean source file the claude-fs package lints. `edit` may change any of those before the run.
    const buildFixture = (edit: (dir: string) => void = () => {}): string => {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), "auto-lint-scope-"));
      made.push(dir);
      for (const rel of [
        "scripts/check-auto-lint-scope.mjs",
        ".claude/hooks/auto-lint-format.mjs",
        HOOK_CONFIG,
        "eslint.config.mjs",
        "packages/claude-fs/eslint.config.js",
        "packages/claude-fs/package.json",
      ]) {
        fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
        fs.copyFileSync(path.join(REPO, rel), path.join(dir, rel));
      }
      // ESLint and the @repo presets resolve from the real install, as they do in the repo.
      fs.symlinkSync(path.join(REPO, "node_modules"), path.join(dir, "node_modules"), "dir");
      fs.mkdirSync(path.join(dir, "packages", "claude-fs", "src"), { recursive: true });
      fs.writeFileSync(path.join(dir, "packages", "claude-fs", "src", "clean.ts"), "export const clean = 1;\n");
      spawnSync("git", ["init", "-q", dir], { encoding: "utf8" });
      edit(dir);
      return dir;
    };

    const runCheck = (dir: string) =>
      spawnSync(process.execPath, [path.join(dir, "scripts", "check-auto-lint-scope.mjs")], {
        cwd: dir,
        encoding: "utf8",
        timeout: 120_000,
      });

    afterAll(() => {
      for (const dir of made) fs.rmSync(dir, { recursive: true, force: true });
    });

    it("passes when the hook and the ESLint config agree", () => {
      const result = runCheck(buildFixture());
      expect(result.stderr).toBe("");
      expect(result.status).toBe(0);
      expect(result.stdout).toMatch(/ok, \d+ files checked/);
    });

    it("fails, naming both files, when an ESLint ignore is added without a hook change", () => {
      const dir = buildFixture((d) => {
        fs.writeFileSync(path.join(d, "packages/claude-fs/src/ignored.ts"), "export const ignored = 1;\n");
        fs.writeFileSync(
          path.join(d, "packages/claude-fs/eslint.config.js"),
          'import node from "@repo/eslint-config/node";\n\nexport default [{ ignores: ["src/ignored.ts"] }, ...node];\n'
        );
      });
      const result = runCheck(dir);
      expect(result.status).toBe(1);
      expect(result.stderr).toContain("packages/claude-fs/src/ignored.ts");
      expect(result.stderr).toContain(HOOK_CONFIG.split(path.sep).join("/"));
      expect(result.stderr).toContain("packages/claude-fs/eslint.config.js");
      expect(result.stderr).toContain('"NOT linted"');
    });

    it("fails, naming both files, when ESLint lints a file the hook has no lint rule for", () => {
      const dir = buildFixture((d) => {
        const config = JSON.parse(fs.readFileSync(path.join(d, HOOK_CONFIG), "utf8")) as HookConfig;
        config.rules = config.rules.filter((rule) => !rule.match.includes("packages/claude-fs/**/*.ts"));
        fs.writeFileSync(path.join(d, HOOK_CONFIG), JSON.stringify(config));
      });
      const result = runCheck(dir);
      expect(result.status).toBe(1);
      expect(result.stderr).toContain("packages/claude-fs/src/clean.ts");
      expect(result.stderr).toContain(HOOK_CONFIG.split(path.sep).join("/"));
      expect(result.stderr).toContain("packages/claude-fs/eslint.config.js");
    });
  });
});

describe("auto-lint-format hook on a scribe-output file (fixture repo)", () => {
  it("leaves the file's bytes unchanged and exits 0", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "auto-lint-scribe-"));
    try {
      for (const rel of [".claude/hooks/auto-lint-format.mjs", HOOK_CONFIG]) {
        fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
        fs.copyFileSync(path.join(REPO, rel), path.join(dir, rel));
      }
      fs.mkdirSync(path.join(dir, "scribe-output"));
      const file = path.join(dir, "scribe-output", "generated.ast.json");
      const original = '{"nodes":[{"id":"a","kind":"x"},{"id":"b","kind":"y"}],"edges":[],"generated":true}\n';
      fs.writeFileSync(file, original);

      const payload = JSON.stringify({ tool_input: { file_path: file }, cwd: dir });
      const result = spawnSync(process.execPath, [path.join(dir, ".claude", "hooks", "auto-lint-format.mjs")], {
        input: payload,
        encoding: "utf8",
        env: { ...process.env, CLAUDE_PROJECT_DIR: dir },
        timeout: 60_000,
      });
      expect(result.status).toBe(0);
      expect(result.stdout + result.stderr).toBe("");
      expect(fs.readFileSync(file, "utf8")).toBe(original);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
