// `135`: a fresh task worktree has no installed dependencies. Pure detection (real temp dirs) plus the
// REAL installed CLI: `worktree` stops with the install command, and `done` refuses while it is missing.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { installRuntime, findUpPluginRoot } from "../../src/core/install.js";
import { writeConfig } from "../../src/core/config.js";
import { defaultish } from "./fixtures/configs.js";
import { pinnedEnv } from "../helpers/env.js";
import {
  detectPackageManager,
  installCommand,
  dependencyStatus,
  missingDependenciesNotice,
} from "../../src/core/worktree-deps.js";
import { runScript } from "../helpers/run-script.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = findUpPluginRoot(here)!;
const SESSION_A = "sess-aaa-111";
const SESSION_B = "sess-bbb-222";

let tmp: string;

// `311`: the session env sets GUARDRAILS_PNPM_STORE (and a Docker worker MAESTRO_WORKER_RUNTIME); both
// change the notice, so every test starts with neither and sets the one it means to.
const NOTICE_ENV = ["GUARDRAILS_PNPM_STORE", "MAESTRO_WORKER_RUNTIME"] as const;
const savedEnv: Partial<Record<(typeof NOTICE_ENV)[number], string>> = {};

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-135-")));
  for (const key of NOTICE_ENV) {
    savedEnv[key] = process.env[key];
    delete process.env[key];
  }
});
afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
  for (const key of NOTICE_ENV) {
    if (savedEnv[key] === undefined) delete process.env[key];
    else process.env[key] = savedEnv[key];
  }
});

/** Every file under `root` whose path ends with `suffix` (the session's log lives wherever its claude dir is). */
function findFiles(root: string, suffix: string): string[] {
  const hits: string[] = [];
  const walk = (d: string) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (p.endsWith(path.sep + suffix)) hits.push(p);
    }
  };
  walk(root);
  return hits;
}

function touch(dir: string, ...files: string[]) {
  fs.mkdirSync(dir, { recursive: true });
  for (const f of files) fs.writeFileSync(path.join(dir, f), f === "package.json" ? "{}\n" : "");
}

describe("detectPackageManager", () => {
  it.each([
    ["pnpm-lock.yaml", "pnpm"],
    ["package-lock.json", "npm"],
    ["yarn.lock", "yarn"],
    ["bun.lock", "bun"],
    ["bun.lockb", "bun"],
  ])("%s -> %s", (lock, manager) => {
    touch(tmp, lock);
    expect(detectPackageManager(tmp)).toEqual({ kind: "detected", manager, lockfile: lock });
  });

  it("no lockfile is unknown", () => {
    expect(detectPackageManager(tmp)).toEqual({ kind: "unknown" });
  });

  it("two managers' lockfiles are ambiguous, but bun.lock + bun.lockb is one manager", () => {
    touch(tmp, "pnpm-lock.yaml", "yarn.lock");
    expect(detectPackageManager(tmp)).toEqual({ kind: "ambiguous", lockfiles: ["pnpm-lock.yaml", "yarn.lock"] });
    const bun = path.join(tmp, "bun");
    touch(bun, "bun.lock", "bun.lockb");
    expect(detectPackageManager(bun).kind).toBe("detected");
  });
});

describe("installCommand", () => {
  it("targets the worktree by absolute path for each manager", () => {
    expect(installCommand("pnpm", "/w")).toBe('pnpm --dir "/w" install');
    expect(installCommand("npm", "/w")).toBe('npm --prefix "/w" install');
    expect(installCommand("yarn", "/w")).toBe('yarn --cwd "/w" install');
    expect(installCommand("bun", "/w")).toBe('bun install --cwd "/w"');
  });
});

