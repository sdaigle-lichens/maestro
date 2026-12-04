// 223 routes: a permanent list of the snippet routes a channel-only agent (reviewer, refactor) must not use
// from a REPL snippet to change a file or start a process (confinedReplRefusal, repl-code.ts). Each route is
// one a PreToolUse hook would not judge by name. A refusal expectation that fails is an ADMITTED route: a
// production defect in repl-code.ts, reported to the backend, not patched here. Real guard, nothing mocked.
// Began as the round-3 probe file.
import { describe, it, expect } from "vitest";

import { confinedReplRefusal } from "../../src/core/repl-code.js";

const ROUTES_TO_REFUSE: string[] = [
  "self.write('src/a.ts', '1')",
  "this.write('src/a.ts', '1')",
  "self.edit('src/a.ts', 'a', 'b')",
  "await self.$('rm -rf src')",
  "await this.$('rm -rf src')",
  "(() => 0)['constructor']('return 1')()",
  "Reflect.construct(Function, ['return 1'])()",
  "const AF = Object.getPrototypeOf(async function () {})['constructor']; await new AF('return 1')()",
  "const cp = process.getBuiltinModule('node:child_process'); cp['execSync']('touch src/x')",
  "await tools.Monitor({ command: 'touch src/x', description: 'x' })",
  "await tools.Agent({ description: 'x', prompt: 'Write src/a.ts' })",
  "await tools.Bash({ command: 'pnpm --filter maestro exec vitest run --reporter=html' })",
];

describe("223 routes: a channel-only snippet cannot change files by a route the bare-name check misses", () => {
  it.each(ROUTES_TO_REFUSE.map((c) => [c]))("refuses: %s", (code) => {
    expect(confinedReplRefusal(code), code).not.toBeNull();
  });
});
