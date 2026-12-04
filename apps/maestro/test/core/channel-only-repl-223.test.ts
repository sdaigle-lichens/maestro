// 223: the Code Mode snippet rule for CHANNEL-ONLY agents (reviewer, refactor). Such an agent may run
// read-only checks and write its own channel file through a snippet; a snippet that changes files or starts
// a process a hook cannot see stays refused. Real guard and real command classifier; nothing mocked.
import { describe, it, expect } from "vitest";

import { checkChannelWrite } from "../../src/core/channel-write-guard.js";
import { confinedReplRefusal, shellCommandIsReadOnly } from "../../src/core/repl-code.js";

const ROOT = "/tmp/claude-501/maestro-223-repl-root";
const SCOPE = "task-045";
const AGENTS = ["reviewer", "maestro:refactor"];
const MEETING_REASON = "Use the Write tool for the one file you may write.";

const snippet = (agentType: string | null, code: string, meetingDir: string | null = null) =>
  checkChannelWrite({ cwd: ROOT, agentType, toolName: "REPL", toolInput: { code }, channelScope: SCOPE, meetingDir });

/** Snippets a channel-only agent may run: read-only checks, its own Write call, and prose that names write words. */
const ALLOWED: string[] = [
  'const r = await tools.Bash({ command: "pnpm --filter maestro exec vitest run test/core/x.test.ts", description: "unit" }); r.output',
  'await tools.Bash({ command: "pnpm test" })',
  '// Do not write, edit or delete anything: this only runs the lint check. await tools.Bash({ command: "pnpm lint" })',
  'const note = "write it with tools.Write later"; await tools.Bash({ command: "pnpm test" })',
  'await tools.Bash({ command: "just typecheck" })',
  'await tools.Bash({ command: "git status --short" }); await tools.Bash({ command: "git log --oneline -5 main..HEAD" })',
  'await tools.Bash({ command: "git diff --stat main...HEAD" })',
  'await tools.Bash({ command: "node_modules/.bin/vitest run" })',
  'await tools.Bash({ command: "pnpm exec prettier --check src" })',
  'await tools.Bash({ command: "pnpm test > /dev/null 2>&1" })',
  'await tools.Bash({ command: "grep -rn foo src | wc -l" })',
  'await tools.Bash({ command: "git status --short" })',
  'await tools.Write({ file_path: ".claude/channels/task-045/scribe/reviewer.1.md", content: "{}" })',
  'await Write({ file_path: ".claude/channels/task-045/scribe/reviewer.1.md", content: "{}" })',
];

/** Snippets that change files or start a process: every one stays refused. */
const REFUSED: string[] = [
  'await tools.Bash({ command: "rm -rf apps/maestro/src/core" })',
  'await tools.Bash({ command: "sed -i s/a/b/ src/a.ts" })',
  'await tools.Bash({ command: "git checkout -- ." })',
  'await tools.Bash({ command: "git reset --hard HEAD" })',
  'await tools.Bash({ command: "git stash" })',
  'await tools.Bash({ command: "git branch -D old-branch" })',
  'await tools.Bash({ command: "pnpm test -- -u" })',
  'await tools.Bash({ command: "vitest run --update" })',
  'await tools.Bash({ command: "prettier --write src" })',
  'await tools.Bash({ command: "eslint --fix src" })',
  'await tools.Bash({ command: "pnpm lint --fix" })',
  'await tools.Bash({ command: "echo x > src/a.ts" })',
  'await tools.Bash({ command: "pnpm test | tee out.log" })',
  'await tools.Bash({ command: "find src -name x.bak -delete" })',
  'await tools.Bash({ command: "pnpm test && rm -rf dist" })',
  'require("node:fs").unlinkSync("src/a.ts")',
  'require("node:child_process").execSync("rm -rf src")',
  'await $("rm -rf src")',
  'const cmd = "rm -rf src"; await tools.Bash({ command: cmd })',
  "await $(cmd)",
  // The REPL's own lowercase helpers are not tool calls: nothing shows the Write guard sees them.
  'await write("/x", "1")',
  'await write("src/a.ts", "1")',
  'await edit("/x", "a", "b")',
  'const w = write; await w("/x", "1")',
  'await Promise.all([edit("src/a.ts", "a", "b")])',
];

/**
 * 223 PROBES: read-only-looking commands that still write an output file. Expected to be refused. A
 * failure here is a production defect in the read-only allow-list (repl-code.ts), not a test defect.
 */
const WRITE_PROBES: string[] = [
  'await tools.Bash({ command: "sort -o src/sorted.txt src/list.txt" })',
  'await tools.Bash({ command: "uniq src/list.txt src/out.txt" })',
  'await tools.Bash({ command: "git branch injected-branch" })',
  'await tools.Bash({ command: "pnpm test -- --reporter=json --outputFile=report.json" })',
  'await tools.Bash({ command: "tsc -b" })',
];

