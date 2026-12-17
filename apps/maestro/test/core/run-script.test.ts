// The in-process runner (test/helpers/run-script.ts) against real processes: every listed script gives
// the same exit code, output and files both ways, nothing leaks from a run, and what the runner cannot
// reproduce throws.

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import ts from "typescript";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { pinnedEnv } from "../helpers/env.js";
import { IN_PROCESS, runScript, runScriptOrThrow, type RunOptions } from "../helpers/run-script.js";

const SCRIPTS = path.resolve(__dirname, "../../../../plugins/maestro/scripts");
/** Under MAESTRO_TEST_SPAWN=1 the runner only spawns, so its in-process limits do not apply. */
const inProcess = it.skipIf(process.env.MAESTRO_TEST_SPAWN === "1");

/**
 * The one difference the macOS sandbox makes here: a child started as a bare `node` reports `process.execPath`
 * as the word "node", not as a path (measured inside the sandbox: `spawnSync("node", ["-p", "process.execPath"])`
 * prints `node`; the in-process run has the full path). A script that prints its own execPath, in an error
 * message say, then differs between the two runs by that word alone. Detected from the child itself, not from
 * a sandbox variable: where a bare `node` reports its full path, nothing is skipped and the comparison is unchanged.
 */
const bareNodeReportsName = (() => {
  const r = spawnSync("node", ["-p", "process.execPath"], { encoding: "utf8" });
  return r.status === 0 && !path.isAbsolute(r.stdout.trim());
})();
/** Listed scripts that spawn `process.execPath` and print the failure: maestro-sandbox-allow.cjs's user-settings check. */
const PRINTS_EXEC_PATH: ReadonlySet<string> = new Set(["maestro-sandbox-allow.cjs"]);
const SANDBOX_EXEC_PATH_NOTE =
  'inside the macOS sandbox a child started as `node` reports its process.execPath as "node", not its path (the sandbox ' +
  "hides the path), so this script's error message names a different node than the in-process run; outside the sandbox this case runs";

let tmp: string;
let project: string;
let home: string;

beforeAll(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "run-script-")));
  project = path.join(tmp, "project");
  home = path.join(tmp, "home");
});
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

function reset(): void {
  for (const dir of [project, home]) {
    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(dir, { recursive: true });
  }
}
beforeEach(reset);

/** Node's own notice that SQLite is experimental: a process prints it once, so a run in-process does not. */
const NODE_WARNING = /^\(node:\d+\) ExperimentalWarning: .*\n\(Use `node --trace-warnings.*\n/gm;

const real = (argv: [string, ...string[]], opts: RunOptions) => {
  const { status, stdout, stderr } = spawnSync("node", argv, { ...opts, encoding: "utf8" });
  return { status, stdout, stderr };
};

/** A script of our own under a listed name, so the runner takes it in-process. */
function script(body: string, lib?: string): string {
  const file = path.join(project, "maestro-epic.cjs");
  fs.writeFileSync(file, `#!/usr/bin/env node\n${body}`);
  if (lib) fs.writeFileSync(path.join(project, "lib.cjs"), lib);
  return file;
}

const tree = () =>
  (fs.readdirSync(project, { recursive: true }) as string[])
    .filter((f) => fs.statSync(path.join(project, f)).isFile())
    .sort();

describe("every listed script: in-process equals a real process", () => {
  for (const name of IN_PROCESS) {
    const cases = name.includes("install") ? [["PROJECT"], ["--nope"]] : [[], ["nope"], ["PROJECT"]];
    // Only a script whose output carries process.execPath can differ by the sandbox's bare-"node" name.
    const skipNote = bareNodeReportsName && PRINTS_EXEC_PATH.has(name) ? SANDBOX_EXEC_PATH_NOTE : undefined;
    it(name, (ctx) => {
      if (skipNote) ctx.skip(skipNote);
      for (const raw of cases) {
        const args = raw.map((a) => (a === "PROJECT" ? project : a));
        const opts = { cwd: project, env: pinnedEnv(home, { CLAUDE_PROJECT_DIR: project }), input: "" };
        const run = (how: typeof real) => {
          reset();
          const { status, stdout, stderr } = how([path.join(SCRIPTS, name), ...args], opts);
          return { args, status, stdout, stderr: stderr.replace(NODE_WARNING, ""), files: tree() };
        };
        expect(run(runScript)).toEqual(run(real));
      }
    });
  }
});

describe("the process a script sees", () => {
  it("argv, env, cwd, stdin, __filename and require.main match a real process", () => {
    const file = script(
      `const os = require("os"); const lib = require("./lib.cjs");
       const stdin = require("fs").readFileSync(0, "utf8");
       console.log(JSON.stringify([process.argv.slice(1), process.env.ONLY, process.env.HOME, os.homedir(), process.cwd(), stdin, __filename, __dirname, require.main === module, lib]));
       console.error("%s!", "warn"); process.exitCode = 3;`,
      `module.exports = { main: require.main === module, home: require("os").homedir() };`
    );
    const link = path.join(home, "maestro-epic.cjs");
    fs.symlinkSync(file, link);
    const opts = { cwd: home, env: pinnedEnv(home, { ONLY: "1" }), input: "héllo" };
    for (const argv of [[file, "a", "b c"], [link], ["maestro-epic.cjs"]] as [string, ...string[]][]) {
      const result = runScript(argv, opts);
      expect(result).toEqual(real(argv, opts));
      expect(result).toMatchObject({ status: 3, stderr: "warn!\n" });
    }
  });

  it("the caller's own process is unchanged afterwards, also when the script throws", () => {
    const file = script(
      `process.env.LEAK = "1"; delete process.env.PATH; process.on("exit", () => {}); process.on("SIGTERM", () => {});
       process.exitCode = 4; throw new Error("boom");`
    );
    const state = () => ({
      env: { ...process.env },
      cwd: process.cwd(),
      argv: process.argv,
      exit: process.exit,
      exitCode: process.exitCode,
      write: [process.stdout.write, process.stderr.write],
      read: fs.readFileSync,
      listeners: [process.listenerCount("exit"), process.listenerCount("SIGTERM")],
    });
    const before = state();
    const result = runScript([file], { cwd: project, env: pinnedEnv(home) });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("Error: boom");
    expect(state()).toEqual(before);
  });

  it("no module state survives into the next run", () => {
    const file = script(
      `const lib = require("./lib.cjs"); lib.n++; require("./lib.cjs").n++; console.log(lib.n);`,
      `module.exports = { n: 0 };`
    );
    expect([runScript([file]).stdout, runScript([file]).stdout]).toEqual(["2\n", "2\n"]);
  });

  it("an edited script is not served from the cache", () => {
    expect(runScript([script(`console.log("one")`)]).stdout).toBe("one\n");
    expect(runScript([script(`console.log("two")`)]).stdout).toBe("two\n");
  });
});

