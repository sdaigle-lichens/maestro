// `407`: one shared set of shell names (shell-names.ts) for the pinned-run git planner, the approval guard, the
// session heartbeat and the hook proof. Before it, the planner knew only sh, bash, zsh, dash, ksh and fish, so
// `ash -c 'git --git-dir=elsewhere status'` passed (argv) or was pinned unread (shell string). Real functions, no
// mocks; protected strings are assembled from pieces.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { BUSYBOX, SHELL_NAMES, isShellProgram } from "../../src/core/shell-names.js";
import { GIT_SPAWN_RUNNERS, planGitSpawn, shellGitPlan } from "../../src/core/protected-plugin.js";
import { approvalGuardHit, type ApprovalGuardDirs } from "../../src/core/approval-guard.js";
import { isShellName, watchedPid } from "../../src/core/session-heartbeat.js";
import { isContainerWorker, WORKER_RUNTIME_ENV } from "../../src/core/docker-worker.js";
import { refGuardScript } from "../../src/core/worker-runtime.js";
import { isContainerView } from "../../src/core/approval-record-files.js";
import { containerRunsProjectHooks } from "../../src/core/hook-arbitration.js";
import { createRequire } from "node:module";
import { spawnSync } from "node:child_process";

const BASE = "/nonexistent-407/repo";
const ESCAPE = ["git", "--git-dir=elsewhere", "status"].join(" ");

/** Each list as it stood before `407`: the merged set must hold every name. */
const BEFORE = {
  planner: ["sh", "bash", "zsh", "dash", "ksh", "fish"],
  approvalGuard: ["sh", "bash", "zsh", "dash", "ksh", "mksh", "lksh", "oksh", "pdksh", "ash", "yash", "posh"],
  heartbeat: ["sh", "bash", "zsh", "dash", "ksh", "mksh", "ash", "fish", "busybox"],
};

describe("the shared set is the union of every list before it (407)", () => {
  it.each(Object.entries(BEFORE))("holds every name the %s had", (_who, names) => {
    for (const name of names) expect(isShellProgram(name) || name === BUSYBOX, name).toBe(true);
  });

  it("busybox is not itself in the set: it is a shell only through its applet", () => {
    expect(SHELL_NAMES).not.toContain(BUSYBOX);
  });

  it("every shell in the set is in the planner's list of programs that run another program", () => {
    for (const name of SHELL_NAMES) expect(GIT_SPAWN_RUNNERS.has(name), name).toBe(true);
  });
});

describe("the pinned-run planner reads or refuses every shell's -c script (407)", () => {
  it.each(SHELL_NAMES)("%s -c <git --git-dir=elsewhere> is refused in the argument-list form", (shell) => {
    expect(planGitSpawn(shell, ["-c", ESCAPE], false, BASE).kind).toBe("refuse");
    expect(planGitSpawn(`/usr/bin/${shell}`, ["-ec", ESCAPE], false, BASE).kind).toBe("refuse");
  });

  it.each(SHELL_NAMES)("%s -c <git --git-dir=elsewhere> is refused in the shell-string form", (shell) => {
    expect(shellGitPlan(`${shell} -c '${ESCAPE}'`, BASE).kind).toBe("refuse");
    expect(planGitSpawn(shell, ["-c", `'${ESCAPE}'`], true, BASE).kind).toBe("refuse");
  });

  it.each(SHELL_NAMES)("%s -c <a script without git> is pinned, not passed", (shell) => {
    expect(planGitSpawn(shell, ["-c", "echo hi"], false, BASE)).toEqual({ kind: "pin", dir: BASE });
    expect(shellGitPlan(`${shell} -c 'echo hi'`, BASE)).toEqual({ kind: "pin", dir: BASE });
  });

  it.each(SHELL_NAMES)("%s reading its script from stdin is refused", (shell) => {
    expect(planGitSpawn(shell, [], false, BASE).kind).toBe("refuse");
    expect(shellGitPlan(`echo hi | ${shell}`, BASE).kind).toBe("refuse");
  });
});

