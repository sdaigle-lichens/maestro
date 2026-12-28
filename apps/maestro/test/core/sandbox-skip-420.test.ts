// `420`: the sandbox skip helper (test/helpers/sandbox-skip.ts), its reporter and the summary line that keeps its count.
// Pure decisions in-process: each condition and each path case the helper names, the marker removed from the environment,
// and the count the reporter and the verify summary print. No process is spawned.
import { describe, it, expect } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  claudeTempRoots,
  currentSandboxFacts,
  insideClaudeTemp,
  rememberSandboxMarker,
  sandboxMarkerSeen,
  sandboxSkipReason,
  skippedName,
  type SandboxFacts,
} from "../helpers/sandbox-skip.js";
import { countSandboxSkips, sandboxSkipLine, SANDBOX_SKIP_TAG } from "../helpers/sandbox-skip-reporter.js";
import { summarizeVerifyOutput } from "../../src/core/verify-command.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const MARKER = Symbol.for("maestro.test.sandboxRuntime");
const facts = (over: Partial<SandboxFacts> = {}): SandboxFacts => ({
  sandboxed: false,
  tmpdir: "/var/folders/x/T",
  uid: 501,
  ...over,
});

describe("sandboxSkipReason: claude-temp (the fixtures sit in Claude Code's own temp folder)", () => {
  it.each([
    ["the claude root itself", "/tmp/claude"],
    ["a folder inside it", "/tmp/claude/x"],
    ["the per-uid folder", "/tmp/claude-501"],
    ["a folder inside the per-uid folder", "/tmp/claude-501/sim/abc"],
    ["the macOS /private form of the per-uid folder", "/private/tmp/claude-501/abc"],
    ["the macOS /private form of the claude root", "/private/tmp/claude/x"],
  ])("skips when the temp folder is %s", (_label, tmpdir) => {
    const reason = sandboxSkipReason("claude-temp", facts({ tmpdir }));
    expect(reason).toContain("Claude Code's own temp folder");
    expect(reason).toContain(tmpdir);
  });
  it("runs when the temp folder is the system's, sandboxed or not", () => {
    expect(sandboxSkipReason("claude-temp", facts({ tmpdir: "/var/folders/x/T" }))).toBeNull();
    expect(sandboxSkipReason("claude-temp", facts({ tmpdir: "/tmp", sandboxed: true }))).toBeNull();
  });
  it("does not match a folder that only starts with the same characters (/tmp/claude-5010 is not /tmp/claude-501)", () => {
    expect(sandboxSkipReason("claude-temp", facts({ tmpdir: "/tmp/claude-5010/x" }))).toBeNull();
    expect(sandboxSkipReason("claude-temp", facts({ tmpdir: "/tmp/claudes" }))).toBeNull();
  });
  it("with no uid (win32) only the uid-free roots count", () => {
    expect(sandboxSkipReason("claude-temp", facts({ tmpdir: "/tmp/claude-501/x", uid: null }))).toBeNull();
    expect(sandboxSkipReason("claude-temp", facts({ tmpdir: "/tmp/claude/x", uid: null }))).not.toBeNull();
  });
  it("a temp folder that is a symlink into Claude Code's folder counts (the realpath is checked)", () => {
    const uid = 501;
    const target = path.join("/tmp", "claude-" + uid, "sym420-" + process.pid);
    const link = path.join(os.tmpdir(), "sym420-link-" + process.pid);
    fs.mkdirSync(target, { recursive: true });
    fs.symlinkSync(target, link);
    try {
      expect(insideClaudeTemp(link, uid)).toBe(true);
      expect(sandboxSkipReason("claude-temp", facts({ tmpdir: link, uid }))).not.toBeNull();
    } finally {
      fs.rmSync(link, { force: true });
      fs.rmSync(target, { recursive: true, force: true });
    }
  });
  it("the roots include the uid-free /tmp/claude and its /private form, and the per-uid pair", () => {
    expect(claudeTempRoots(501)).toEqual(
      expect.arrayContaining(["/tmp/claude", "/private/tmp/claude", "/tmp/claude-501", "/private/tmp/claude-501"])
    );
    expect(claudeTempRoots(null)).toEqual(["/tmp/claude", "/private/tmp/claude"]);
  });
});

