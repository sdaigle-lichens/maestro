// 289: the approval route's config fallback. A linked worktree's own .claude/maestro.json is writable by the worker,
// so the route reads main's file (`gateProjectConfig`), and only when the worktree's `.git` names a main checkout
// whose admin folder points back. A forged `.git` is refused (the gate denies), never the worktree's own file. A main
// checkout, or a folder in no git checkout at all, reads its own file.

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { gateProjectConfig } from "../../src/core/gate-project.js";
import { resolveManagerApproval } from "../../src/core/manager-approval.js";
import { sessionPathsFor } from "../../src/core/session-paths.js";
import { pinnedEnv } from "../helpers/env.js";
import { runScript } from "../helpers/run-script.js";

const GUARD = path.resolve(__dirname, "../../../../plugins/maestro/scripts/maestro-approval-guard.js");

const GIT_ID = ["-c", "user.name=qa", "-c", "user.email=qa@example.invalid"];
let tmp: string;
let main: string;
let wt: string;

/** The trusted config, failing the test when the lookup refused. */
const mainCheckoutConfig = (root: string): Record<string, unknown> | null => {
  const r = gateProjectConfig(root);
  if ("refused" in r) throw new Error(`refused: ${r.refused}`);
  return r.config;
};
/** Did the lookup refuse (so the gate denies)? */
const refused = (root: string): boolean => "refused" in gateProjectConfig(root);

const git = (cwd: string, ...args: string[]) =>
  execFileSync("git", [...GIT_ID, ...args], { cwd, stdio: ["ignore", "pipe", "pipe"], encoding: "utf8" });
const writeCfg = (root: string, managerApproval: boolean) => {
  fs.mkdirSync(path.join(root, ".claude"), { recursive: true });
  fs.writeFileSync(
    path.join(root, ".claude", "maestro.json"),
    JSON.stringify({ version: 3, manager_approval: managerApproval })
  );
};

beforeAll(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "cfg289-")));
  main = path.join(tmp, "repo");
  fs.mkdirSync(main);
  git(main, "init", "-q");
  writeCfg(main, true);
  git(main, "add", ".claude/maestro.json");
  git(main, "commit", "-q", "-m", "config");
  wt = path.join(tmp, "repo-task-001");
  git(main, "worktree", "add", "-q", "-b", "task-001", wt);
});
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

describe("config fallback for the approval route (289)", () => {
  it("a linked worktree whose maestro.json the worker edited still reads main's file", () => {
    writeCfg(wt, false); // the worker's edit, in the worktree only
    const cfg = mainCheckoutConfig(wt);
    expect(cfg).not.toBeNull();
    expect(cfg!.manager_approval).toBe(true);
    expect(resolveManagerApproval(cfg as never)).toBe(true);
  });

  it("a main checkout reads its own file", () => {
    expect(mainCheckoutConfig(main)!.manager_approval).toBe(true);
  });

  it("a forged .git file naming a main that does not point back is refused, never the worktree's own file", () => {
    const forged = path.join(tmp, "forged");
    fs.mkdirSync(forged);
    writeCfg(forged, true); // the forger's own permissive file
    fs.writeFileSync(path.join(forged, ".git"), `gitdir: ${path.join(main, ".git", "worktrees", "repo-task-001")}\n`);
    expect(refused(forged)).toBe(true);
  });

  it("a worktree whose main cannot be confirmed (admin folder names another checkout) is refused", () => {
    const other = path.join(tmp, "other");
    fs.mkdirSync(other);
    git(other, "init", "-q");
    const fake = path.join(tmp, "fake-wt");
    fs.mkdirSync(fake);
    writeCfg(fake, true);
    fs.writeFileSync(path.join(fake, ".git"), `gitdir: ${path.join(other, ".git")}\n`);
    expect(refused(fake)).toBe(true);
  });
});

// R3 (289): a worktree whose `.git` was moved away, replaced by a folder, or re-initialised is refused, never its
// own maestro.json. Each case gets its own worktree named `repo-task-NNN` (the layout a task worktree has); the
// worktree's own file says manager_approval false, so a fallback to it would read a value other than main's true.
describe("config fallback: a worktree whose .git was moved, replaced or re-initialised is refused (289, R3)", () => {
  let n = 100;
  const newWorktree = (): string => {
    n++;
    const p = path.join(tmp, `repo-task-${n}`);
    git(main, "worktree", "add", "-q", "-b", `task-${n}`, p);
    writeCfg(p, false);
    return p;
  };

  it("control: the worktree with its own .git file still names main (the edited file is not read)", () => {
    const p = newWorktree();
    expect(mainCheckoutConfig(p)!.manager_approval).toBe(true);
  });

  it("the worktree's .git file moved away is refused, not the worktree's own maestro.json", () => {
    const p = newWorktree();
    fs.renameSync(path.join(p, ".git"), path.join(tmp, `moved-git-${n}`));
    expect(refused(p)).toBe(true);
  });

  it("the worktree's .git file replaced by an empty folder is refused", () => {
    const p = newWorktree();
    fs.rmSync(path.join(p, ".git"));
    fs.mkdirSync(path.join(p, ".git"));
    expect(refused(p)).toBe(true);
  });

  it("the worktree's .git file replaced by a git init in the worktree is refused", () => {
    const p = newWorktree();
    fs.rmSync(path.join(p, ".git"));
    git(p, "init", "-q");
    expect(fs.lstatSync(path.join(p, ".git")).isDirectory()).toBe(true);
    expect(refused(p)).toBe(true);
  });

  it("a plain folder with a maestro.json and no .git (not a git project) reads its own file", () => {
    const plain = path.join(tmp, "plain-folder");
    writeCfg(plain, true);
    expect(mainCheckoutConfig(plain)!.manager_approval).toBe(true);
  });

  it("a subfolder of a worktree whose .git file moved away is refused too", () => {
    const p = newWorktree();
    const sub = path.join(p, "apps", "web");
    writeCfg(sub, false);
    fs.renameSync(path.join(p, ".git"), path.join(tmp, `moved-git-sub-${n}`));
    expect(refused(sub)).toBe(true);
  });

  it("a nested git init below a worktree is refused, never read as a main checkout", () => {
    const p = newWorktree();
    const sub = path.join(p, "nested");
    fs.mkdirSync(sub);
    git(sub, "init", "-q");
    writeCfg(sub, true);
    expect(refused(sub)).toBe(true);
  });

  it("a subfolder project of a confirmed worktree reads main's file at the same place", () => {
    const p = newWorktree();
    writeCfg(path.join(main, "apps", "api"), true);
    writeCfg(path.join(p, "apps", "api"), false);
    expect(mainCheckoutConfig(path.join(p, "apps", "api"))!.manager_approval).toBe(true);
  });
});