describe("busybox: a shell only through its applet (407)", () => {
  it.each(["sh", "ash", "/bin/sh"])("busybox %s -c <git --git-dir=elsewhere> is refused in both forms", (applet) => {
    expect(planGitSpawn(BUSYBOX, [applet, "-c", ESCAPE], false, BASE).kind).toBe("refuse");
    expect(planGitSpawn(`/bin/${BUSYBOX}`, [applet, "-c", ESCAPE], false, BASE).kind).toBe("refuse");
    expect(shellGitPlan(`${BUSYBOX} ${applet} -c '${ESCAPE}'`, BASE).kind).toBe("refuse");
    expect(shellGitPlan(`echo hi && ${BUSYBOX} ${applet} -c '${ESCAPE}'`, BASE).kind).toBe("refuse");
  });

  it.each(["sh", "ash"])("busybox %s -c <a script without git> is read and pinned", (applet) => {
    expect(planGitSpawn(BUSYBOX, [applet, "-c", "echo hi"], false, BASE)).toEqual({ kind: "pin", dir: BASE });
    expect(shellGitPlan(`${BUSYBOX} ${applet} -c 'echo hi'`, BASE)).toEqual({ kind: "pin", dir: BASE });
  });

  it("busybox sh reading its script from stdin is refused", () => {
    expect(planGitSpawn(BUSYBOX, ["sh"], false, BASE).kind).toBe("refuse");
  });

  it("an applet that is not a shell is not refused: it passes (argv) or is pinned (shell string), as before", () => {
    for (const args of [["ls", "-la"], ["wget", "-q", "x"], ["--help"], []]) {
      expect(planGitSpawn(BUSYBOX, args, false, BASE)).toEqual({ kind: "pass" });
      expect(shellGitPlan([BUSYBOX, ...args].join(" "), BASE)).toEqual({ kind: "pin", dir: BASE });
    }
  });

  it("an applet that runs another program is planned as that program", () => {
    expect(planGitSpawn(BUSYBOX, ["xargs", "git", "add"], false, BASE).kind).toBe("refuse");
    expect(planGitSpawn(BUSYBOX, ["nice", "make"], false, BASE)).toEqual({ kind: "pin", dir: BASE });
  });
});

describe("the approval guard knows every shell in the set (407)", () => {
  let tmp: string;
  let dirs: ApprovalGuardDirs;
  beforeEach(() => {
    tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "ag407-")));
    dirs = {
      home: tmp,
      approvals: path.join(tmp, ".config", "maestro", "approvals"),
      keys: path.join(tmp, ".config", "maestro", "keys"),
    };
  });
  afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const APPROVE = ["node", ["maestro", "epic"].join("-") + ".cjs", "approve", "--task", "x.md"].join(" ");

  it.each(SHELL_NAMES)("%s <file> holding the manager's approve is refused", (shell) => {
    fs.writeFileSync(path.join(tmp, "run.sh"), `${APPROVE}\n`);
    expect(approvalGuardHit("Bash", { command: `${shell} run.sh` }, tmp, dirs)).toBe("command");
  });

  it.each(SHELL_NAMES)("a REPL snippet running %s <file> holding the approve is refused", (shell) => {
    fs.writeFileSync(path.join(tmp, "run.sh"), `${APPROVE}\n`);
    expect(approvalGuardHit("REPL", { code: `await $\`${shell} run.sh\`` }, tmp, dirs)).toBe("command");
  });

  it("the hook script's pre-filter lets every shell in the set through to the guard", () => {
    const hook = fs.readFileSync(
      path.join(__dirname, "../../../../plugins/maestro/scripts/maestro-approval-guard.js"),
      "utf8"
    );
    const literal = /const INTERPRETER_RUN =\s*\/(.+)\/;\n/.exec(hook)?.[1];
    expect(literal).toBeTruthy();
    const prefilter = new RegExp(literal!);
    for (const shell of [...SHELL_NAMES, BUSYBOX]) expect(prefilter.test(`${shell} run.sh`), shell).toBe(true);
  });
});

describe("the heartbeat and the hook proof skip every shell in the set, and busybox (407)", () => {
  it.each([...SHELL_NAMES, BUSYBOX])("%s is a shell to the heartbeat", (name) => {
    expect(isShellName(name)).toBe(true);
  });

  it("a non-shell process is not", () => {
    for (const name of ["claude", "node", "fisher", "bashful", "sh2"]) expect(isShellName(name), name).toBe(false);
  });

  it("watchedPid climbs through a yash and a posh parent to claude", () => {
    const tree: Record<number, { ppid: number; name: string; startTime: null }> = {
      30: { ppid: 20, name: "yash", startTime: null },
      20: { ppid: 10, name: "posh", startTime: null },
      10: { ppid: 2, name: "claude", startTime: null },
    };
    expect(watchedPid(30, (pid) => tree[pid] ?? null)).toBe(10);
  });
});

// Part 2: the Docker worker marker has one reading, trimmed and lower-cased.
const REPO = path.join(__dirname, "../../../..");
const SCRIPTS = path.join(REPO, "plugins/maestro/scripts");
const WORKER = ["docker", "Docker", " docker ", "\tDOCKER\n"];
const NOT_WORKER: (string | undefined)[] = [undefined, "", "host", "dock er", "xdocker", "docker2"];
const envOf = (v: string | undefined): Record<string, string | undefined> =>
  v === undefined ? {} : { [WORKER_RUNTIME_ENV]: v };

