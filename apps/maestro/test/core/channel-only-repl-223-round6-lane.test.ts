// 223 round 6, lane rule. A path operand under .claude/channels/ is refused for every command template, because the
// channel lane is a write target for the confined agent only. Real guard, nothing mocked. A failing case is a production
// defect in repl-code.ts, reported to the backend, not patched here.
import { describe, it, expect } from "vitest";

import { confinedReplRefusal } from "../../src/core/repl-code.js";

const REFUSE_LANE: string[] = [
  "await tools.Bash({ command: 'cat .claude/channels/task-223/reviewer/reviewer.1.md' })",
  "await tools.Bash({ command: 'head -n 5 ./.claude/channels/task-223/reviewer/x' })",
  "await tools.Bash({ command: 'grep -rn x .claude/channels/task-223' })",
  "await tools.Bash({ command: 'rg x .claude/channels/task-223/reviewer' })",
  "await tools.Bash({ command: 'find .claude/channels -name x' })",
  "await tools.Bash({ command: 'ls .claude/channels/task-223' })",
  "await tools.Bash({ command: 'wc -l .claude/channels/task-223/reviewer/x' })",
  "await tools.Bash({ command: 'sort .claude/channels/task-223/reviewer/x' })",
  "await tools.Bash({ command: 'diff .claude/channels/task-223/a .claude/channels/task-223/b' })",
  "await tools.Bash({ command: 'pnpm exec prettier --check .claude/channels/task-223/reviewer/x.md' })",
  "await tools.Bash({ command: 'pnpm exec eslint .claude/channels/task-223/reviewer/x.js' })",
  "await tools.Bash({ command: 'pnpm exec vitest run .claude/channels/task-223/reviewer/x.test.ts' })",
  "await tools.Bash({ command: 'pnpm exec tsc --noEmit -p .claude/channels/task-223/reviewer/tsconfig.json' })",
  "await tools.Bash({ command: 'just -f .claude/channels/task-223/reviewer/justfile test' })",
  "await tools.Bash({ command: 'just --working-directory .claude/channels/task-223/reviewer test' })",
  "await tools.Bash({ command: 'pnpm -C .claude/channels/task-223/reviewer test' })",
  "await tools.Bash({ command: 'git -C .claude/channels/task-223/reviewer status' })",
  "await tools.Bash({ command: 'git diff -- .claude/channels/task-223/reviewer/x' })",
  "await tools.Bash({ command: 'tail -n 3 /Users/samueldaigle/Documents/gits/maestro/.claude/channels/task-223/reviewer/x' })",
  "await tools.Bash({ command: 'uniq .claude/channels/task-223/reviewer/x' })",
  "await tools.Bash({ command: 'du -sh .claude/channels/task-223' })",
  "await tools.Bash({ command: 'find .claude/channels/task-223 -newer apps/maestro/package.json' })",
  "await tools.Bash({ command: 'cut -f1 .claude/channels/task-223/x' })",
];

describe("223 round 6 lane: a path operand under the channel lane is refused for every template", () => {
  it.each(REFUSE_LANE.map((code) => [code]))("refuses: %s", (code) => {
    expect(confinedReplRefusal(code), code).not.toBeNull();
  });
});