describe("dependencyStatus / missingDependenciesNotice", () => {
  it("no package.json: not applicable, no notice", () => {
    expect(dependencyStatus(tmp).state).toBe("not-applicable");
    expect(missingDependenciesNotice(tmp)).toBeNull();
  });

  it("package.json with node_modules: installed, no notice", () => {
    touch(tmp, "package.json");
    fs.mkdirSync(path.join(tmp, "node_modules", "left-pad"), { recursive: true });
    expect(dependencyStatus(tmp).state).toBe("installed");
    expect(missingDependenciesNotice(tmp)).toBeNull();
  });

  it("a node_modules holding only tool state is not an install; an install marker is", () => {
    touch(tmp, "package.json", "pnpm-lock.yaml");
    touch(path.join(tmp, "node_modules", ".pnpm-task-run-state-v1"), "latest.json");
    expect(dependencyStatus(tmp).state).toBe("missing");
    touch(path.join(tmp, "node_modules"), ".modules.yaml");
    expect(dependencyStatus(tmp).state).toBe("installed");
  });

  it("missing with a pnpm lockfile: STOP with the exact command", () => {
    touch(tmp, "package.json", "pnpm-lock.yaml");
    const notice = missingDependenciesNotice(tmp)!;
    expect(notice).toContain("STOP");
    expect(notice).toContain(`! pnpm --dir "${tmp}" install`);
  });

  it("missing with no lockfile: guidance, no guessed command", () => {
    touch(tmp, "package.json");
    const notice = missingDependenciesNotice(tmp)!;
    expect(notice).toContain("STOP");
    expect(notice).toContain("No recognised lockfile");
    expect(notice).not.toMatch(/! (pnpm|npm|yarn|bun)/);
  });

  // 419: the shortened rule is in the STOP head, so every lockfile case carries it.
  it("419: every missing-dependencies STOP says never to install another way or work around it", () => {
    const RULE = "Never install any other way, symlink node_modules or work around it; `done` refuses too. ";
    touch(tmp, "package.json", "pnpm-lock.yaml");
    expect(missingDependenciesNotice(tmp)).toContain(RULE);
    fs.rmSync(path.join(tmp, "pnpm-lock.yaml"));
    expect(missingDependenciesNotice(tmp)).toContain(RULE);
    touch(tmp, "package-lock.json", "yarn.lock");
    expect(missingDependenciesNotice(tmp)).toContain(RULE);
  });

  it("missing with conflicting lockfiles: guidance naming them, no command", () => {
    touch(tmp, "package.json", "package-lock.json", "yarn.lock");
    const notice = missingDependenciesNotice(tmp)!;
    expect(notice).toContain("package-lock.json, yarn.lock");
    expect(notice).not.toMatch(/! (pnpm|npm|yarn|bun)/);
  });
});

// `311`: the partial-install investigation (real pnpm 12.10.1 installs in throwaway linked worktrees)
// found a fetch failure and a killed install leave only `.pnpm`, while a failing root postinstall exits 1
// after writing `.modules.yaml` and the top-level links. No marker was adopted; these pin both layouts.
describe("partly installed pnpm node_modules", () => {
  it("a failed or killed fetch (only .pnpm) is missing", () => {
    touch(tmp, "package.json", "pnpm-lock.yaml");
    fs.mkdirSync(path.join(tmp, "node_modules", ".pnpm", "ms@2.1.3", "node_modules", "ms"), { recursive: true });
    touch(path.join(tmp, "node_modules", ".pnpm"), "lock.yaml");
    expect(dependencyStatus(tmp).state).toBe("missing");
    expect(missingDependenciesNotice(tmp)).toContain("STOP");
  });

  it("a failed postinstall after linking still counts as installed, which is why a non-zero exit is the signal", () => {
    touch(tmp, "package.json", "pnpm-lock.yaml");
    const nm = path.join(tmp, "node_modules");
    fs.mkdirSync(path.join(nm, ".pnpm", "ms@2.1.3", "node_modules", "ms"), { recursive: true });
    touch(nm, ".modules.yaml", ".package-map.json");
    fs.symlinkSync(".pnpm/ms@2.1.3/node_modules/ms", path.join(nm, "ms"));
    expect(dependencyStatus(tmp).state).toBe("installed");
  });
});