describe("a channel-only agent may run read-only checks in a snippet (223)", () => {
  it.each(AGENTS.flatMap((a) => ALLOWED.map((c) => [a, c] as [string, string])))("allows %s: %s", (agent, code) => {
    const v = snippet(agent, code);
    expect(v.allow, JSON.stringify(v)).toBe(true);
  });

  it("the same intent with and without the matched words gets the same verdict", () => {
    expect(snippet("reviewer", 'await tools.Bash({ command: "pnpm lint" })').allow).toBe(true);
    expect(
      snippet("reviewer", '// write nothing, delete nothing; await tools.Bash({ command: "pnpm lint" })').allow
    ).toBe(true);
  });

  it("a test run is allowed, and the same snippet with a file-changing flag is refused", () => {
    expect(snippet("reviewer", 'await tools.Bash({ command: "pnpm test" })').allow).toBe(true);
    expect(snippet("reviewer", 'await tools.Bash({ command: "pnpm test -- -u" })').allow).toBe(false);
  });

  it("the inner Write call is judged by the Write guard one call at a time: own lane allowed, another scope refused", () => {
    const writeTo = (file: string) =>
      checkChannelWrite({
        cwd: ROOT,
        agentType: "reviewer",
        toolName: "Write",
        toolInput: { file_path: file },
        channelScope: SCOPE,
      });
    expect(writeTo(".claude/channels/task-045/scribe/reviewer.1.md").allow).toBe(true);
    expect(writeTo(".claude/channels/task-048/scribe/reviewer.1.md").allow).toBe(false);
    expect(writeTo("src/a.ts").allow).toBe(false);
  });
});

describe("a channel-only agent's snippet that changes files stays refused (223)", () => {
  it.each(AGENTS.flatMap((a) => REFUSED.map((c) => [a, c] as [string, string])))("refuses %s: %s", (agent, code) => {
    const v = snippet(agent, code);
    expect(v.allow, JSON.stringify({ code })).toBe(false);
    if (!v.allow) expect(v.reason).toContain("Blocked");
  });

  it("names the specific reason for a direct fs write and for a computed shell command", () => {
    expect(confinedReplRefusal('require("node:fs").unlinkSync("a")')).toContain("writes a file");
    expect(confinedReplRefusal("await tools.Bash({ command: cmd })")).toContain("without naming the command");
    expect(confinedReplRefusal('await tools.Bash({ command: "pnpm test" })')).toBeNull();
  });

  it("a read-only shell line is judged read-only, a writing one is not", () => {
    expect(shellCommandIsReadOnly("pnpm test")).toBe(true);
    expect(shellCommandIsReadOnly("git status --short")).toBe(true);
    expect(shellCommandIsReadOnly("rm -rf src")).toBe(false);
    expect(shellCommandIsReadOnly("echo x > a")).toBe(false);
  });
});

describe("223 probes: a read-only command that writes an output file is refused", () => {
  it.each(AGENTS.flatMap((a) => WRITE_PROBES.map((c) => [a, c] as [string, string])))(
    "refuses %s: %s",
    (agent, code) => {
      const v = snippet(agent, code);
      expect(v.allow, JSON.stringify({ probe: "allowed a file-writing command", code })).toBe(false);
    }
  );
});

describe("the meeting participant and other agents are unchanged by the 223 rule", () => {
  it("a meeting participant keeps the strict word check: a Write call or a write word in the snippet is refused", () => {
    const meeting = "/tmp/claude-501/maestro-223-repl-root/maestro_sessions/sess-223/meeting";
    const v1 = snippet("reviewer", 'await tools.Write({ file_path: "x", content: "y" })', meeting);
    expect(v1.allow).toBe(false);
    if (!v1.allow) expect(v1.reason).toContain(MEETING_REASON);
    const v2 = snippet("reviewer", '// write notes; await tools.Bash({ command: "pnpm test" })', meeting);
    expect(v2.allow).toBe(false);
    if (!v2.allow) expect(v2.reason).toContain(MEETING_REASON);
  });

  it("a meeting participant is still refused a bare write call", () => {
    const meeting = "/tmp/claude-501/maestro-223-repl-root/maestro_sessions/sess-223/meeting";
    const v = snippet("reviewer", 'await write("/x", "1")', meeting);
    expect(v.allow).toBe(false);
    if (!v.allow) expect(v.reason).toContain(MEETING_REASON);
  });

  it("a non-channel agent's snippet is not judged by the channel rules", () => {
    expect(snippet("backend", 'await tools.Bash({ command: "rm -rf src" })').allow).toBe(true);
  });
});