describe("sandboxSkipReason: sandbox (only the sandbox marker decides)", () => {
  it("skips inside the sandbox whatever the temp folder", () => {
    expect(sandboxSkipReason("sandbox", facts({ sandboxed: true, tmpdir: "/var/folders/x/T" }))).toBe(
      "this run is inside Claude Code's sandbox"
    );
    expect(sandboxSkipReason("sandbox", facts({ sandboxed: true, tmpdir: "/tmp/claude-501" }))).not.toBeNull();
  });
  it("runs outside the sandbox, even under Claude Code's temp folder", () => {
    expect(sandboxSkipReason("sandbox", facts({ sandboxed: false, tmpdir: "/tmp/claude-501" }))).toBeNull();
  });
});

describe("skippedName and the marker's removal", () => {
  it("names the skip with the tag, the reason and why it breaks there", () => {
    expect(skippedName("a test", "R", "W")).toBe(`a test ${SANDBOX_SKIP_TAG}R; W]`);
  });
  it("the sandbox marker is absent from process.env inside the tests, whatever the run was started with", () => {
    expect(process.env.SANDBOX_RUNTIME).toBeUndefined();
  });
  it("rememberSandboxMarker reads SANDBOX_RUNTIME=1 once, deletes it from the env it was given, and keeps the answer", () => {
    const prev = (globalThis as Record<symbol, unknown>)[MARKER];
    try {
      const env: NodeJS.ProcessEnv = { SANDBOX_RUNTIME: "1", KEEP: "x" };
      rememberSandboxMarker(env);
      expect(env).toEqual({ KEEP: "x" });
      expect(sandboxMarkerSeen()).toBe(true);
      const other: NodeJS.ProcessEnv = { SANDBOX_RUNTIME: "0" };
      rememberSandboxMarker(other);
      expect(other).toEqual({});
      expect(sandboxMarkerSeen()).toBe(false);
    } finally {
      (globalThis as Record<symbol, unknown>)[MARKER] = prev;
    }
  });
  it("currentSandboxFacts reports the remembered marker and this process's temp folder", () => {
    const f = currentSandboxFacts();
    expect(f.sandboxed).toBe(sandboxMarkerSeen());
    expect(f.tmpdir).toBe(os.tmpdir());
    expect(f.uid).toBe(typeof process.getuid === "function" ? process.getuid() : null);
  });
});