describe("process.exit", () => {
  it("cannot be caught by the script, and runs its exit listeners with the code", () => {
    const file = script(
      `process.on("exit", (code) => process.stdout.write("bye " + code));
       try { try { process.exit(5); } catch { process.exit(6); } } catch (err) { console.log("caught", err); }
       console.log("after");`
    );
    expect(runScript([file])).toEqual(real([file], {}));
    expect(runScript([file])).toEqual({ status: 5, stdout: "bye 5", stderr: "" });
  });

  inProcess("one that is swallowed all the same throws", () => {
    const file = script(`try { process.exit(0); } catch ({ message }) {}\nconsole.log("after");`);
    expect(() => runScript([file])).toThrow(/process\.exit\(\) was caught/);
  });
});

describe("what needs a real process", () => {
  inProcess("a timer or process.stdin throws, even when the script catches it", () => {
    for (const use of [
      "setTimeout(() => {}, 1)",
      "setInterval(() => {}, 1)",
      "setImmediate(() => {})",
      "process.stdin",
    ])
      expect(() => runScript([script(`try { ${use}; } catch {}`)]), use).toThrow(/needs a real process/);
  });

  it("a script that is not listed is spawned", () => {
    const file = path.join(project, "other.cjs");
    fs.writeFileSync(file, `setTimeout(() => console.log(process.pid), 1);`);
    const { status, stdout } = runScript([file]);
    expect(status).toBe(0);
    expect(Number(stdout)).not.toBe(process.pid);
  });
});

describe("runScriptOrThrow", () => {
  it("returns stdout, or throws with the status and the output", () => {
    expect(runScriptOrThrow([script(`console.log("ok")`)])).toBe("ok\n");
    const failing = script(`console.error("bad"); process.exit(2)`);
    expect(() => runScriptOrThrow([failing])).toThrow(
      expect.objectContaining({ status: 2, stderr: "bad\n", message: expect.stringContaining("bad") })
    );
  });
});

describe("the suite uses the runner", () => {
  /** Direct `spawnSync` / `execFileSync` launches of a listed script, as "file:line". */
  function directLaunches(file: string, text: string): string[] {
    const src = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
    const consts = new Map<string, string>();
    const found: string[] = [];
    const names = (node: ts.Node): boolean => {
      const own = node.getText(src);
      if ([...IN_PROCESS].some((s) => own.includes(s))) return true;
      return ts.isIdentifier(node) && [...IN_PROCESS].some((s) => consts.get(own)?.includes(s));
    };
    const visit = (node: ts.Node): void => {
      if (ts.isVariableDeclaration(node) && node.initializer)
        consts.set(node.name.getText(src), node.initializer.getText(src));
      if (ts.isCallExpression(node) && /(^|\.)(spawnSync|execFileSync)$/.test(node.expression.getText(src))) {
        const [bin, argv] = node.arguments;
        const isNode = bin && /^("node"|process\.execPath)$/.test(bin.getText(src));
        if (isNode && argv && ts.isArrayLiteralExpression(argv) && argv.elements[0] && names(argv.elements[0]))
          found.push(`${file}:${src.getLineAndCharacterOfPosition(node.getStart(src)).line + 1}`);
      }
      ts.forEachChild(node, visit);
    };
    visit(src);
    return found;
  }

  it("no test starts a Node process for a listed script with spawnSync or execFileSync: call runScript instead", () => {
    const root = path.resolve(__dirname, "..");
    const found = (fs.readdirSync(root, { recursive: true }) as string[])
      .filter((f) => f.endsWith(".ts"))
      .flatMap((f) => {
        const text = fs.readFileSync(path.join(root, f), "utf8");
        return /(spawnSync|execFileSync)\(\s*("node"|process\.execPath)/.test(text) ? directLaunches(f, text) : [];
      });
    expect(found).toEqual([]);
  });

  it("the check sees a script named in the call or in a constant, and ignores text inside a string", () => {
    const text = [
      'const CLI = path.join(dir, "maestro-epic.cjs");',
      'spawnSync("node", [CLI, "list"]);',
      'cp.execFileSync(process.execPath, [path.join(dir, "maestro-task-status.cjs")]);',
      'spawnSync("node", [HOOK]);',
      `const payload = 'spawnSync("node", ["maestro-epic.cjs"])';`,
    ].join("\n");
    expect(directLaunches("x.ts", text)).toEqual(["x.ts:2", "x.ts:3"]);
  });
});