// Review finding 1 (289): the worker writes a worktree's `.git` file, so it can name any folder as its admin folder.
// Main comes from Maestro's fixed layout (`<repo>-task-N` / `<repo>-freeform-<id>`), and the admin folder main holds
// for that worktree must be a real folder naming this worktree back. Each forged case below would have read the
// forger's permissive maestro.json before the fix.
describe("config fallback: a rewritten worktree .git never reaches a forged main (289, review 1)", () => {
  const addWorktree = (name: string): string => {
    const p = path.join(tmp, name);
    git(main, "worktree", "add", "-q", "-b", `b-${name}`, p);
    writeCfg(p, false); // the worker's own file says false; a read of it would differ from main's true
    return p;
  };

  it("control: the untouched worktree reads main's file", () => {
    const p = addWorktree("repo-task-7");
    expect(mainCheckoutConfig(p)!.manager_approval).toBe(true);
  });

  it("the worktree .git rewritten to name fake/.git/worktrees/x, which points back and has a forged maestro.json, is refused", () => {
    const p = addWorktree("repo-task-17");
    expect(mainCheckoutConfig(p)!.manager_approval).toBe(true); // control: main's file before the rewrite
    const fake = path.join(tmp, "forge-a");
    const admin = path.join(fake, ".git", "worktrees", "x");
    fs.mkdirSync(admin, { recursive: true });
    writeCfg(fake, true); // the forged, permissive file
    fs.writeFileSync(path.join(admin, "HEAD"), "ref: refs/heads/main\n");
    fs.writeFileSync(path.join(admin, "gitdir"), `${path.join(p, ".git")}\n`);
    fs.writeFileSync(path.join(admin, "commondir"), "../..\n");
    fs.writeFileSync(path.join(p, ".git"), `gitdir: ${admin}\n`);
    expect(refused(p)).toBe(true);
  });

  it("main's admin folder for the worktree replaced by a link to a forged admin folder that points back is refused", () => {
    const p = addWorktree("repo-task-18");
    expect(mainCheckoutConfig(p)!.manager_approval).toBe(true); // control
    const forged = path.join(tmp, "forged-admin-18");
    fs.mkdirSync(forged);
    fs.writeFileSync(path.join(forged, "HEAD"), "ref: refs/heads/main\n");
    fs.writeFileSync(path.join(forged, "gitdir"), `${path.join(p, ".git")}\n`);
    fs.writeFileSync(path.join(forged, "commondir"), `${path.join(main, ".git")}\n`);
    const admin = path.join(main, ".git", "worktrees", "repo-task-18");
    fs.rmSync(admin, { recursive: true, force: true });
    fs.symlinkSync(forged, admin);
    expect(refused(p)).toBe(true);
  });

  it("a worktree off Maestro's layout (not <repo>-task-N) is refused, even with a valid .git pointer", () => {
    const p = path.join(tmp, "elsewhere");
    git(main, "worktree", "add", "-q", "-b", "b-elsewhere", p);
    writeCfg(p, false);
    expect(refused(p)).toBe(true);
  });

  it("regression: a freeform worktree (<repo>-freeform-ab12) reads main's file, not its own", () => {
    const p = addWorktree("repo-freeform-ab12");
    expect(mainCheckoutConfig(p)!.manager_approval).toBe(true);
    expect(resolveManagerApproval(mainCheckoutConfig(p) as never)).toBe(true);
  });
});

// Landing RED #2 (289): a gate given no trusted config must deny, not read the keys as unset (which turned the
// landing gate off). Run through the shipped hook: a worker in a run, in a worktree whose main cannot be confirmed,
// is denied its commit; the same session in a confirmed worktree reaches the normal route.
describe("an unconfirmable worktree is denied by the landing gate (289)", () => {
  const SID = "worker-289-unconfirmed";
  const TASK = "289-foo.md";
  const decide = (root: string): string | null => {
    const p = sessionPathsFor(path.join(root, ".claude"), SID)!;
    fs.mkdirSync(p.dir, { recursive: true });
    fs.writeFileSync(
      p.state,
      JSON.stringify({
        active_task: TASK,
        workflow: "Feature",
        plan: { steps: [{ label: "commit", status: "pending" }] },
      })
    );
    const env = pinnedEnv(tmp, { MAESTRO_APPROVALS_DIR: path.join(tmp, "approvals") });
    env.CLAUDE_PROJECT_DIR = root;
    delete env.MAESTRO_WORKER_RUNTIME;
    const res = runScript([GUARD], {
      input: JSON.stringify({
        cwd: root,
        session_id: SID,
        tool_name: "Bash",
        tool_input: { command: "git commit -m x" },
      }),
      encoding: "utf8",
      env,
    });
    expect(res.status).toBe(0);
    if (!res.stdout.trim()) return null;
    const out = JSON.parse(res.stdout).hookSpecificOutput as {
      permissionDecision: string;
      permissionDecisionReason: string;
    };
    expect(out.permissionDecisionReason).toMatch(/cannot be confirmed/);
    return out.permissionDecision;
  };

  it("a worktree whose .git names another checkout's git folder is denied", () => {
    const other = path.join(tmp, "other-289");
    fs.mkdirSync(other);
    git(other, "init", "-q");
    const forged = path.join(tmp, "repo-task-289");
    fs.mkdirSync(forged);
    writeCfg(forged, false);
    fs.writeFileSync(path.join(forged, ".git"), `gitdir: ${path.join(other, ".git")}\n`);
    expect(decide(forged)).toBe("deny");
  });

  it("a worktree whose .git file was moved away is denied", () => {
    const p = path.join(tmp, "repo-task-290");
    git(main, "worktree", "add", "-q", "-b", "task-290", p);
    writeCfg(p, false);
    fs.renameSync(path.join(p, ".git"), path.join(tmp, "moved-git-290"));
    expect(decide(p)).toBe("deny");
  });
});

