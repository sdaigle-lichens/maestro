// 223 round 7, last sweep: more realistic read-only commands a reviewer runs. Each must be admitted. Real guard, nothing
// mocked. A failing case is a production defect in repl-code.ts, reported to the backend, not patched here.
import { describe, it, expect } from "vitest";

import { confinedReplRefusal } from "../../src/core/repl-code.js";

const ADMIT_SWEEP2: string[] = [
  "await tools.Bash({ command: 'git log --format=%H -n 1' })",
  "await tools.Bash({ command: 'git log -p -n 1 -- apps/maestro/src/core/repl-code.ts' })",
  "await tools.Bash({ command: 'git show HEAD --stat' })",
  "await tools.Bash({ command: 'git diff --cached --stat' })",
  "await tools.Bash({ command: 'git diff HEAD --name-status' })",
  "await tools.Bash({ command: 'git ls-tree -r --name-only HEAD apps/maestro/test/core' })",
  "await tools.Bash({ command: 'git rev-list --count HEAD' })",
  "await tools.Bash({ command: 'git merge-base HEAD main' })",
  "await tools.Bash({ command: 'git log --all --oneline -n 3' })",
  "await tools.Bash({ command: 'git cat-file -p HEAD:apps/maestro/package.json' })",
  "await tools.Bash({ command: 'rg -c confinedReplRefusal apps/maestro/src' })",
  "await tools.Bash({ command: 'rg --files apps/maestro/src/core' })",
  "await tools.Bash({ command: 'rg -n --hidden TODO apps/maestro/src' })",
  "await tools.Bash({ command: 'grep -n -i confinedReplRefusal apps/maestro/src/core/repl-code.ts' })",
  "await tools.Bash({ command: 'grep -w -n confinedReplRefusal apps/maestro/src/core/repl-code.ts' })",
  "await tools.Bash({ command: 'wc -c apps/maestro/src/core/repl-code.ts' })",
  "await tools.Bash({ command: 'file apps/maestro/src/core/repl-code.ts' })",
  "await tools.Bash({ command: 'stat apps/maestro/src/core/repl-code.ts' })",
  "await tools.Bash({ command: 'pwd' })",
  "await tools.Bash({ command: 'which pnpm' })",
  "await tools.Bash({ command: 'just --summary' })",
  "await tools.Bash({ command: 'sed -n 1,5p apps/maestro/src/core/repl-code.ts | head -n 3' })",
  "await tools.Bash({ command: 'head -c 200 apps/maestro/src/core/repl-code.ts' })",
  "await tools.Bash({ command: 'ls -1 apps/maestro/src/core' })",
  "await tools.Bash({ command: 'date +%s' })",
];

// Known over-refusals (accepted, task 223): realistic read-only commands the default-deny allowlist refuses on purpose.
// The decision is to keep the guard as it is. A confined agent that hits one uses Read, Grep or Glob instead, or ends blocked.
// Each case must stay refused; if one is admitted, this group fails and the decision needs a new look.
const KNOWN_OVER_REFUSALS: string[] = [
  "await tools.Bash({ command: 'git describe --tags --always' })",
  "await tools.Bash({ command: 'whoami' })",
  "await tools.Bash({ command: 'node --version' })",
  "await tools.Bash({ command: 'pnpm --version' })",
  "await tools.Bash({ command: 'pnpm list --depth 0' })",
  "await tools.Bash({ command: 'pnpm --filter maestro list' })",
  "await tools.Bash({ command: 'pnpm exec tsc --version' })",
  "await tools.Bash({ command: 'pnpm exec eslint --version' })",
  "await tools.Bash({ command: 'pnpm exec prettier --version' })",
  "await tools.Bash({ command: 'just --show test' })",
  "await tools.Bash({ command: 'sed -n /confinedReplRefusal/p apps/maestro/src/core/repl-code.ts' })",
  "await tools.Bash({ command: 'ls -l --all apps/maestro' })",
  "await tools.Bash({ command: 'find apps/maestro/src -type f -mtime -1' })",
];

describe("223 known over-refusals (accepted, task 223): a realistic read-only command stays refused by design", () => {
  it.each(KNOWN_OVER_REFUSALS.map((code) => [code]))("still refused (accepted): %s", (code) => {
    expect(confinedReplRefusal(code), code).not.toBeNull();
  });
});

describe("223 round 7 last sweep: a realistic read-only reviewer command is admitted", () => {
  it.each(ADMIT_SWEEP2.map((code) => [code]))("admits: %s", (code) => {
    expect(confinedReplRefusal(code), code).toBeNull();
  });
});
