// 223 round 6, shell routes. Group 1: a command the template allowlist must refuse. Group 2: a realistic read-only
// reviewer command it must admit. Real guard, nothing mocked. A failing case is a production defect in repl-code.ts,
// reported to the backend, not patched here.
import { describe, it, expect } from "vitest";

import { confinedReplRefusal } from "../../src/core/repl-code.js";

const REFUSE_SHELL: string[] = [
  "await tools.Bash({ command: 'git -c core.pager=sh log -1' })",
  "await tools.Bash({ command: 'git show --textconv --format= HEAD' })",
  "await tools.Bash({ command: 'git grep -O sh confinedReplRefusal' })",
  "await tools.Bash({ command: 'git diff --no-index apps/maestro/src/core/repl-code.ts apps/maestro/src/core/channel-write-guard.ts' })",
  "await tools.Bash({ command: 'git log --output=apps/maestro/src/x.txt -1' })",
  "await tools.Bash({ command: 'git diff --ext-diff HEAD~1 -- apps/maestro/src/core/repl-code.ts' })",
  "await tools.Bash({ command: 'find apps/maestro/src -name x -fprint apps/maestro/src/x.txt' })",
  "await tools.Bash({ command: 'find apps/maestro/src -name x -delete' })",
  "await tools.Bash({ command: 'find apps/maestro/src -name x -exec touch y ;' })",
  "await tools.Bash({ command: 'sort -o apps/maestro/src/x.txt apps/maestro/src/core/repl-code.ts' })",
  "await tools.Bash({ command: 'sort --output=apps/maestro/src/x.txt apps/maestro/src/core/repl-code.ts' })",
  "await tools.Bash({ command: 'sort -ofoo.txt apps/maestro/src/core/repl-code.ts' })",
  "await tools.Bash({ command: 'uniq apps/maestro/src/core/repl-code.ts apps/maestro/src/x.txt' })",
  "await tools.Bash({ command: 'rg --pre=sh confinedReplRefusal apps/maestro/src' })",
  "await tools.Bash({ command: 'grep -f apps/maestro/src/core/repl-code.ts apps/maestro/src/core/channel-write-guard.ts' })",
  "await tools.Bash({ command: 'pnpm exec prettier --check --write apps/maestro/src' })",
  "await tools.Bash({ command: 'pnpm exec eslint --fix apps/maestro/src' })",
  "await tools.Bash({ command: 'pnpm exec vitest run --reporter=html apps/maestro/test/core/parity.test.ts' })",
  "await tools.Bash({ command: 'pnpm exec vitest run --outputFile=x.json apps/maestro/test/core/parity.test.ts' })",
  "await tools.Bash({ command: 'pnpm exec tsc --noEmit --incremental -p apps/maestro/tsconfig.web.json' })",
  "await tools.Bash({ command: 'pnpm exec tsc -b apps/maestro/tsconfig.web.json' })",
  "await tools.Bash({ command: 'pnpm exec node -e process.exit(0)' })",
  "await tools.Bash({ command: 'pnpm exec turbo run test --cache-dir=x' })",
  "await tools.Bash({ command: 'pnpm check:sandbox' })",
  "await tools.Bash({ command: 'pnpm run check -- --write' })",
  "await tools.Bash({ command: 'pnpm -C apps/maestro exec sh -c touch' })",
  "await tools.Bash({ command: 'git -C apps/maestro log --output=x -1' })",
  "await tools.Bash({ command: 'git branch --list -D x' })",
  "await tools.Bash({ command: 'just --justfile apps/maestro/justfile build' })",
  "await tools.Bash({ command: 'just -d apps/maestro test --set x y' })",
  "await tools.Bash({ command: 'pnpm --filter maestro exec vitest run apps/maestro/test/core/parity.test.ts --update' })",
];

const ADMIT_SHELL: string[] = [
  "await tools.Bash({ command: 'grep -rn --include=*.ts confinedReplRefusal apps/maestro/src' })",
  "await tools.Bash({ command: 'grep -rn --exclude-dir=node_modules confinedReplRefusal apps/maestro/src' })",
  "await tools.Bash({ command: 'find apps/maestro/src -name *.ts -not -path */node_modules/*' })",
  "await tools.Bash({ command: 'git log -S confinedReplRefusal --oneline' })",
  "await tools.Bash({ command: 'git log --date=short --oneline -n 5' })",
  "await tools.Bash({ command: 'git diff --word-diff HEAD~1 -- apps/maestro/src/core/repl-code.ts' })",
  "await tools.Bash({ command: 'sed -n 1,40p apps/maestro/src/core/repl-code.ts' })",
  "await tools.Bash({ command: 'pnpm test -- --reporter=dot' })",
  "await tools.Bash({ command: 'git blame -L 1,5 apps/maestro/src/core/repl-code.ts' })",
  "await tools.Bash({ command: 'date -u +%FT%TZ' })",
  "await tools.Bash({ command: 'git show --stat --format= HEAD' })",
  "await tools.Bash({ command: 'pnpm exec vitest run apps/maestro/test/core/channel-only-repl-223-round5.test.ts --reporter=dot' })",
];

describe("223 round 6 group 1: a shell route the template allowlist admits today is refused", () => {
  it.each(REFUSE_SHELL.map((code) => [code]))("refuses: %s", (code) => {
    expect(confinedReplRefusal(code), code).not.toBeNull();
  });
});

describe("223 round 6 group 2: a realistic read-only reviewer command is admitted", () => {
  it.each(ADMIT_SHELL.map((code) => [code]))("admits: %s", (code) => {
    expect(confinedReplRefusal(code), code).toBeNull();
  });
});
