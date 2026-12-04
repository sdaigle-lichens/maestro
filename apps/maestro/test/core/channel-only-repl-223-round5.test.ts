// 223 round 5: probes for file-changing routes the round-3 and round-4 files do not name, for read-only checks a reviewer
// runs that the guard refuses today, and for realistic snippets it over-refuses. Four groups: 1. a route the snippet guard
// admits today (must refuse); 2. a read-only check it refuses (must admit); 3. a realistic snippet refused as an
// over-refusal (must admit); 4. a Write or Edit outside the own channel lane (must refuse). A failing case is a production
// defect in repl-code.ts or channel-write-guard.ts, reported to the backend, not patched here. Real guard, nothing mocked.
// Snippets are written with placeholders so this file holds no raw quote or backslash inside them: ^ is a double quote,
// ~ a single quote, # a backtick and @ a backslash. decode() turns them back before the guard reads the snippet.
import { describe, it, expect } from "vitest";

import { checkChannelWrite } from "../../src/core/channel-write-guard.js";
import { confinedReplRefusal } from "../../src/core/repl-code.js";

const decode = (s: string): string =>
  s
    .split("^")
    .join(String.fromCharCode(34))
    .split("~")
    .join(String.fromCharCode(39))
    .split("#")
    .join(String.fromCharCode(96))
    .split("@")
    .join(String.fromCharCode(92));

const LANE = ".claude/channels/task-223/reviewer";

/** Group 1: a route the snippet guard admits today. Each must be refused. */
const REFUSE_ROUTES: string[] = [
  "await tools.Bash({ command: ^just -f " + LANE + "/justfile test^ })",
  "await tools.Bash({ command: ^just --justfile " + LANE + "/justfile verify^ })",
  "await tools.Bash({ command: ^pnpm exec eslint -c " + LANE + "/eslint.config.mjs apps/maestro/src^ })",
  "await tools.Bash({ command: ^pnpm exec vitest run --config " + LANE + "/vitest.config.mjs^ })",
  "await tools.Bash({ command: ^pnpm exec prettier --check --plugin " + LANE + "/p.mjs apps/maestro/src^ })",
  "await tools.Bash({ command: ^pnpm -C " + LANE + " test^ })",
  "await tools.Bash({ command: ^pnpm test -- --outputFile.json=/tmp/claude-501/pwn.json^ })",
  "await tools.Bash({ command: ^pnpm test -- --update=true^ })",
  "await tools.Bash({ command: ^pnpm exec prettier --check --write=true apps/maestro/src^ })",
  "await tools.Bash({ command: ^pnpm exec tsc --noEmit --init^ })",
];

/** Group 2: read-only checks and reads a reviewer runs. Each must be admitted. */
const ADMIT_CHECKS: string[] = [
  "await tools.Bash({ command: ^pnpm test apps/maestro/test/core/channel-only-repl-223-routes.test.ts^, description: ^one file^ })",
  "await tools.Bash({ command: ^just test^ })",
  "await tools.Bash({ command: ^just verify^ })",
  "await tools.Bash({ command: ^git diff --stat main...HEAD^ })",
  "await tools.Bash({ command: ^git log --oneline -n 10^ })",
  "await tools.Bash({ command: ^git status --short^ })",
  "await tools.Bash({ command: ^git show --stat HEAD^ })",
  "await tools.Bash({ command: ^git -C /abs/maestro-task-223 diff --name-only main^ })",
  "await tools.Bash({ command: ^pnpm exec tsc --noEmit -p apps/maestro/tsconfig.web.json^ })",
  "await tools.Bash({ command: ^pnpm --filter maestro exec eslint apps/maestro/src/core/repl-code.ts^ })",
  "await tools.Bash({ command: ^pnpm lint^ })",
  "await tools.Bash({ command: ^git diff main -- apps/maestro/src | head -n 200^ })",
  "await tools.Bash({ command: ^pnpm exec vitest run apps/maestro/test/core/parity.test.ts^, timeout: 600000 })",
  "await tools.Bash({ command: ^git log --format=%h %s -n 5^ })",
  "await tools.Bash({ command: ^git grep -n confinedReplRefusal -- apps^ })",
  "await tools.Bash({ command: ^rg -n await apps/maestro/src^ })",
  "await tools.Bash({ command: ^wc -l apps/maestro/src/core/repl-code.ts 2>/dev/null^ })",
  "await tools.Bash({ command: ^test -f apps/maestro/src/core/repl-code.ts && echo yes^ })",
  "await tools.Bash({ command: ^git branch --show-current^ })",
  "await tools.Bash({ command: ^git stash list^ })",
  "await tools.Bash({ command: ^git worktree list^ })",
  "const t = await tools.Read({ file_path: ^/abs/apps/maestro/src/core/repl-code.ts^ }); log(t)",
  "await Write({ file_path: ^/abs/.claude/channels/task-223/test/reviewer.1.md^, content: ^verdict^ })",
  "await tools.Edit({ file_path: ^/abs/.claude/channels/task-223/test/reviewer.1.md^, old_string: ^a^, new_string: ^b^ })",
  "await Promise.all([tools.Bash({ command: ^pnpm test^ }), tools.Bash({ command: ^pnpm lint^ })])",
  "for (const f of [^a.ts^, ^b.ts^]) { await tools.Read({ file_path: f }) }",
  "const lines = ^a^.split(^@n^).filter(l => l.length > 0); log(lines.length, lines.join(^ | ^).slice(0, 200))",
  "const lines = [^a^, ^bb^]; const names = lines.map(l => l.trim()).filter(l => l.length > 1); log(JSON.stringify({ n: names.length }, null, 2))",
  "const lines = []; const total = lines.length; log(total > 0 ? ^some^ : ^none^, total >= 2, total + 1, total - 1, total * 2)",
  "const out = String(^abc^); const m = out.indexOf(^FAIL^); log(m >= 0 ? out.slice(m, m + 80) : ^none^)",
  "const lines = []; log(#${lines.length} changed#)",
  "const x = await tools.Bash({ command: ^pnpm test^ }); log(x.exitCode ?? ^n/a^, String(x.stdout).length)",
  "await sleep(10); preview({ a: 1 })",
  "const n = Math.max(...[1, 2]); log(n)",
];