describe("GUARDRAILS_PNPM_STORE sandboxed install (311)", () => {
  const STORE = "/home/u/.local/share/pnpm/store";

  /** A linked worktree has a `.git` file, which is what the guardrails' exception requires. */
  function linkedWorktree(...lockfiles: string[]): string {
    touch(tmp, "package.json", ...lockfiles);
    fs.writeFileSync(path.join(tmp, ".git"), "gitdir: /repo/.git/worktrees/repo-task-311\n");
    return tmp;
  }
  function noticeWith(env: Record<string, string | undefined>, reader?: "session" | "worker-worktree") {
    for (const [k, v] of Object.entries(env)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    return missingDependenciesNotice(tmp, reader);
  }

  it("set with a pnpm lockfile: STOP, the full sandboxed command, and the ! fallback", () => {
    linkedWorktree("pnpm-lock.yaml");
    const notice = noticeWith({ GUARDRAILS_PNPM_STORE: STORE })!;
    expect(notice.startsWith(`STOP: the worktree ${tmp} has no installed dependencies`)).toBe(true);
    expect(notice).toContain("Do NOT dispatch @test or @reviewer");
    expect(notice).toContain(
      `\n  XDG_RUNTIME_DIR=$TMPDIR ELECTRON_SKIP_BINARY_DOWNLOAD=1 pnpm --dir "${tmp}" install --frozen-lockfile ` +
        '--store-dir "$GUARDRAILS_PNPM_STORE" --config.side-effects-cache-readonly=true\n'
    );
    expect(notice).not.toContain(STORE); // printed literally, expanded by the agent's shell
    expect(notice).toContain("once, alone in the call");
    expect(notice).toContain("10-minute timeout");
    expect(notice).toContain("On exit 0, re-run this same Maestro command");
    expect(notice).toContain("A non-zero exit means NOT installed, even if the STOP: is gone: do not retry");
    expect(notice).toContain(`\n  ! pnpm --dir "${tmp}" install\n`);
    expect(notice).not.toContain("Installing is the user's step");
    expect(notice).not.toContain("your own sandbox can write"); // the precondition is the manager's
  });

  it("the worker-worktree notice states the manager's write-scope precondition", () => {
    linkedWorktree("pnpm-lock.yaml");
    const notice = noticeWith({ GUARDRAILS_PNPM_STORE: STORE }, "worker-worktree")!;
    expect(notice).toContain(`run it yourself only if your own sandbox can write ${tmp}`);
    expect(notice).toContain("<repo>-task-NNN");
    expect(notice).toContain("ask the user to run the `!` command below instead");
    expect(notice).toContain("--config.side-effects-cache-readonly=true");
    // Without the opt-in the manager gets today's text, unchanged.
    expect(noticeWith({ GUARDRAILS_PNPM_STORE: undefined }, "worker-worktree")).toBe(
      noticeWith({ GUARDRAILS_PNPM_STORE: undefined })
    );
  });

  it("unset or empty gives today's text, byte for byte", () => {
    linkedWorktree("pnpm-lock.yaml");
    const today =
      `STOP: the worktree ${tmp} has no installed dependencies (no node_modules), so tests, lint and builds cannot run there. ` +
      "Do NOT dispatch @test or @reviewer, and do NOT report the task as tested, until it is installed. " +
      "Never install any other way, symlink node_modules or work around it; `done` refuses too. " +
      `Ask the user to run this (pnpm, from pnpm-lock.yaml):\n  ! pnpm --dir "${tmp}" install\n` +
      " Installing is the user's step (package installs cannot run in the agent sandbox). Then re-run this same command to confirm.\n";
    expect(noticeWith({ GUARDRAILS_PNPM_STORE: undefined })).toBe(today);
    expect(noticeWith({ GUARDRAILS_PNPM_STORE: "" })).toBe(today);
  });

  it.each([
    ["npm", ["package-lock.json"]],
    ["yarn", ["yarn.lock"]],
    ["bun", ["bun.lock"]],
    ["unknown", []],
    ["ambiguous", ["pnpm-lock.yaml", "package-lock.json"]],
  ])("set with a %s lockfile setup gives today's text", (_name, lockfiles) => {
    linkedWorktree(...lockfiles);
    const today = noticeWith({ GUARDRAILS_PNPM_STORE: undefined });
    expect(today).toContain("STOP");
    expect(noticeWith({ GUARDRAILS_PNPM_STORE: STORE })).toBe(today);
  });

  it("set with MAESTRO_WORKER_RUNTIME=docker gives today's text", () => {
    linkedWorktree("pnpm-lock.yaml");
    const today = noticeWith({ GUARDRAILS_PNPM_STORE: undefined, MAESTRO_WORKER_RUNTIME: undefined });
    expect(noticeWith({ GUARDRAILS_PNPM_STORE: STORE, MAESTRO_WORKER_RUNTIME: "docker" })).toBe(today);
  });

  it("set, but not a linked worktree (no .git file): today's text, since the guard allows only a linked worktree", () => {
    touch(tmp, "package.json", "pnpm-lock.yaml");
    const today = noticeWith({ GUARDRAILS_PNPM_STORE: undefined });
    expect(noticeWith({ GUARDRAILS_PNPM_STORE: STORE })).toBe(today);
  });

  // `323`: the macOS cause sentence rides only on the opt-in notice, after the `!` fallback, for both readers.
  const CAUSE_HEAD = "Known cause on macOS: ERR_PNPM_INVALID_NODE_VERSION naming two node versions on two lines";
  const CAUSE_TAIL = "remove that folder from the PATH Claude Code starts with.\n";

  it.each([undefined, "worker-worktree"] as const)(
    "323: opt-in notice (reader %s) ends with the macOS cause sentence, after the printed command",
    (reader) => {
      linkedWorktree("pnpm-lock.yaml");
      const notice = noticeWith({ GUARDRAILS_PNPM_STORE: STORE }, reader)!;
      expect(notice).toContain(CAUSE_HEAD);
      expect(notice.endsWith(CAUSE_TAIL)).toBe(true);
      expect(notice.indexOf(`\n  ! pnpm --dir "${tmp}" install\n`)).toBeLessThan(notice.indexOf(CAUSE_HEAD));
      expect(notice.split(CAUSE_HEAD)).toHaveLength(2); // exactly once
    }
  );

  it("323: the cause sentence leaves the printed sandboxed command and ! fallback each present exactly once", () => {
    linkedWorktree("pnpm-lock.yaml");
    const notice = noticeWith({ GUARDRAILS_PNPM_STORE: STORE })!;
    const sandboxed = `XDG_RUNTIME_DIR=$TMPDIR ELECTRON_SKIP_BINARY_DOWNLOAD=1 pnpm --dir "${tmp}" install --frozen-lockfile `;
    expect(notice.split(sandboxed)).toHaveLength(2);
    expect(notice.split(`\n  ! pnpm --dir "${tmp}" install\n`)).toHaveLength(2);
  });

  it("323: the cause sentence never leaks into a notice without the opt-in, or outside a linked pnpm worktree", () => {
    linkedWorktree("pnpm-lock.yaml");
    const plain = noticeWith({ GUARDRAILS_PNPM_STORE: undefined });
    const plainWorker = noticeWith({ GUARDRAILS_PNPM_STORE: undefined }, "worker-worktree");
    const docker = noticeWith({ GUARDRAILS_PNPM_STORE: STORE, MAESTRO_WORKER_RUNTIME: "docker" });
    const dockerWorker = noticeWith(
      { GUARDRAILS_PNPM_STORE: STORE, MAESTRO_WORKER_RUNTIME: "docker" },
      "worker-worktree"
    );
    for (const n of [plain, plainWorker, docker, dockerWorker]) {
      expect(n).toBeTruthy();
      expect(n).not.toContain("Known cause on macOS");
      expect(n).not.toContain("ERR_PNPM_INVALID_NODE_VERSION");
    }
    const npm = (() => {
      fs.rmSync(path.join(tmp, "pnpm-lock.yaml"), { force: true });
      fs.writeFileSync(path.join(tmp, "package-lock.json"), "{}\n");
      return noticeWith({ GUARDRAILS_PNPM_STORE: STORE });
    })();
    expect(npm).not.toContain("Known cause on macOS");
    fs.rmSync(path.join(tmp, ".git"), { force: true }); // not a linked worktree any more
    fs.writeFileSync(path.join(tmp, "pnpm-lock.yaml"), "lockfileVersion: '9.0'\n");
    expect(noticeWith({ GUARDRAILS_PNPM_STORE: STORE })).not.toContain("Known cause on macOS");
  });
});

describe("311 edge sweep: the guard's shape and the partial-install layouts", () => {
  const STORE = "/home/u/store with spaces/pnpm";

  it("a store path with spaces is never printed, and a dir with spaces or quotes is quoted", () => {
    const dir = path.join(tmp, 'my "task" worktree');
    touch(dir, "package.json", "pnpm-lock.yaml");
    fs.writeFileSync(path.join(dir, ".git"), "gitdir: /repo/.git/worktrees/x\n");
    process.env.GUARDRAILS_PNPM_STORE = STORE;
    const notice = missingDependenciesNotice(dir)!;
    expect(notice).not.toContain(STORE);
    expect(notice).toContain(`pnpm --dir ${JSON.stringify(dir)} install --frozen-lockfile`);
    expect(notice).toContain(`\n  ! pnpm --dir ${JSON.stringify(dir)} install\n`);
  });

  it("the main checkout (.git is a directory) gets today's text even with the opt-in", () => {
    touch(tmp, "package.json", "pnpm-lock.yaml");
    fs.mkdirSync(path.join(tmp, ".git"));
    delete process.env.GUARDRAILS_PNPM_STORE;
    const today = missingDependenciesNotice(tmp);
    process.env.GUARDRAILS_PNPM_STORE = STORE;
    expect(missingDependenciesNotice(tmp)).toBe(today);
  });

  it("a .git that is a dangling symlink (unreadable) gets today's text, not a throw", () => {
    touch(tmp, "package.json", "pnpm-lock.yaml");
    fs.symlinkSync(path.join(tmp, "nowhere"), path.join(tmp, ".git"));
    delete process.env.GUARDRAILS_PNPM_STORE;
    const today = missingDependenciesNotice(tmp);
    process.env.GUARDRAILS_PNPM_STORE = STORE;
    expect(missingDependenciesNotice(tmp)).toBe(today);
  });

  it("a node_modules with only the dot file .pnpm-workspace-state-v1.json is missing", () => {
    touch(tmp, "package.json", "pnpm-lock.yaml");
    touch(path.join(tmp, "node_modules"), ".pnpm-workspace-state-v1.json");
    expect(dependencyStatus(tmp).state).toBe("missing");
  });

  it("a node_modules with only .pnpm and a lock.yaml inside is missing", () => {
    touch(tmp, "package.json", "pnpm-lock.yaml");
    touch(path.join(tmp, "node_modules", ".pnpm"), "lock.yaml");
    expect(dependencyStatus(tmp).state).toBe("missing");
  });
});

describe("worktree CLI with missing dependencies", () => {
  // `311`: the opt-in passed explicitly, so no test reads the ambient value.
  const OPT_IN = { GUARDRAILS_PNPM_STORE: "/home/u/.local/share/pnpm/store" };
  function git(cwd: string, ...args: string[]) {
    return execFileSync("git", ["-c", "user.email=t@t", "-c", "user.name=t", ...args], {
      cwd,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    }).trim();
  }
  function cli(dir: string, args: string[], sessionId: string, extra: Record<string, string> = {}) {
    // `179`/`183`: pin the env so an ambient MAESTRO_WORKER_RUNTIME (set in containerized workers) cannot leak in.
    const env = pinnedEnv(tmp, { CLAUDE_PROJECT_DIR: dir, CLAUDE_CODE_SESSION_ID: sessionId, ...extra });
    // `311`: nor the session's GUARDRAILS_PNPM_STORE, unless the test sets it.
    if (!("GUARDRAILS_PNPM_STORE" in extra)) delete env.GUARDRAILS_PNPM_STORE;
    const res = runScript([path.join(dir, ".claude", "scripts", "maestro-task-status.cjs"), ...args], {
      encoding: "utf8",
      env,
    });
    return { code: res.status ?? -1, stdout: res.stdout ?? "", stderr: res.stderr ?? "" };
  }
  async function repoWithPackage(): Promise<string> {
    const root = path.join(tmp, "repo");
    fs.mkdirSync(path.join(root, ".claude", "maestro-tasks"), { recursive: true });
    git(root, "init", "-q", "-b", "main");
    writeConfig(root, defaultish);
    await installRuntime(
      root,
      PLUGIN_ROOT,
      path.join(tmp, "r.sqlite"),
      path.join(tmp, "p.sqlite"),
      path.join(tmp, "h.sqlite")
    );
    touch(root, "package.json", "pnpm-lock.yaml");
    for (const [f, t] of [
      ["001-a.md", "A"],
      ["002-b.md", "B"],
    ]) {
      fs.writeFileSync(path.join(root, ".claude", "maestro-tasks", f), `# ${t}\n\n## Blocked by\n\nNone\n`);
    }
    for (const id of [SESSION_A, SESSION_B]) {
      const d = path.join(root, ".claude", "maestro_sessions", id);
      fs.mkdirSync(d, { recursive: true });
      fs.writeFileSync(path.join(d, "log.jsonl"), '{"kind":"tool_call"}\n');
    }
    git(root, "add", "-A");
    git(root, "commit", "-q", "-m", "init");
    git(root, "symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/main"); // `182`: the default branch comes only from origin/HEAD
    expect(cli(root, ["claim", "001-a.md"], SESSION_A).stdout).toContain("claimed");
    return root;
  }

  it("stops with the install command, refuses done, and clears once node_modules exists", async () => {
    const root = await repoWithPackage();
    const wt = path.join(path.dirname(root), `${path.basename(root)}-task-002`);
    const made = cli(root, ["worktree", "002-b.md"], SESSION_B);
    expect(made.stdout).toContain(`worktree: ${wt}`);
    expect(made.stdout).toContain("STOP");
    expect(made.stdout).toContain(`! pnpm --dir "${wt}" install`);
    expect(fs.existsSync(path.join(wt, "node_modules"))).toBe(false); // nothing installed or linked

    const again = cli(root, ["worktree", "002-b.md"], SESSION_B);
    expect(again.stdout).toContain("already works in worktree");
    expect(again.stdout).toContain("STOP");

    const refused = cli(wt, ["done", "002-b.md"], SESSION_B);
    expect(refused.code).toBe(1);
    expect(refused.stdout).toContain("done REFUSED");

    fs.mkdirSync(path.join(wt, "node_modules", "left-pad"), { recursive: true });
    expect(cli(root, ["worktree", "002-b.md"], SESSION_B).stdout).not.toContain("STOP");
    const done = cli(wt, ["done", "002-b.md"], SESSION_B);
    expect(done.code).toBe(0);
    expect(done.stdout).toContain("marked");
    fs.rmSync(wt, { recursive: true, force: true });
  });

  it("311: with GUARDRAILS_PNPM_STORE set, worktree, its re-run and done name the sandboxed command and the ! fallback", async () => {
    const root = await repoWithPackage();
    const wt = path.join(path.dirname(root), `${path.basename(root)}-task-002`);
    const OPT_IN = { GUARDRAILS_PNPM_STORE: path.join(tmp, "store") };
    const sandboxed = `XDG_RUNTIME_DIR=$TMPDIR ELECTRON_SKIP_BINARY_DOWNLOAD=1 pnpm --dir "${wt}" install --frozen-lockfile`;
    const made = cli(root, ["worktree", "002-b.md"], SESSION_B, OPT_IN);
    expect(made.stdout).toContain("STOP");
    expect(made.stdout).toContain(sandboxed);
    expect(made.stdout).toContain(`! pnpm --dir "${wt}" install`);
    expect(made.stdout).not.toContain("Installing is the user's step");
    expect(fs.existsSync(path.join(wt, "node_modules"))).toBe(false); // the script itself installs nothing

    const again = cli(root, ["worktree", "002-b.md"], SESSION_B, OPT_IN);
    expect(again.stdout).toContain("already works in worktree");
    expect(again.stdout).toContain(sandboxed);

    const refused = cli(wt, ["done", "002-b.md"], SESSION_B, OPT_IN);
    expect(refused.code).toBe(1);
    expect(refused.stdout).toContain("done REFUSED — nothing was marked done. STOP:");
    expect(refused.stdout).toContain(sandboxed);
    fs.rmSync(wt, { recursive: true, force: true });
  });

  it("freeform-check: no other live session still gets its own worktree, and the install STOP (426)", async () => {
    const root = await repoWithPackage();
    // Release session A's claim so nobody else is live.
    expect(cli(root, ["release", "001-a.md"], SESSION_A).code).toBe(0);
    const out = cli(root, ["freeform-check"], SESSION_B);
    expect(out.code).toBe(0);
    expect(out.stdout).toContain("works in its own worktree");
    expect(out.stdout).toContain("STOP"); // the new worktree has no node_modules yet
  });

  it("311: freeform-check with the opt-in names the sandboxed command, and creates no node_modules", async () => {
    const root = await repoWithPackage(); // session A holds a live claim on 001
    const made = cli(root, ["freeform-check"], SESSION_B, OPT_IN);
    expect(made.code).toBe(0);
    const wt = made.stdout.match(/worktree: (\S+)/)![1];
    expect(made.stdout).toContain("STOP");
    expect(made.stdout).toContain(`XDG_RUNTIME_DIR=$TMPDIR ELECTRON_SKIP_BINARY_DOWNLOAD=1 pnpm --dir "${wt}" install`);
    expect(made.stdout).toContain(`! pnpm --dir "${wt}" install`);
    expect(made.stdout).not.toContain("your own sandbox can write"); // only worker-worktree carries it
    expect(made.stdout).not.toContain(OPT_IN.GUARDRAILS_PNPM_STORE);
    expect(fs.existsSync(path.join(wt, "node_modules"))).toBe(false);
    expect(fs.existsSync(path.join(root, "node_modules"))).toBe(false);
    fs.rmSync(wt, { recursive: true, force: true });
  });

  it("311: an adopted stale worktree with the opt-in gets the sandboxed command, and no node_modules is created", async () => {
    const root = await repoWithPackage();
    const wt = path.join(path.dirname(root), `${path.basename(root)}-task-002`);
    // SESSION_B creates the worktree, then goes stale: its log is aged past the idle cap, so a third session adopts it.
    expect(cli(root, ["worktree", "002-b.md"], SESSION_B, OPT_IN).stdout).toContain("STOP");
    const aged = new Date(Date.now() - 24 * 60 * 60 * 1000);
    for (const log of findFiles(tmp, path.join(SESSION_B, "log.jsonl"))) fs.utimesSync(log, aged, aged);
    const adopted = cli(root, ["worktree", "002-b.md"], "sess-ccc-333", OPT_IN);
    expect(adopted.stdout).toContain("ADOPTED");
    expect(adopted.stdout).toContain(
      `XDG_RUNTIME_DIR=$TMPDIR ELECTRON_SKIP_BINARY_DOWNLOAD=1 pnpm --dir "${wt}" install`
    );
    expect(adopted.stdout).toContain(`! pnpm --dir "${wt}" install`);
    expect(fs.existsSync(path.join(wt, "node_modules"))).toBe(false);
    fs.rmSync(wt, { recursive: true, force: true });
  });

  it("freeform-check: a new freeform worktree stops with the install command, re-run confirms", async () => {
    const root = await repoWithPackage(); // session A holds a live claim on 001
    const made = cli(root, ["freeform-check"], SESSION_B);
    expect(made.code).toBe(0);
    const m = made.stdout.match(/worktree: (\S+)/);
    expect(m).not.toBeNull();
    const wt = m![1];
    expect(made.stdout).toContain("STOP");
    expect(made.stdout).toContain(`! pnpm --dir "${wt}" install`);
    expect(fs.existsSync(path.join(wt, "node_modules"))).toBe(false);

    const again = cli(root, ["freeform-check"], SESSION_B);
    expect(again.stdout).toContain("already works in worktree");
    expect(again.stdout).toContain("STOP");
    expect(again.stdout).toContain(`! pnpm --dir "${wt}" install`);

    fs.mkdirSync(path.join(wt, "node_modules", "left-pad"), { recursive: true });
    const clear = cli(root, ["freeform-check"], SESSION_B);
    expect(clear.stdout).toContain("already works in worktree");
    expect(clear.stdout).not.toContain("STOP");
    fs.rmSync(wt, { recursive: true, force: true });
  });
});