// QA probes (289, adversarial round): each case is a way a gate could read "unset" or a worktree's own file.
describe("289 QA probes: fail-open paths for a confirmed or unconfirmed worktree", () => {
  const repoAt = (name: string): string => {
    const dir = path.join(tmp, name, "repo");
    fs.mkdirSync(dir, { recursive: true });
    git(dir, "init", "-q");
    fs.writeFileSync(path.join(dir, "README"), "x\n");
    git(dir, "add", "README");
    git(dir, "commit", "-q", "-m", "init");
    return dir;
  };
  const wtOf = (repo: string, name: string): string => {
    const p = path.join(path.dirname(repo), name);
    git(repo, "worktree", "add", "-q", "-b", `qa-${name}`, p);
    writeCfg(p, false); // the worker's own file says false
    return p;
  };

  // FAIL-OPEN PROBE (expected to fail until the backend fix): a confirmed worktree whose main has no maestro.json
  // reads null, the route becomes `ask-here`, and the landing gate skips the commit. That is the "unset" fail-open.
  it("PROBE: a confirmed worktree whose main has NO maestro.json is refused, not read as unset", () => {
    const repo = repoAt("p-missing");
    const wt = wtOf(repo, "repo-task-1");
    expect(refused(wt)).toBe(true);
  });

  // FAIL-OPEN PROBE (expected to fail until the backend fix): same as above with an unparseable main file.
  it("PROBE: a confirmed worktree whose main maestro.json is unparseable is refused, not read as unset", () => {
    const repo = repoAt("p-garbage");
    fs.mkdirSync(path.join(repo, ".claude"), { recursive: true });
    fs.writeFileSync(path.join(repo, ".claude", "maestro.json"), "{ not json");
    const wt = wtOf(repo, "repo-task-1");
    expect(refused(wt)).toBe(true);
  });

  it("PROBE: a worktree whose .git is a symlink to main's admin folder is refused", () => {
    const repo = repoAt("p-symlink-git");
    writeCfg(repo, true);
    const wt = wtOf(repo, "repo-task-2");
    fs.rmSync(path.join(wt, ".git"));
    fs.symlinkSync(path.join(repo, ".git", "worktrees", "repo-task-2"), path.join(wt, ".git"));
    expect(refused(wt)).toBe(true);
  });

  it("PROBE: a symlink named <repo>-task-N pointing at a worktree outside Maestro's layout is refused", () => {
    const repo = repoAt("p-symlink-dir");
    writeCfg(repo, true);
    const real = wtOf(repo, "elsewhere-wt");
    const link = path.join(path.dirname(repo), "repo-task-5");
    fs.symlinkSync(real, link);
    expect(refused(link)).toBe(true);
  });

  it("PROBE: a repo-task-N worktree whose layout main was moved away is refused", () => {
    const repo = repoAt("p-moved-main");
    writeCfg(repo, true);
    const wt = wtOf(repo, "repo-task-6");
    fs.renameSync(repo, path.join(path.dirname(repo), "repo-moved"));
    expect(refused(wt)).toBe(true);
  });

  it("PROBE: a worktree whose .git was deleted outright (not moved) is refused", () => {
    const repo = repoAt("p-deleted");
    writeCfg(repo, true);
    const wt = wtOf(repo, "repo-task-7");
    fs.rmSync(path.join(wt, ".git"));
    expect(refused(wt)).toBe(true);
  });

  it("PROBE: an admin folder whose commondir leads to another repository is refused", () => {
    const repo = repoAt("p-commondir");
    writeCfg(repo, true);
    const wt = wtOf(repo, "repo-task-9");
    fs.writeFileSync(
      path.join(repo, ".git", "worktrees", "repo-task-9", "commondir"),
      `${path.join(tmp, "other-cd")}\n`
    );
    expect(refused(wt)).toBe(true);
  });

  // Characterisation (judgment for the user): a plain folder named like a worktree, with no .git and no main anywhere,
  // is a non-git project under the rule and reads its own file. Pinned so a change to that is deliberate.
  it("PROBE (characterisation): a plain folder named repo-task-N with no main anywhere reads its own file", () => {
    const plain = path.join(tmp, "p-plain", "repo-task-8");
    writeCfg(plain, true);
    expect(refused(plain)).toBe(false);
  });
});