describe("the SANDBOX SKIPS count (reporter and verify summary)", () => {
  it("counts only tagged skipped tests", () => {
    const tests = [
      { name: `a ${SANDBOX_SKIP_TAG}r; w]`, state: "skipped" },
      { name: `b ${SANDBOX_SKIP_TAG}r; w]`, state: "passed" },
      { name: "c (skipped for another reason)", state: "skipped" },
      { name: "d", state: "passed" },
      { name: `e ${SANDBOX_SKIP_TAG}r; w]`, state: "skipped" },
    ];
    expect(countSandboxSkips(tests)).toBe(2);
    expect(countSandboxSkips([])).toBe(0);
  });
  it("the line names the count, with the plural only above one", () => {
    expect(sandboxSkipLine(22)).toMatch(/^SANDBOX SKIPS 22 — tests skipped /);
    expect(sandboxSkipLine(1)).toMatch(/^SANDBOX SKIPS 1 — test skipped /);
    expect(sandboxSkipLine(2)).toContain(".claude/rules/sandbox-skipped-tests.md");
  });
  const green = (extra: string[]) =>
    ["", " Test Files  6 passed (6)", "      Tests  122 passed | 25 skipped (147)", ...extra, "Duration 5s"].join("\n");
  it("a green run keeps the SANDBOX SKIPS line in the short summary, after the counts", () => {
    const out = summarizeVerifyOutput(green(["", sandboxSkipLine(22)]), 0);
    // The summary cuts a line past 240 characters; the count stays at its start.
    const kept = out.split("\n").filter((l) => l.startsWith("SANDBOX SKIPS 22 —"));
    expect(kept).toHaveLength(1);
    expect(kept[0].length).toBeLessThanOrEqual(243);
    expect(out).toContain("Tests  122 passed");
  });
  it("a turbo-prefixed line and an ANSI-coloured line are kept too", () => {
    const coloured = `\x1b[33m${sandboxSkipLine(3)}\x1b[39m`;
    const out = summarizeVerifyOutput(green(["maestro:test: " + sandboxSkipLine(3), coloured]), 0);
    expect(out).toContain("maestro:test: SANDBOX SKIPS 3");
    expect(out).toContain("SANDBOX SKIPS 3 —");
  });
  it("a red run keeps the line once, not twice, when the failure tail already holds it", () => {
    const tail = Array.from({ length: 30 }, (_, i) => `noise ${i}`);
    const out = summarizeVerifyOutput([...tail, sandboxSkipLine(4)].join("\n"), 1);
    expect(out.split("\n").filter((l) => l.includes("SANDBOX SKIPS")).length).toBe(1);
  });
  it("a green run with no skips prints no SANDBOX line", () => {
    expect(summarizeVerifyOutput(green([]), 0)).not.toContain("SANDBOX SKIPS");
  });
  it("at most two such lines are kept", () => {
    const out = summarizeVerifyOutput(green([sandboxSkipLine(1), sandboxSkipLine(2), sandboxSkipLine(3)]), 0);
    expect(out.split("\n").filter((l) => l.includes("SANDBOX SKIPS")).length).toBe(2);
  });
});

describe("the cache settings and the reporter's registration (420)", () => {
  it("turbo's test task declares SANDBOX_RUNTIME and TMPDIR, so a sandboxed run never replays an unsandboxed result", () => {
    const turbo = JSON.parse(fs.readFileSync(path.join(here, "../../../../turbo.json"), "utf8")) as {
      tasks: Record<string, { env?: string[] }>;
    };
    expect(turbo.tasks.test.env).toEqual(expect.arrayContaining(["SANDBOX_RUNTIME", "TMPDIR"]));
  });
  it("vitest's config registers the reporter beside the default one", () => {
    const cfg = fs.readFileSync(path.join(here, "../../vitest.config.ts"), "utf8");
    expect(cfg).toContain("./test/helpers/sandbox-skip-reporter.ts");
    expect(cfg).toMatch(/reporters:\s*\[\s*"default"/);
  });
  it("setup-isolation reads and removes the marker before any test module loads", () => {
    const setup = fs.readFileSync(path.join(here, "../../test/setup-isolation.ts"), "utf8");
    expect(setup).toContain("rememberSandboxMarker(process.env)");
  });
});

describe("the rule that gives the six-file line (420)", () => {
  it("lists the six test files the line runs and the paths they cover", () => {
    const rule = fs.readFileSync(path.join(here, "../../../../.claude/rules/sandbox-skipped-tests.md"), "utf8");
    for (const f of [
      "advance-branch-218",
      "docker-set-aside-388",
      "herdr-events-363",
      "pinned-image-prune-339",
      "pinned-tools-339",
      "user-settings-hidden-309",
    ])
      expect(rule).toContain(`test/core/${f}.test.ts`);
    expect(rule).toContain("env -u SANDBOX_RUNTIME");
    expect(rule).toContain("apps/maestro/src/core/protected-plugin.ts".replace("apps/maestro/", ""));
  });
});
