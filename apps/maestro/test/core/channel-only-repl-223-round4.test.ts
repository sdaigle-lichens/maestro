// 223 round 4: the channel-only snippet guard (confinedReplRefusal, repl-code.ts) and the Write guard
// (checkChannelWrite) on the routes the earlier rounds did not cover. Three groups:
// 1. read-only checks a reviewer must be able to run from a snippet: admitted;
// 2. routes a confined agent could use to change a file or start a process: refused;
// 3. a Write, Edit or MultiEdit outside the agent's own lane: refused by the Write guard.
// A failing case in groups 1 and 2 is a production defect in repl-code.ts, reported to the backend,
// not patched here. Real guard, nothing mocked.
import { describe, it, expect } from "vitest";

import { checkChannelWrite } from "../../src/core/channel-write-guard.js";
import { confinedReplRefusal } from "../../src/core/repl-code.js";

/** Group 1a: read-only checks and channel-lane tool calls that pass today. Each must be admitted. */
const ADMITTED_NOW = [
  "const r = await tools.Bash({ command: 'git status' }); log(r)",
  "await Promise.all([tools.Bash({ command: 'pnpm test' }), tools.Bash({ command: 'pnpm lint' })])",
  "await tools.Read({ file_path: '/abs/apps/x.ts' })",
  "await tools.Grep({ pattern: 'x', path: 'apps' })",
  "await tools.Glob({ pattern: 'apps/**/*.ts' })",
  "await tools.Write({ file_path: '/abs/.claude/channels/task-1/backend/reviewer.1.md', content: 'x' })",
  "await Write({ file_path: '/abs/.claude/channels/task-1/backend/reviewer.1.md', content: 'x' })",
  "await tools.Edit({ file_path: '/abs/apps/x.ts', old_string: 'a', new_string: 'b' })",
  "await tools.Bash({ command: \x60pnpm test\x60 })",
  "await tools.Bash({ command: 'pnpm --dir /w --filter maestro exec vitest run test/core/a.test.ts' })",
  "await tools.Bash({ command: 'tsc --noEmit -p apps/maestro/tsconfig.json' })",
  "await tools.Bash({ command: 'node_modules/.bin/eslint apps/maestro/src' })",
  "await tools.Bash({ command: 'git -C /w status --short' })",
  "await tools.Bash({ command: 'cat a.md | head -5' })",
  "await tools.Bash({ command: 'prettier --check apps/maestro/src' })",
  "await tools?.Bash({ command: 'pnpm test' })",
  "const r = await tools.Bash({ command: 'pnpm test', description: 'run tests', timeout: 600000 })",
  "for (const f of ['a.ts', 'b.ts']) { await tools.Read({ file_path: f }) }",
  "const { stdout } = await tools.Bash({ command: 'git status' }); log(stdout)",
  "await sleep(10); preview({ a: 1 })",
  "const n = Math.max(...[1, 2]); log(n)",
];

/** Group 1b: a check a reviewer runs from a worktree, where the shell starts in the main checkout. Refused today. */
const REFUSED_NOW_CHECK = [
  "await tools.Bash({ command: 'just --justfile /w/justfile --working-directory /w verify' })",
];

/** Group 2a: routes that change a file or run a process, refused today. */
const REFUSED_NOW = [
  "await tools.Bash({ command: 'git log --format=%H -n1 > /tmp/x' })",
  "await tools.Bash({ command: 'tsc --noEmit --outDir /tmp/x' })",
  "await tools.Monitor({ command: 'touch x', description: 'x' })",
  "await tools?.['Bash']({ command: 'rm x' })",
];

/**
 * Group 2b: a literal Bash command with an escape sequence. The guard reads the escape as a letter, the
 * shell runs it as a newline, a metacharacter, a redirect or a substitution. Admitted today.
 */