describe("the Docker worker marker is read one way (407)", () => {
  const req = createRequire(__filename);
  const readers: [string, (env: Record<string, string | undefined>) => boolean][] = [
    ["core isContainerWorker", isContainerWorker],
    ["core isContainerView", isContainerView],
    ["core containerRunsProjectHooks", (env) => containerRunsProjectHooks({ ...env, MAESTRO_WORKER_HOOKS: "project" })],
    ...["maestro-session", "maestro-epic", "maestro-skill-availability", "maestro-worker-runtime"].map(
      (lib): [string, (env: Record<string, string | undefined>) => boolean] => [
        `lib/${lib}.cjs`,
        (env) => req(path.join(SCRIPTS, "lib", `${lib}.cjs`)).isContainerWorker(env),
      ]
    ),
    [
      "maestro-check-runtime.cjs inContainer",
      (env) => req(path.join(SCRIPTS, "maestro-check-runtime.cjs")).inContainer(env),
    ],
  ];

  it.each(readers)("%s: docker, Docker and ' docker ' are a worker; unset, empty and host are not", (_who, read) => {
    for (const v of WORKER) expect(read(envOf(v)), JSON.stringify(v)).toBe(true);
    for (const v of NOT_WORKER) expect(read(envOf(v)), JSON.stringify(v)).toBe(false);
  });

  it("the ref guard hook (POSIX sh, no node) reads the marker the same way", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ref407-"));
    try {
      const hook = path.join(dir, "reference-transaction");
      fs.writeFileSync(hook, refGuardScript(), { mode: 0o755 });
      // A worker with no own branch refuses every branch update; a host passes it.
      const run = (v: string | undefined) => {
        const env: NodeJS.ProcessEnv = { PATH: process.env.PATH, ...envOf(v) };
        return spawnSync("sh", [hook, "prepared"], { env, input: "0 1 refs/heads/main\n", encoding: "utf8" }).status;
      };
      for (const v of WORKER) expect(run(v), JSON.stringify(v)).not.toBe(0);
      for (const v of NOT_WORKER) expect(run(v), JSON.stringify(v)).toBe(0);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  /** The files that keep their own reading on purpose: each is self-contained and loads no bundle for it. */
  const SELF_CONTAINED = [
    "apps/maestro/src/core/docker-worker.ts", // the shared predicate itself
    "plugins/maestro/scripts/maestro-secret-guard.js", // self-contained guard: no lib for its judgement
    "scripts/with-verify-slot.mjs", // repository tooling, outside the plugin and its bundles
    // repository tooling that reads the marker itself before the libs it would load are rebuilt (437)
    "scripts/refresh-runtime.mjs",
    // the reader the other scripts' `containerRefreshAdvice` reaches when their own bundle is missing (392)
    "plugins/maestro/scripts/maestro-check-runtime.cjs",
    // stops a Docker worker whose session bundle is missing or predates the hook check (406), so fails closed
    "plugins/maestro/scripts/maestro-step1-gates.cjs",
  ];
  const READ =
    /(?:\benv\b|process[.]env)\s*\??[.]\s*MAESTRO_WORKER_RUNTIME\b|\[\s*(?:WORKER_RUNTIME_ENV|["'`]MAESTRO_WORKER_RUNTIME["'`])\s*\]|\$\{?MAESTRO_WORKER_RUNTIME\b|\$\$\{WORKER_RUNTIME_ENV\}/;

  function codeFiles(dir: string): string[] {
    const out: string[] = [];
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) {
        if (e.name !== "lib" && e.name !== "node_modules") out.push(...codeFiles(p));
      } else if (/[.](?:ts|tsx|js|cjs|mjs|sh)$/.test(e.name)) out.push(p);
    }
    return out;
  }

  it("no code outside the shared predicate and the self-contained list reads MAESTRO_WORKER_RUNTIME itself", () => {
    const files = ["apps/maestro/src", "plugins/maestro/scripts", "scripts"].flatMap((d) =>
      codeFiles(path.join(REPO, d))
    );
    expect(files.length).toBeGreaterThan(100);
    const found: string[] = [];
    for (const file of files) {
      const rel = path.relative(REPO, file);
      if (SELF_CONTAINED.includes(rel)) continue;
      fs.readFileSync(file, "utf8")
        .split("\n")
        .forEach((line, i) => {
          if (/^\s*(?:\/\/|\*|\/\*|#)/.test(line)) return;
          if (READ.test(line)) found.push(`${rel}:${i + 1}: ${line.trim()}`);
        });
    }
    expect(found).toEqual([]);
  });

  it("each self-contained file still exists and reads the marker trimmed and lower-cased", () => {
    for (const rel of SELF_CONTAINED.slice(1)) {
      const text = fs.readFileSync(path.join(REPO, rel), "utf8");
      expect(text, rel).toMatch(/MAESTRO_WORKER_RUNTIME[^;]*?[.]trim\(\)\s*[.]toLowerCase\(\)\s*[!=]==\s*"docker"/);
    }
  });
});