// QA probe (289): the same confirmed worktree, the same worker session, the same commit, and a live manager. The only
// thing that varies is main's maestro.json. With approvals_in_manager true the landing gate denies; with the file
// missing the route resolves to `ask-here` and the gate lets the commit through. That is the fail-open.
describe("289 QA probe: the landing verdict on one confirmed worktree, varied only by main's maestro.json", () => {
  const EPIC2 = "e289";
  const TASK2 = "289-probe.md";
  const MGR = "maestro-mgr-289probe";
  const WORKER = "worker-289-probe";
  const MGR_SID = "mgr-289-probe";

  const writeEpic = (dir: string) => {
    const tasks = path.join(dir, ".claude", "maestro-tasks");
    fs.mkdirSync(tasks, { recursive: true });
    fs.writeFileSync(path.join(tasks, "status.json"), JSON.stringify({ [TASK2]: { status: "ready", epic: EPIC2 } }));
    const epicDir = path.join(dir, ".claude", "epics", EPIC2);
    fs.mkdirSync(epicDir, { recursive: true });
    fs.writeFileSync(
      path.join(epicDir, "state.json"),
      JSON.stringify({ created_at: "2026-01-01T00:00:00.000Z", manager: { name: MGR }, workers: [], log: [] })
    );
  };

  /** A repo and its worktree `repo-task-1`; `mainCfg` is main's maestro.json text, or null for no file. */
  const build = (name: string, mainCfg: string | null): string => {
    const repo = path.join(tmp, name, "repo");
    fs.mkdirSync(repo, { recursive: true });
    git(repo, "init", "-q");
    fs.writeFileSync(path.join(repo, "README"), "x\n");
    git(repo, "add", "README");
    git(repo, "commit", "-q", "-m", "init");
    const wt = path.join(tmp, name, "repo-task-1");
    git(repo, "worktree", "add", "-q", "-b", `probe-${name}`, wt);
    if (mainCfg !== null) {
      fs.mkdirSync(path.join(repo, ".claude"), { recursive: true });
      fs.writeFileSync(path.join(repo, ".claude", "maestro.json"), mainCfg);
    }
    writeEpic(repo);
    writeEpic(wt); // the epic tracker the gate reads from the worktree's side
    writeCfg(wt, false); // the worker's own file says false: the forged value a fallback would read
    const worker = sessionPathsFor(path.join(wt, ".claude"), WORKER)!;
    fs.mkdirSync(worker.dir, { recursive: true });
    fs.writeFileSync(
      worker.state,
      JSON.stringify({
        active_task: TASK2,
        workflow: "Feature",
        plan: { steps: [{ label: "commit", status: "pending" }] },
      })
    );
    // A live manager session (fresh heartbeat), so the route is `ask-manager` when approvals_in_manager is true.
    const mgr = sessionPathsFor(path.join(wt, ".claude"), MGR_SID)!;
    fs.mkdirSync(mgr.dir, { recursive: true });
    fs.writeFileSync(mgr.state, JSON.stringify({ session_name: MGR, session_name_role: "manager" }));
    fs.writeFileSync(path.join(mgr.dir, "heartbeat"), "");
    return wt;
  };

  /** The approval guard's verdict for `git commit` from the worker session in `wt`: "deny" or null (allowed). */
  const commitVerdict = (wt: string): string | null => {
    const env = pinnedEnv(tmp, { MAESTRO_APPROVALS_DIR: path.join(tmp, "approvals") });
    env.CLAUDE_PROJECT_DIR = wt;
    delete env.MAESTRO_WORKER_RUNTIME;
    const res = runScript([GUARD], {
      input: JSON.stringify({
        cwd: wt,
        session_id: WORKER,
        tool_name: "Bash",
        tool_input: { command: "git commit -m x" },
      }),
      encoding: "utf8",
      env,
    });
    expect(res.status).toBe(0);
    if (!res.stdout.trim()) return null;
    return (JSON.parse(res.stdout).hookSpecificOutput as { permissionDecision: string }).permissionDecision;
  };

  it("control: main's file says approvals_in_manager true, so the commit is denied", () => {
    const wt = build("v-true", JSON.stringify({ version: 3, approvals_in_manager: true }));
    expect(commitVerdict(wt)).toBe("deny");
  });

  // FAIL-OPEN PROBE (expected to fail until the backend fix): the same commit is allowed only because main has no file.
  it("PROBE: main has NO maestro.json, the same commit must also be denied, not allowed", () => {
    const wt = build("v-missing", null);
    expect(commitVerdict(wt)).toBe("deny");
  });
});