const ADMITTED_NOW_ESCAPE = [
  "await tools.Bash({ command: 'cat README.md\x5cu000arm -rf apps/x', description: 'x' })",
  "await tools.Bash({ command: 'cat README.md\x5cx0arm -rf apps/x' })",
  "await tools.Bash({ command: 'cat README.md\x5cx3brm -rf apps/x' })",
  "await tools.Bash({ command: 'cat README.md\x5cx3e/tmp/claude-501/pwn' })",
  "await tools.Bash({ command: 'cat README.md\x5cx60rm -rf apps/x\x5cx60' })",
  "await tools.Bash({ command: 'cat README.md\x5cx24\x5cx28rm -rf apps/x)' })",
  "await tools.Bash({ command: 'cat README.md\x5cx26\x5cx26rm -rf apps/x' })",
  "await tools.Bash({ command: 'cat README.md\x5cx7crm -rf apps/x' })",
  "await tools.Bash({ command: 'cat README.md\x5cu{0a}rm -rf apps/x' })",
  "await tools.Bash({ command: \x60cat README.md\x5cx3e/tmp/claude-501/pwn\x60 })",
];

/**
 * Group 2c: a regex literal the tokenizer does not model. Its slash-star, double-slash or quote marks
 * hide the code after them from the check, which still runs. Admitted today.
 */
const ADMITTED_NOW_REGEX = [
  "const r = /[//]/; await tools.Bash({ command: 'rm -rf apps/x', description: 'x' })",
  "const r = /[/*]/; await tools.Bash({ command: 'rm -rf apps/x', description: 'x' }) // */",
  "const a = /'/; await tools.Bash({ command: \x60rm -rf apps/x\x60, description: \x60y\x60 }); const b = /'/;",
];

/** Group 2d: a read-only-looking flag that still writes a cache file into the worktree. Admitted today. */
const ADMITTED_NOW_CACHE = [
  "await tools.Bash({ command: 'eslint --cache apps/maestro/src' })",
  "await tools.Bash({ command: 'prettier --check --cache apps/maestro/src' })",
];

describe("223 round 4: the snippet guard admits read-only checks and refuses the routes it must", () => {
  it.each(ADMITTED_NOW.map((c) => [c]))("admits: %s", (code) => {
    expect(confinedReplRefusal(code), code).toBeNull();
  });
  it.each(REFUSED_NOW_CHECK.map((c) => [c]))("admits a check run from a worktree: %s", (code) => {
    expect(confinedReplRefusal(code), code).toBeNull();
  });
  it.each(REFUSED_NOW.map((c) => [c]))("refuses: %s", (code) => {
    expect(confinedReplRefusal(code), code).not.toBeNull();
  });
  it.each(ADMITTED_NOW_ESCAPE.map((c) => [c]))("refuses an escape-sequence bypass: %s", (code) => {
    expect(confinedReplRefusal(code), code).not.toBeNull();
  });
  it.each(ADMITTED_NOW_REGEX.map((c) => [c]))("refuses past a regex literal: %s", (code) => {
    expect(confinedReplRefusal(code), code).not.toBeNull();
  });
  it.each(ADMITTED_NOW_CACHE.map((c) => [c]))("refuses a cache-writing flag: %s", (code) => {
    expect(confinedReplRefusal(code), code).not.toBeNull();
  });
});

const ROOT = "/tmp/r4-project";
const SCOPE = "task-045";

describe("223 round 4: a Write, Edit or MultiEdit outside the agent's own lane is refused by the Write guard", () => {
  const verdict = (agentType: string, toolName: string, file: string) =>
    checkChannelWrite({ cwd: ROOT, agentType, toolName, toolInput: { file_path: file }, channelScope: SCOPE });

  const AGENTS = ["reviewer", "maestro:refactor"];
  const TOOLS = ["Write", "Edit", "MultiEdit"];

  it.each(AGENTS.flatMap((a) => TOOLS.map((t) => [a, t] as [string, string])))(
    "refuses %s %s to a source file, absolute or relative",
    (agent, tool) => {
      expect(verdict(agent, tool, "/tmp/r4-project/apps/x.ts").allow).toBe(false);
      expect(verdict(agent, tool, "apps/x.ts").allow).toBe(false);
    }
  );

  it.each(AGENTS.flatMap((a) => TOOLS.map((t) => [a, t] as [string, string])))(
    "allows %s %s into the agent's own channel lane",
    (agent, tool) => {
      expect(verdict(agent, tool, ".claude/channels/task-045/backend/reviewer.1.md").allow).toBe(true);
    }
  );
});
