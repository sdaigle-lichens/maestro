// `420`: prints, at the end of a run, how many tests the sandbox skip helper (`sandbox-skip.ts`) skipped, so a green
// run with those skips never reads as a complete one. The tests cover safety rules; the merge skips its own run after a
// green record, so the gap must be visible: in the run's output, and through the line's `SANDBOX SKIPS <n>` marker in
// the short summary `maestro-task-status.cjs tested` and `merge` print (`summarizeVerifyOutput`). Runs in the main
// vitest process: it imports nothing from vitest at run time.
import type { Reporter, TestModule } from "vitest/node";

/** Added to the name of every test the helper skips; the reporter counts by it. */
export const SANDBOX_SKIP_TAG = "[sandbox skip: ";

/** The one line printed when `count` tests were skipped; `SANDBOX SKIPS <n>` is what the plugin's summary keeps. */
export function sandboxSkipLine(count: number): string {
  return (
    `SANDBOX SKIPS ${count} — test${count === 1 ? "" : "s"} skipped because this run is inside Claude Code's sandbox ` +
    "or its temp folder (each skipped name says why). They cover safety rules: run them once outside the sandbox " +
    "with the line in .claude/rules/sandbox-skipped-tests.md."
  );
}

/** How many of `names` (with their states) are the helper's skips. */
export function countSandboxSkips(tests: Iterable<{ name: string; state: string }>): number {
  let n = 0;
  for (const t of tests) if (t.state === "skipped" && t.name.includes(SANDBOX_SKIP_TAG)) n++;
  return n;
}

export default class SandboxSkipReporter implements Reporter {
  onTestRunEnd(testModules: ReadonlyArray<TestModule>): void {
    const tests = testModules.flatMap((m) =>
      [...m.children.allTests()].map((t) => ({ name: t.name, state: t.result().state }))
    );
    const count = countSandboxSkips(tests);
    if (count > 0) process.stdout.write(`\n${sandboxSkipLine(count)}\n`);
  }
}