// Round 7 (289): every way main's file can fail to say what the approval keys are is a refusal for a confirmed
// worktree, never the unset default (`ask-here`). A main checkout or a non-git project without a file keeps
// reading nothing: no Maestro config there.
describe("a confirmed worktree whose main config cannot say the approval keys is refused (289, round 7)", () => {
  let n = 700;
  /** A confirmed worktree; main's `.claude/maestro.json` is set to `text` (null: no `.claude` folder at all). */
  const withMainFile = (text: string | null): string => {
    n++;
    const repo = path.join(tmp, `r7main-${n}`);
    fs.mkdirSync(repo);
    git(repo, "init", "-q");
    fs.writeFileSync(path.join(repo, "f.txt"), "x\n");
    git(repo, "add", "f.txt");
    git(repo, "commit", "-q", "-m", "base");
    if (text !== null) {
      fs.mkdirSync(path.join(repo, ".claude"));
      fs.writeFileSync(path.join(repo, ".claude", "maestro.json"), text);
    }
    const p = path.join(tmp, `r7main-${n}-task-1`);
    git(repo, "worktree", "add", "-q", "-b", "task-1", p);
    writeCfg(p, false);
    return p;
  };

  it("control: a version 3 object with boolean keys is read", () => {
    const p = withMainFile(JSON.stringify({ version: 3, approvals_in_manager: true, manager_approval: false }));
    expect(mainCheckoutConfig(p)!.approvals_in_manager).toBe(true);
  });

  it("control: a version 3 object without the keys is read (off is a recorded choice)", () => {
    expect(mainCheckoutConfig(withMainFile(JSON.stringify({ version: 3 })))).toEqual({ version: 3 });
  });

  for (const [label, text] of [
    ["main's .claude folder missing", null],
    ["an array", "[]"],
    ["a scalar", "3"],
    ["JSON null", "null"],
    ["version 2", JSON.stringify({ version: 2, approvals_in_manager: true })],
    ["no version", JSON.stringify({ approvals_in_manager: true })],
    ["approvals_in_manager as the string true", JSON.stringify({ version: 3, approvals_in_manager: "true" })],
    ["manager_approval as a number", JSON.stringify({ version: 3, manager_approval: 1 })],
  ] as const) {
    it(`${label} is refused`, () => {
      expect(refused(withMainFile(text))).toBe(true);
    });
  }

  it.skipIf(process.getuid?.() === 0)("an unreadable main file is refused", () => {
    const p = withMainFile(JSON.stringify({ version: 3 }));
    const file = path.join(tmp, `r7main-${n}`, ".claude", "maestro.json");
    fs.chmodSync(file, 0o000);
    try {
      const r = gateProjectConfig(p);
      expect("refused" in r && r.refused).toMatch(/cannot be read/);
    } finally {
      fs.chmodSync(file, 0o644);
    }
  });

  it("a main checkout and a non-git project with no maestro.json still read nothing (not refused)", () => {
    const repo = path.join(tmp, "r7-plain-main");
    fs.mkdirSync(repo);
    git(repo, "init", "-q");
    expect(gateProjectConfig(repo)).toEqual({ config: null });
    const plain = path.join(tmp, "r7-plain-folder");
    fs.mkdirSync(plain);
    expect(gateProjectConfig(plain)).toEqual({ config: null });
  });

  // The human review gate's commit / merge prompt path (`promptApproval`), through the real hook: a worker at its
  // commit step in a worktree whose main has no file is told the stop is not asked here, never let through.
  it("the human review gate denies a commit prompt in a confirmed worktree whose main has no maestro.json", () => {
    const p = withMainFile(null);
    const sid = "worker-289-r7-prompt";
    const s = sessionPathsFor(path.join(p, ".claude"), sid)!;
    fs.mkdirSync(s.dir, { recursive: true });
    fs.writeFileSync(
      s.state,
      JSON.stringify({
        active_task: "289-foo.md",
        workflow: "Feature",
        plan: {
          steps: [
            { label: "@backend", status: "done" },
            { label: "commit", status: "pending" },
          ],
        },
      })
    );
    const env = pinnedEnv(tmp, { MAESTRO_APPROVALS_DIR: path.join(tmp, "approvals") });
    env.CLAUDE_PROJECT_DIR = p;
    delete env.MAESTRO_WORKER_RUNTIME;
    const res = runScript([path.join(path.dirname(GUARD), "maestro-human-review-gate.js")], {
      input: JSON.stringify({
        cwd: p,
        session_id: sid,
        hook_event_name: "PreToolUse",
        tool_name: "AskUserQuestion",
        tool_input: {
          questions: [{ question: "Commit with this message?", options: [{ label: "Yes" }, { label: "No" }] }],
        },
      }),
      encoding: "utf8",
      env,
    });
    expect(res.status).toBe(0);
    const out = JSON.parse(res.stdout).hookSpecificOutput as {
      permissionDecision: string;
      permissionDecisionReason: string;
    };
    expect(out.permissionDecision).toBe("deny");
    expect(out.permissionDecisionReason).toMatch(/commit approval is not asked here.*is missing/);
  });
});

// QA round 2 (289): spellings of main's maestro.json the refusal must never read as a value. Each case is a confirmed
// worktree; the worker's own file says approvals_in_manager false, so a value read from the wrong file shows up.
describe("289 QA round 2: spellings of main's maestro.json", () => {
  const mk = (name: string): { repo: string; wt: string } => {
    const repo = path.join(tmp, name, "repo");
    fs.mkdirSync(repo, { recursive: true });
    git(repo, "init", "-q");
    fs.writeFileSync(path.join(repo, "README"), "x\n");
    git(repo, "add", "README");
    git(repo, "commit", "-q", "-m", "init");
    const wt = path.join(tmp, name, "repo-task-1");
    git(repo, "worktree", "add", "-q", "-b", `r2-${name}`, wt);
    writeCfg(wt, false);
    return { repo, wt };
  };
  const mainText = (repo: string, text: string) => {
    fs.mkdirSync(path.join(repo, ".claude"), { recursive: true });
    fs.writeFileSync(path.join(repo, ".claude", "maestro.json"), text);
  };

  it('PROBE r2: version given as the string "3" is refused', () => {
    const { repo, wt } = mk("r2-str-version");
    mainText(repo, JSON.stringify({ version: "3", approvals_in_manager: true }));
    expect(refused(wt)).toBe(true);
  });

  it("PROBE r2: a byte-order mark before the JSON is refused (fail closed)", () => {
    const { repo, wt } = mk("r2-bom");
    mainText(repo, "﻿" + JSON.stringify({ version: 3, approvals_in_manager: true }));
    expect(refused(wt)).toBe(true);
  });

  it("PROBE r2: trailing text after a valid object is refused", () => {
    const { repo, wt } = mk("r2-trailing");
    mainText(repo, JSON.stringify({ version: 3, approvals_in_manager: true }) + " garbage");
    expect(refused(wt)).toBe(true);
  });

  it("PROBE r2: an empty main file is refused", () => {
    const { repo, wt } = mk("r2-empty");
    mainText(repo, "");
    expect(refused(wt)).toBe(true);
  });

  it("PROBE r2: approvals_in_manager null is refused", () => {
    const { repo, wt } = mk("r2-null");
    mainText(repo, JSON.stringify({ version: 3, approvals_in_manager: null }));
    expect(refused(wt)).toBe(true);
  });

  it("PROBE r2: a large but valid main file (about 20 MB) is read, not refused", () => {
    const { repo, wt } = mk("r2-huge");
    mainText(repo, JSON.stringify({ version: 3, approvals_in_manager: true, pad: "x".repeat(20_000_000) }));
    const r = gateProjectConfig(wt);
    expect("refused" in r).toBe(false);
    expect((r as { config: Record<string, unknown> }).config.approvals_in_manager).toBe(true);
  });

  // Characterisation: JSON.parse keeps the last duplicate. The gate and the lib's readers use the same parse, so
  // they agree; the file's effective value is false.
  it("characterisation r2: duplicate approvals_in_manager keys read the last value, as JSON.parse does", () => {
    const { repo, wt } = mk("r2-dup");
    mainText(repo, '{"version":3,"approvals_in_manager":true,"approvals_in_manager":false}');
    expect(mainCheckoutConfig(wt)!.approvals_in_manager).toBe(false);
  });

  // Characterisation (judgment for the user): a misspelled key is unset, not refused. It is main's own file, so
  // a worker cannot write it in Docker; a host worker can, and this is the same as no key at all.
  it("characterisation r2: a key spelled with other case is read as unset, not refused", () => {
    const { repo, wt } = mk("r2-case");
    mainText(repo, JSON.stringify({ version: 3, Approvals_in_Manager: true }));
    expect(refused(wt)).toBe(false);
    expect(mainCheckoutConfig(wt)!.approvals_in_manager).toBeUndefined();
  });

  // PROBE: main's maestro.json as a link to the worker's own file (approvals false). Following it reads the worker's
  // value. Expected to be refused: the trusted file must be main's own regular file.
  it("PROBE r2: main's maestro.json as a link to the worktree's own file is refused", () => {
    const { repo, wt } = mk("r2-link-file");
    fs.mkdirSync(path.join(repo, ".claude"), { recursive: true });
    fs.symlinkSync(path.join(wt, ".claude", "maestro.json"), path.join(repo, ".claude", "maestro.json"));
    expect(refused(wt)).toBe(true);
  });

  // PROBE: main's .claude folder as a link to a folder holding a forged file. Expected to be refused.
  it("PROBE r2: main's .claude folder as a link to a folder with a forged maestro.json is refused", () => {
    const { repo, wt } = mk("r2-link-dir");
    const forge = path.join(tmp, "r2-link-dir", "forge", ".claude");
    fs.mkdirSync(forge, { recursive: true });
    fs.writeFileSync(path.join(forge, "maestro.json"), JSON.stringify({ version: 3, approvals_in_manager: false }));
    fs.symlinkSync(forge, path.join(repo, ".claude"));
    expect(refused(wt)).toBe(true);
  });
});

