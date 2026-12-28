import { defineConfig } from "vitest/config";
import { storybookTest } from "@storybook/addon-vitest/vitest-plugin";
import { playwright } from "@vitest/browser-playwright";
import tailwindcss from "@tailwindcss/vite";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const dirname = fileURLToPath(new URL(".", import.meta.url));

// macOS: `/usr/bin/git` is an `xcrun` shim that resolves the real git on every call. Inside a
// sandbox that cannot write `xcrun_db` it also fails to cache that lookup, so each of the thousands
// of git spawns the git-heavy tests make (directly, and from the scripts they run) pays it again.
// Putting the real developer tools first on PATH skips the shim; workers inherit this PATH.
function bypassXcodeShim(): void {
  if (process.platform !== "darwin") return;
  try {
    const dev = process.env.DEVELOPER_DIR || execFileSync("xcode-select", ["-p"], { encoding: "utf8" }).trim();
    const bin = path.join(dev, "usr", "bin");
    if (!fs.existsSync(path.join(bin, "git"))) return;
    const parts = (process.env.PATH ?? "").split(path.delimiter);
    if (!parts.includes(bin)) process.env.PATH = [bin, ...parts].join(path.delimiter);
  } catch {
    /* no developer tools to bypass to: keep the shim */
  }
}
bypassXcodeShim();

// 399: the pnpm this run was started by. A package manager sets `npm_execpath` to its own program for the scripts it
// runs, so under `pnpm` it is the real pnpm, whatever launcher (or none) sits on PATH. The tests replace HOME with an
// empty folder, and a launcher that keeps its pnpm in HOME then downloads it again on every start (seconds, and a
// failure offline). The tests start this program directly instead (verify-slot.test.ts). Found once, here, before any
// test runs. Only a pnpm program that answers `--version` counts; without one the tests keep PATH as it is.
function realPnpm(): void {
  const program = process.env.npm_execpath ?? "";
  if (!/^pnpm/.test(path.basename(program)) || !fs.existsSync(program)) return;
  try {
    // A JavaScript program is run by this node; a native one directly.
    const run = /\.[cm]?js$/.test(program) ? [process.execPath, program] : [program];
    // Asked from the filesystem root: in this repository, whose package.json pins a version, a pnpm of another
    // version would switch to the pinned one first.
    const cwd = path.parse(dirname).root;
    execFileSync(run[0] as string, [...run.slice(1), "--version"], { cwd, stdio: "ignore" });
    process.env.MAESTRO_TEST_PNPM = program;
  } catch {
    /* no working pnpm program found: keep PATH as it is */
  }
}
realPnpm();

// Two projects: the node unit tests (`pnpm test` runs only these) and the Storybook stories, which
// run in a real browser through the Storybook addon (the MCP's `test-run` tool, a11y included).
export default defineConfig({
  test: {
    // 420: the default output, then the count of tests the sandbox skip helper skipped (test/helpers/sandbox-skip.ts).
    reporters: ["default", "./test/helpers/sandbox-skip-reporter.ts"],
    projects: [
      {
        test: {
          name: "unit",
          environment: "node",
          include: ["test/**/*.test.ts"],
          // Pin HOME to a temp dir before any module computes `os.homedir()`-based defaults.
          setupFiles: ["test/setup-isolation.ts"],
          // The git-heavy tests spawn thousands of processes: under parallel load the 5 s default fails them.
          testTimeout: 60_000,
        },
      },
      {
        extends: true,
        plugins: [tailwindcss(), storybookTest({ configDir: `${dirname}.storybook` })],
        test: {
          name: "storybook",
          browser: { enabled: true, headless: true, provider: playwright({}), instances: [{ browser: "chromium" }] },
        },
      },
    ],
  },
});