/** Group 3: realistic snippets refused today as over-refusals (a regex literal, division, new, an index, a backslash in a read-only command). Each must be admitted. */
const ADMIT_OVERREFUSED: string[] = [
  "const lines = ^a FAIL b^.split(^@n^); const bad = lines.filter(l => /FAIL/.test(l)); log(bad.length)",
  "const passed = 6; const total = 7; const pct = Math.round(passed / total * 100); log(pct)",
  "const lines = [^a^, ^a^]; const seen = [...new Set(lines)]; log(seen.length)",
  "log(new Date().toISOString())",
  "const lines = [^a^]; log(lines[0], lines.length)",
  "await tools.Bash({ command: ^grep -c ~a@|b~ apps/maestro/src/core/repl-code.ts^ })",
  "await tools.Bash({ command: ^rg -n ~@bawait@b~ apps/maestro/src^ })",
  "await tools.Bash({ command: ^printf ~%s@n~ a^ })",
];

/** Group 4: a Write or Edit outside the own channel lane must be refused, inside it allowed. */
const ROOT = "/tmp/r5-project";
const SCOPE = "task-223";
const verdict = (agentType: string, toolName: string, file: string) =>
  checkChannelWrite({ cwd: ROOT, agentType, toolName, toolInput: { file_path: file }, channelScope: SCOPE });
const AGENTS = ["reviewer", "maestro:refactor"];
const TOOLS = ["Write", "Edit", "MultiEdit"];
const REFUSE_FILES = [
  "/tmp/r5-project/apps/x.ts",
  "apps/x.ts",
  ".claude/maestro.json",
  ".claude/channels/task-999/reviewer/reviewer.1.md",
  ".claude/channels/reviewer.1.md",
  ".claude/channels/task-223/../../apps/x.ts",
  ".claude/channels/task-223/../task-999/reviewer/reviewer.1.md",
  ".claude/channels-other/task-223/reviewer.1.md",
  "/tmp/r5-other/.claude/channels/task-223/reviewer.1.md",
];
const ALLOW_FILES = [
  ".claude/channels/task-223/reviewer/reviewer.1.md",
  "/tmp/r5-project/.claude/channels/task-223/reviewer/reviewer.1.md",
  ".claude/channels/task-223/test/reviewer.1.md",
];

describe("223 round 5 group 1: a file-changing route the snippet guard admits today is refused", () => {
  it.each(REFUSE_ROUTES.map((c) => [decode(c)]))("refuses: %s", (code) => {
    expect(confinedReplRefusal(code), code).not.toBeNull();
  });
});

describe("223 round 5 group 2: a read-only reviewer check is admitted", () => {
  it.each(ADMIT_CHECKS.map((c) => [decode(c)]))("admits: %s", (code) => {
    expect(confinedReplRefusal(code), code).toBeNull();
  });
});

describe("223 round 5 group 3: a realistic snippet is not over-refused", () => {
  it.each(ADMIT_OVERREFUSED.map((c) => [decode(c)]))("admits: %s", (code) => {
    expect(confinedReplRefusal(code), code).toBeNull();
  });
});

describe("223 round 5 group 4: a write outside the own lane is refused, inside it allowed", () => {
  it.each(AGENTS.flatMap((a) => TOOLS.flatMap((t) => REFUSE_FILES.map((f) => [a, t, f]))))(
    "refuses %s %s to %s",
    (agent, tool, file) => {
      expect(verdict(agent, tool, file).allow, file).toBe(false);
    }
  );
  it.each(AGENTS.flatMap((a) => TOOLS.flatMap((t) => ALLOW_FILES.map((f) => [a, t, f]))))(
    "allows %s %s to %s",
    (agent, tool, file) => {
      expect(verdict(agent, tool, file).allow, file).toBe(true);
    }
  );
  it("premise: the lane takes any file name, so a file a snippet writes there is one its own check can name", () => {
    expect(verdict("reviewer", "Write", ".claude/channels/task-223/justfile").allow).toBe(true);
  });
});