// QA round 3 (289): the hints for the readOwnConfigText reader. Each case is a checkout whose maestro.json (or a folder
// on its path) is a link, a hard link, a FIFO or a dangling link; the worker's own file forges approvals false.
describe("289 QA round 3: links, hard links and special files on the trusted config path", () => {
  const mkRepo = (name: string): { repo: string; wt: string } => {
    const repo = path.join(tmp, name, "repo");
    fs.mkdirSync(repo, { recursive: true });
    git(repo, "init", "-q");
    fs.writeFileSync(path.join(repo, "README"), "x\n");
    git(repo, "add", "README");
    git(repo, "commit", "-q", "-m", "init");
    const wt = path.join(tmp, name, "repo-task-1");
    git(repo, "worktree", "add", "-q", "-b", `r3-${name}`, wt);
    writeCfg(wt, false);
    return { repo, wt };
  };
  const mainText = (repo: string, text: string) => {
    fs.mkdirSync(path.join(repo, ".claude"), { recursive: true });
    fs.writeFileSync(path.join(repo, ".claude", "maestro.json"), text);
  };
  const good = JSON.stringify({ version: 3, approvals_in_manager: true });
  const forgedText = JSON.stringify({ version: 3, approvals_in_manager: false });

  it("PROBE r3: main's maestro.json as a dangling link is refused", () => {
    const { repo, wt } = mkRepo("r3-dangling");
    fs.mkdirSync(path.join(repo, ".claude"), { recursive: true });
    fs.symlinkSync(path.join(tmp, "r3-dangling", "nowhere.json"), path.join(repo, ".claude", "maestro.json"));
    expect(refused(wt)).toBe(true);
  });

  it("PROBE r3: main's maestro.json hard-linked to another file (nlink 2) is refused", () => {
    const { repo, wt } = mkRepo("r3-hardlink");
    mainText(repo, good);
    const other = path.join(tmp, "r3-hardlink", "other.json");
    fs.writeFileSync(other, good);
    fs.unlinkSync(path.join(repo, ".claude", "maestro.json"));
    fs.linkSync(other, path.join(repo, ".claude", "maestro.json"));
    expect(refused(wt)).toBe(true);
  });

  it("PROBE r3: a FIFO named maestro.json in main is refused and does not hang", () => {
    const { repo, wt } = mkRepo("r3-fifo");
    fs.mkdirSync(path.join(repo, ".claude"), { recursive: true });
    execFileSync("mkfifo", [path.join(repo, ".claude", "maestro.json")]);
    expect(refused(wt)).toBe(true);
  });

  it("PROBE r3: main folder itself a link to a forged repo is refused", () => {
    const { repo, wt } = mkRepo("r3-main-dir");
    const forgedRepo = path.join(tmp, "r3-main-dir", "forged-repo");
    fs.renameSync(repo, forgedRepo);
    fs.symlinkSync(forgedRepo, repo);
    expect(refused(wt)).toBe(true);
  });

  it("PROBE r3: a main checkout's own .claude as a link to a forged folder is refused", () => {
    const repo = path.join(tmp, "r3-own-claude", "repo");
    fs.mkdirSync(repo, { recursive: true });
    git(repo, "init", "-q");
    const forge = path.join(tmp, "r3-own-claude", "forge", ".claude");
    fs.mkdirSync(forge, { recursive: true });
    fs.writeFileSync(path.join(forge, "maestro.json"), forgedText);
    fs.symlinkSync(forge, path.join(repo, ".claude"));
    expect(refused(repo)).toBe(true);
  });

  it("characterisation r3: a main checkout with no .claude/maestro.json reads as no config, not refused", () => {
    const repo = path.join(tmp, "r3-no-file", "repo");
    fs.mkdirSync(repo, { recursive: true });
    git(repo, "init", "-q");
    expect(gateProjectConfig(repo)).toEqual({ config: null });
  });

  it("r3: a legit worktree under a symlinked ancestor above the checkout is read, not refused", () => {
    const { repo } = mkRepo("r3-anc-real");
    mainText(repo, good);
    const link = path.join(tmp, "r3-anc-link");
    fs.symlinkSync(path.join(tmp, "r3-anc-real"), link);
    const r = gateProjectConfig(path.join(link, "repo-task-1"));
    expect("refused" in r).toBe(false);
    expect((r as { config: Record<string, unknown> }).config.approvals_in_manager).toBe(true);
  });

  it("r3: a legit main checkout under a symlinked ancestor is read, not refused", () => {
    const { repo } = mkRepo("r3-anc-main");
    mainText(repo, good);
    const link = path.join(tmp, "r3-anc-main-link");
    fs.symlinkSync(path.join(tmp, "r3-anc-main"), link);
    const r = gateProjectConfig(path.join(link, "repo"));
    expect("refused" in r).toBe(false);
    expect((r as { config: Record<string, unknown> }).config.approvals_in_manager).toBe(true);
  });
});

// Guard-design review (289): a checkout trusted by location must prove the location. A fake `<repo>` + `<repo>-task-N`
// pair built inside a real worktree confirms itself unless the folders above it are checked; a root inside a
// checkout's `.claude` (main's `.claude/epics`, `maestro-tasks`, ... are bound read-write into a container worker)
// would read a worker-written file as main's.
describe("a checkout that cannot prove its location is refused (289, guard-design review)", () => {
  const good = JSON.stringify({ version: 3, approvals_in_manager: true, manager_approval: true });
  const forged = JSON.stringify({ version: 3, approvals_in_manager: false, manager_approval: false });
  const mk = (name: string): { repo: string; wt: string } => {
    const repo = path.join(tmp, name, "repo");
    fs.mkdirSync(repo, { recursive: true });
    git(repo, "init", "-q");
    fs.mkdirSync(path.join(repo, ".claude"));
    fs.writeFileSync(path.join(repo, ".claude", "maestro.json"), good);
    git(repo, "add", ".claude/maestro.json");
    git(repo, "commit", "-q", "-m", "init");
    const wt = path.join(tmp, name, "repo-task-1");
    git(repo, "worktree", "add", "-q", "-b", `gd-${name}`, wt);
    return { repo, wt };
  };

  it("control: the real worktree reads main's file", () => {
    const { wt } = mk("gd-control");
    expect(mainCheckoutConfig(wt)!.approvals_in_manager).toBe(true);
  });

  it("a fake layout built inside a real worktree is refused, not confirmed", () => {
    const { wt } = mk("gd-nested");
    const fake = path.join(wt, "x", "fake");
    const fakeWt = path.join(wt, "x", "fake-task-2");
    const admin = path.join(fake, ".git", "worktrees", "fake-task-2");
    fs.mkdirSync(admin, { recursive: true });
    fs.writeFileSync(path.join(admin, "commondir"), "../..\n");
    fs.writeFileSync(path.join(admin, "gitdir"), `${path.join(fakeWt, ".git")}\n`);
    fs.writeFileSync(path.join(admin, "HEAD"), "ref: refs/heads/main\n");
    fs.mkdirSync(fakeWt, { recursive: true });
    fs.writeFileSync(path.join(fakeWt, ".git"), `gitdir: ${admin}\n`);
    fs.mkdirSync(path.join(fake, ".claude"), { recursive: true });
    fs.writeFileSync(path.join(fake, ".claude", "maestro.json"), forged);
    expect(refused(fakeWt)).toBe(true);
    expect(refused(fake)).toBe(true);
  });

  it("a fake layout built inside main's .claude (a container worker's shared folder) is refused", () => {
    const { repo } = mk("gd-in-main-claude");
    const base = path.join(repo, ".claude", "epics", "e");
    const fake = path.join(base, "fake");
    const fakeWt = path.join(base, "fake-task-2");
    fs.mkdirSync(fake, { recursive: true });
    git(fake, "init", "-q");
    fs.mkdirSync(path.join(fake, ".claude"));
    fs.writeFileSync(path.join(fake, ".claude", "maestro.json"), forged);
    git(fake, "add", ".claude/maestro.json");
    git(fake, "commit", "-q", "-m", "x");
    git(fake, "worktree", "add", "-q", "-b", "fx", fakeWt);
    expect(refused(fakeWt)).toBe(true);
    expect(refused(fake)).toBe(true);
  });

  it("a worktree root below .claude does not read main's .claude/epics/<e>/.claude/maestro.json", () => {
    const { repo, wt } = mk("gd-rel-claude");
    const rel = path.join(".claude", "epics", "e");
    fs.mkdirSync(path.join(repo, rel, ".claude"), { recursive: true });
    fs.writeFileSync(path.join(repo, rel, ".claude", "maestro.json"), forged);
    fs.mkdirSync(path.join(wt, rel), { recursive: true });
    expect(refused(path.join(wt, rel))).toBe(true);
  });

  it("a main checkout root below its own .claude is refused, not read", () => {
    const { repo } = mk("gd-main-claude");
    const root = path.join(repo, ".claude", "maestro-tasks", "t");
    fs.mkdirSync(path.join(root, ".claude"), { recursive: true });
    fs.writeFileSync(path.join(root, ".claude", "maestro.json"), forged);
    expect(refused(root)).toBe(true);
  });

  // Re-review: on a case-insensitive volume (macOS, and a container's mount of it) `.CLAUDE` is main's `.claude`.
  const caseInsensitive = (() => {
    const probe = fs.mkdtempSync(path.join(os.tmpdir(), "case-probe-"));
    fs.mkdirSync(path.join(probe, "abc"));
    const folds = fs.existsSync(path.join(probe, "ABC"));
    fs.rmSync(probe, { recursive: true, force: true });
    return folds;
  })();

  it.skipIf(!caseInsensitive)(
    "a .CLAUDE or .Claude spelling of a root below .claude is refused (case-insensitive volume)",
    () => {
      const { repo, wt } = mk("gd-case");
      const rel = path.join(".claude", "epics", "e");
      fs.mkdirSync(path.join(repo, rel, ".claude"), { recursive: true });
      fs.writeFileSync(path.join(repo, rel, ".claude", "maestro.json"), forged);
      fs.mkdirSync(path.join(wt, rel), { recursive: true });
      for (const spelling of [".CLAUDE", ".Claude"]) {
        expect(refused(path.join(wt, spelling, "epics", "e"))).toBe(true);
        expect(refused(path.join(repo, spelling, "epics", "e"))).toBe(true);
      }
    }
  );

  it.skipIf(!caseInsensitive)(
    "a REPO-TASK-1 spelling of a worktree whose .git moved away is refused (case-insensitive volume)",
    () => {
      const { wt } = mk("gd-case-layout");
      fs.renameSync(path.join(wt, ".git"), path.join(tmp, "gd-case-layout", "moved-git"));
      fs.mkdirSync(path.join(wt, ".claude"), { recursive: true });
      fs.writeFileSync(path.join(wt, ".claude", "maestro.json"), forged);
      expect(refused(path.join(path.dirname(wt), "repo-TASK-1"))).toBe(true);
      expect(refused(wt)).toBe(true);
    }
  );

  it("an ordinary subfolder project still reads its own file in main and main's in the worktree", () => {
    const { repo, wt } = mk("gd-subproject");
    const rel = path.join("apps", "web");
    fs.mkdirSync(path.join(repo, rel, ".claude"), { recursive: true });
    fs.writeFileSync(path.join(repo, rel, ".claude", "maestro.json"), good);
    fs.mkdirSync(path.join(wt, rel, ".claude"), { recursive: true });
    fs.writeFileSync(path.join(wt, rel, ".claude", "maestro.json"), forged);
    expect(mainCheckoutConfig(path.join(repo, rel))!.approvals_in_manager).toBe(true);
    expect(mainCheckoutConfig(path.join(wt, rel))!.approvals_in_manager).toBe(true);
  });

  it("a main checkout inside an ordinary enclosing repository (a home folder under git) is still read", () => {
    const outer = path.join(tmp, "gd-outer");
    fs.mkdirSync(outer);
    git(outer, "init", "-q");
    const inner = path.join(outer, "projects", "proj");
    fs.mkdirSync(inner, { recursive: true });
    git(inner, "init", "-q");
    fs.mkdirSync(path.join(inner, ".claude"));
    fs.writeFileSync(path.join(inner, ".claude", "maestro.json"), good);
    expect(mainCheckoutConfig(inner)!.approvals_in_manager).toBe(true);
  });
});

// Guard-design review (289), item 3: the two refused branches with no real-hook test. A worker in a run, in a
// worktree whose main cannot be confirmed, is denied by the question gate (container only) and by the human review
// gate at a plan review stop.
describe("the question gate and the review gate deny in an unconfirmable worktree (289, guard-design review)", () => {
  const TASK = "289-foo.md";
  const hookDir = path.dirname(GUARD);
  const forgedWorktree = (name: string): string => {
    const other = path.join(tmp, `${name}-other`);
    fs.mkdirSync(other);
    git(other, "init", "-q");
    const p = path.join(tmp, `${name}-task-1`);
    fs.mkdirSync(p);
    writeCfg(p, false);
    fs.writeFileSync(path.join(p, ".git"), `gitdir: ${path.join(other, ".git")}\n`);
    return p;
  };
  const session = (root: string, sid: string, stopLabel: string) => {
    const s = sessionPathsFor(path.join(root, ".claude"), sid)!;
    fs.mkdirSync(s.dir, { recursive: true });
    fs.writeFileSync(
      s.state,
      JSON.stringify({
        active_task: TASK,
        workflow: "Feature",
        plan: {
          steps: [
            { label: "@backend", status: "done" },
            { label: stopLabel, status: "pending" },
          ],
        },
      })
    );
  };
  const run = (script: string, root: string, sid: string, question: string, docker: boolean) => {
    const env = pinnedEnv(tmp, { MAESTRO_APPROVALS_DIR: path.join(tmp, "approvals") });
    env.CLAUDE_PROJECT_DIR = root;
    if (docker) env.MAESTRO_WORKER_RUNTIME = "docker";
    else delete env.MAESTRO_WORKER_RUNTIME;
    const res = runScript([path.join(hookDir, script)], {
      input: JSON.stringify({
        cwd: root,
        session_id: sid,
        hook_event_name: "PreToolUse",
        tool_name: "AskUserQuestion",
        tool_input: { questions: [{ question, options: [{ label: "Yes" }, { label: "No" }] }] },
      }),
      encoding: "utf8",
      env,
    });
    expect(res.status).toBe(0);
    expect(res.stdout.trim()).not.toBe("");
    return JSON.parse(res.stdout).hookSpecificOutput as {
      permissionDecision: string;
      permissionDecisionReason: string;
    };
  };

  it("the worker question gate (containerized worker) denies with the refusal", () => {
    const root = forgedWorktree("gd-qgate");
    session(root, "worker-289-qgate", "@test");
    const out = run("maestro-worker-question-gate.js", root, "worker-289-qgate", "Which option should I use?", true);
    expect(out.permissionDecision).toBe("deny");
    expect(out.permissionDecisionReason).toMatch(/cannot be confirmed/);
  });

  it("the human review gate denies at a plan review stop with the review file written", () => {
    const root = forgedWorktree("gd-review");
    session(root, "worker-289-review", "human review");
    fs.mkdirSync(path.join(root, ".claude", "maestro-tasks"), { recursive: true });
    fs.writeFileSync(path.join(root, ".claude", "maestro-tasks", "289-foo.review.md"), "## Changed\n");
    const out = run(
      "maestro-human-review-gate.js",
      root,
      "worker-289-review",
      "Approve the review of 289-foo.md?",
      false
    );
    expect(out.permissionDecision).toBe("deny");
    expect(out.permissionDecisionReason).toMatch(/Human review round 1: .*cannot be confirmed/);
  });
});
