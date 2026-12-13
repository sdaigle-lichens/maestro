// `193`: landing with a pull request, through the REAL installed commands against real git repos (a
// bare origin, the main checkout, a task worktree) under os.tmpdir(). Shows that the `pr-opened`
// record is committed on the default branch, so pulling the merged PR is never blocked by it and
// never needs status.json resolved by hand; and the stops of `pr-plan`. Nothing is mocked.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { installRuntime, findUpPluginRoot } from "../../src/core/install.js";
import { writeConfig } from "../../src/core/config.js";
import { pinnedEnv } from "../helpers/env.js";
import { defaultish } from "./fixtures/configs.js";
import { fromTemplate } from "../helpers/template.js";
import { runScript } from "../helpers/run-script.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = findUpPluginRoot(here)!;
const PR = "https://example.test/pr/7";
const TRACKER = ".claude/maestro-tasks/status.json";

let tmp: string;
beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-193-")));
});
afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

function git(cwd: string, ...args: string[]): string {
  return execFileSync("git", ["-c", "user.email=t@t", "-c", "user.name=t", ...args], {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

function status(root: string, ...args: string[]) {
  const e: NodeJS.ProcessEnv = { ...pinnedEnv(tmp), CLAUDE_PROJECT_DIR: root };
  delete e.MAESTRO_WORKER_RUNTIME;
  delete e.CLAUDE_CODE_SESSION_ID;
  const res = runScript([path.join(root, ".claude", "scripts", "maestro-task-status.cjs"), ...args], {
    cwd: root,
    encoding: "utf8",
    env: e,
  });
  return { code: res.status ?? -1, out: `${res.stdout ?? ""}${res.stderr ?? ""}` };
}

function write(root: string, rel: string, content: string) {
  const file = path.join(root, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
}
const commitAll = (cwd: string, message: string) => {
  git(cwd, "add", "-A");
  git(cwd, "commit", "-q", "-m", message);
};
const tracker = (root: string) => JSON.parse(fs.readFileSync(path.join(root, TRACKER), "utf8"));

/** An installed project on main with a real bare origin; 001 is finished on task-001 in a worktree. */
async function project(): Promise<{ root: string; origin: string; wt: string }> {
  const origin = path.join(tmp, "origin.git");
  // The installed, committed project comes from a per-file template (277); origin and worktree are per test.
  const root = await fromTemplate("installed", path.join(tmp, "repo"), async (root) => {
    git(root, "init", "-q", "-b", "main");
    writeConfig(root, defaultish);
    await installRuntime(
      root,
      PLUGIN_ROOT,
      path.join(path.dirname(root), "reports.sqlite"),
      path.join(path.dirname(root), "tags.sqlite"),
      path.join(path.dirname(root), "handoffs.sqlite")
    );
    write(root, "app.txt", "app\n");
    write(root, ".claude/maestro-tasks/001-a.md", "# A\n\n## Blocked by\n\nNone\n");
    write(root, ".claude/maestro-tasks/002-b.md", "# B\n\n## Blocked by\n\n- `001-a.md`\n");
    expect(status(root, "sync").code).toBe(0);
    commitAll(root, "init");
  });
  git(tmp, "init", "-q", "--bare", "-b", "main", origin);
  git(root, "remote", "add", "origin", origin);
  git(root, "push", "-q", "-u", "origin", "main");
  git(root, "remote", "set-head", "origin", "main");
  const wt = path.join(tmp, "wt-001");
  git(root, "worktree", "add", "-q", "-b", "task-001", wt, "main");
  write(wt, "work.txt", "w\n");
  commitAll(wt, "work");
  git(wt, "push", "-q", "-u", "origin", "task-001");
  const done = status(root, "done", "001-a.md");
  expect(done.code, done.out).toBe(0);
  return { root, origin, wt };
}

/** The PR is merged on the remote by someone else: a merge commit, or a squash. */
function mergePrOnRemote(origin: string, how: "merge" | "squash"): string {
  const other = path.join(tmp, "other");
  git(tmp, "clone", "-q", origin, other);
  if (how === "merge") git(other, "merge", "-q", "--no-ff", "-m", "Merge PR 7", "origin/task-001");
  else {
    git(other, "merge", "-q", "--squash", "origin/task-001");
    git(other, "commit", "-q", "-m", "PR 7 (squashed)");
  }
  git(other, "push", "-q", "origin", "main");
  return git(other, "rev-parse", "HEAD");
}

describe("land-result --commit-record", () => {
  it("commits the record on the default branch, so the tracker has no local change", async () => {
    const { root, wt } = await project();
    expect(git(root, "status", "--porcelain", "--", TRACKER)).not.toBe("");
    const r = status(
      root,
      "land-result",
      "001-a.md",
      "pr-opened",
      PR,
      "--head",
      git(wt, "rev-parse", "HEAD"),
      "--commit-record"
    );
    expect(r.code, r.out).toBe(0);
    expect(r.out).toContain("not pushed");
    expect(git(root, "status", "--porcelain", "--", TRACKER)).toBe("");
    expect(git(root, "log", "-1", "--format=%s")).toBe("chore: record the pull request of 001-a.md");
    expect(git(root, "show", `HEAD:${TRACKER}`)).toContain("pr-opened");
    expect(git(root, "rev-parse", "origin/main")).not.toBe(git(root, "rev-parse", "main"));
  });

  it("pulling the merged PR is not blocked, nothing is hand-resolved, and mark-merged finds the record", async () => {
    const { root, origin, wt } = await project();
    const head = git(wt, "rev-parse", "HEAD");
    expect(status(root, "land-result", "001-a.md", "pr-opened", PR, "--head", head, "--commit-record").code).toBe(0);
    // Another session's uncommitted record is a plain local change and is not lost by anything below.
    const mergeCommit = mergePrOnRemote(origin, "merge");

    git(root, "pull", "-q", "--no-rebase", "--no-edit");
    expect(git(root, "status", "--porcelain", "--untracked-files=no")).toBe("");
    expect(tracker(root)["001-a.md"].landing).toMatchObject({ result: "pr-opened", url: PR });
    expect(tracker(root)["002-b.md"].status).toBe("blocked");

    const m = status(root, "mark-merged", "001-a.md");
    expect(m.code, m.out).toBe(0);
    expect(tracker(root)["001-a.md"].landing.result).toBe("merged");
    expect(tracker(root)["002-b.md"].status).toBe("ready");
    expect(git(root, "merge-base", "--is-ancestor", mergeCommit, "main")).toBe("");
    // 210: the merged PR's head is on the default branch, so mark-merged removes the worktree and deletes the branch with -d.
    expect(fs.existsSync(wt)).toBe(false);
    expect(git(root, "branch", "--list", "task-001")).toBe("");
  });

  it("a squash merge is marked with --merged-as, again with no change to discard", async () => {
    const { root, origin, wt } = await project();
    const head = git(wt, "rev-parse", "HEAD");
    expect(status(root, "land-result", "001-a.md", "pr-opened", PR, "--head", head, "--commit-record").code).toBe(0);
    const squashed = mergePrOnRemote(origin, "squash");

    git(root, "pull", "-q", "--no-rebase", "--no-edit");
    expect(status(root, "mark-merged", "001-a.md").code).toBe(1);
    const m = status(root, "mark-merged", "001-a.md", "--merged-as", squashed);
    expect(m.code, m.out).toBe(0);
    expect(tracker(root)["001-a.md"].landing).toMatchObject({ result: "merged", sha: squashed });
    expect(tracker(root)["002-b.md"].status).toBe("ready");
  });

  it("off the default branch it keeps the record, commits nothing, and says what to run", async () => {
    const { root, wt } = await project();
    git(root, "switch", "-q", "-c", "elsewhere");
    const before = git(root, "rev-parse", "HEAD");
    const r = status(
      root,
      "land-result",
      "001-a.md",
      "pr-opened",
      PR,
      "--head",
      git(wt, "rev-parse", "HEAD"),
      "--commit-record"
    );
    expect(r.code, r.out).toBe(0);
    expect(r.out).toContain("was NOT committed");
    expect(r.out).toContain("--commit-record");
    expect(git(root, "rev-parse", "HEAD")).toBe(before);
    expect(tracker(root)["001-a.md"].landing.result).toBe("pr-opened");
  });

  it("commits only the tracker: other staged and unstaged files stay as they were", async () => {
    const { root, wt } = await project();
    write(root, "app.txt", "edited\n");
    write(root, "staged.txt", "s\n");
    git(root, "add", "staged.txt");
    expect(
      status(
        root,
        "land-result",
        "001-a.md",
        "pr-opened",
        PR,
        "--head",
        git(wt, "rev-parse", "HEAD"),
        "--commit-record"
      ).code
    ).toBe(0);
    expect(git(root, "show", "--name-only", "--format=", "HEAD")).toBe(TRACKER);
    expect(git(root, "status", "--porcelain", "--untracked-files=no")).toContain("A  staged.txt");
    expect(fs.readFileSync(path.join(root, "app.txt"), "utf8")).toBe("edited\n");
  });
});

describe("pr-plan", () => {
  it("is ready with the default branch as the base when the PR skill is installed", async () => {
    const { root } = await project();
    const cfg = JSON.parse(fs.readFileSync(path.join(root, ".claude/maestro.json"), "utf8"));
    write(root, ".claude/maestro.json", JSON.stringify({ ...cfg, pr_skill: "create-pr" }));
    write(root, ".claude/skills/create-pr/SKILL.md", "---\nname: create-pr\ndescription: x\n---\n");
    const r = status(root, "pr-plan");
    expect(r.code, r.out).toBe(0);
    expect(r.out).toContain("PR-READY skill=create-pr base=main args=base: main");
  });

  it("stops naming the skill and the setting when the PR skill is not installed", async () => {
    const { root } = await project();
    const r = status(root, "pr-plan");
    expect(r.code).toBe(1);
    expect(r.out).toContain("PR-STOPPED (missing-skill)");
    expect(r.out).toContain("`git:create-pr`");
    expect(r.out).toContain("pr_skill");
    expect(r.out).toContain("Nothing was pushed");
  });

  it("stops when origin/HEAD is unset, before judging the skill", async () => {
    const { root } = await project();
    git(root, "remote", "set-head", "origin", "--delete");
    const r = status(root, "pr-plan");
    expect(r.code).toBe(1);
    expect(r.out).toContain("PR-STOPPED (missing-base)");
    expect(r.out).toContain("git remote set-head origin --auto");
    expect(r.out).toContain("Nothing was pushed");
  });
});

/** Every ref origin holds, as `git ls-remote` prints it. The PR stops must leave this unchanged. */
const remoteRefs = (root: string) => git(root, "ls-remote", "origin");

function setPrSkill(root: string, value: unknown) {
  const cfg = JSON.parse(fs.readFileSync(path.join(root, ".claude/maestro.json"), "utf8"));
  write(root, ".claude/maestro.json", JSON.stringify({ ...cfg, pr_skill: value }));
}

function installProjectSkill(root: string, id: string) {
  write(root, `.claude/skills/${id}/SKILL.md`, `---\nname: ${id}\ndescription: x\n---\n`);
}

describe("pr-plan: the pr_skill setting and the base, in a real project", () => {
  it("a custom pr_skill is the skill that is named and passed, not the default", async () => {
    const { root } = await project();
    setPrSkill(root, "my-pr");
    installProjectSkill(root, "my-pr");
    const r = status(root, "pr-plan");
    expect(r.code, r.out).toBe(0);
    expect(r.out).toContain("PR-READY skill=my-pr base=main args=base: main");
  });

  it("a custom pr_skill that is not installed is the one named, with the setting that changes it", async () => {
    const { root } = await project();
    setPrSkill(root, "my-pr");
    const r = status(root, "pr-plan");
    expect(r.code).toBe(1);
    expect(r.out).toContain("PR-STOPPED (missing-skill)");
    expect(r.out).toContain("`my-pr`");
    expect(r.out).toContain("pr_skill");
    expect(r.out).toContain("Nothing was pushed");
  });

  it("a blank or whitespace pr_skill is the default, git:create-pr", async () => {
    const { root } = await project();
    for (const blank of ["", "   "]) {
      setPrSkill(root, blank);
      const r = status(root, "pr-plan");
      expect(r.code, `pr_skill=${JSON.stringify(blank)}: ${r.out}`).toBe(1);
      expect(r.out).toContain("PR-STOPPED (missing-skill)");
      expect(r.out).toContain("`git:create-pr`");
    }
  });

  it("the default base is origin/HEAD: a non-main default branch such as dev is the base, passed as base: dev", async () => {
    const { root } = await project();
    git(root, "push", "-q", "origin", "main:refs/heads/dev");
    git(root, "fetch", "-q", "origin");
    git(root, "remote", "set-head", "origin", "dev");
    setPrSkill(root, "my-pr");
    installProjectSkill(root, "my-pr");
    const r = status(root, "pr-plan");
    expect(r.code, r.out).toBe(0);
    expect(r.out).toContain("PR-READY skill=my-pr base=dev args=base: dev");
  });

  it("the stops and the ready verdict push nothing: origin's refs are the same before and after", async () => {
    const { root } = await project();
    const before = remoteRefs(root);
    expect(status(root, "pr-plan").code).toBe(1); // missing skill (default)
    setPrSkill(root, "my-pr");
    expect(status(root, "pr-plan").code).toBe(1); // missing custom skill
    installProjectSkill(root, "my-pr");
    expect(status(root, "pr-plan").code).toBe(0); // ready
    git(root, "remote", "set-head", "origin", "--delete");
    expect(status(root, "pr-plan").code).toBe(1); // missing base
    expect(remoteRefs(root)).toBe(before);
  });

  it("missing-base is judged before the skill: an unset origin/HEAD names the fix even with a custom skill", async () => {
    const { root } = await project();
    setPrSkill(root, "my-pr");
    git(root, "remote", "set-head", "origin", "--delete");
    const r = status(root, "pr-plan");
    expect(r.out).toContain("PR-STOPPED (missing-base)");
    expect(r.out).not.toContain("missing-skill");
  });
});

// `226` through the real `pr-plan`: the default PR skill, `git:create-pr`, is a plugin skill, so the
// user settings file decides it. An unreadable file (EACCES/EPERM) is "cannot confirm", not "not
// enabled", so landing is not blocked. A readable file that does not enable the plugin still stops it.
// status() pins HOME to `tmp`, so the user settings file is `<tmp>/.claude/settings.json`.
describe("pr-plan: a settings file that cannot be read does not block the PR skill", () => {
  const isRoot = typeof process.getuid === "function" && process.getuid() === 0;
  const itUnlessRoot = isRoot ? it.skip : it;
  const userSettings = () => path.join(tmp, ".claude", "settings.json");

  /** The git plugin installed (listed in installed_plugins.json) and shipping create-pr. */
  function installGitPlugin(): void {
    const installPath = path.join(tmp, ".claude", "plugins", "cache", "git");
    write(installPath, "skills/create-pr/SKILL.md", "---\nname: create-pr\ndescription: x\n---\n");
    write(
      tmp,
      ".claude/plugins/installed_plugins.json",
      JSON.stringify({ version: 2, plugins: { "git@maestro": [{ installPath }] } })
    );
  }

  itUnlessRoot(
    "the PR skill counts as available and landing is not blocked when the user settings file cannot be read",
    async () => {
      const { root } = await project();
      installGitPlugin();
      write(tmp, ".claude/settings.json", JSON.stringify({ enabledPlugins: { "git@maestro": true } }));
      fs.chmodSync(userSettings(), 0o000);
      const r = status(root, "pr-plan");
      expect(r.code, r.out).toBe(0);
      expect(r.out).toContain("PR-READY skill=git:create-pr base=main");
      expect(r.out).not.toContain("PR-STOPPED");
    }
  );

  it("negative control: a readable settings file that does not enable the plugin still stops landing", async () => {
    const { root } = await project();
    installGitPlugin();
    write(tmp, ".claude/settings.json", JSON.stringify({ enabledPlugins: { "other@maestro": true } }));
    const r = status(root, "pr-plan");
    expect(r.code).toBe(1);
    expect(r.out).toContain("PR-STOPPED (missing-skill)");
    expect(r.out).toContain("`git:create-pr`");
    expect(r.out).not.toContain("PR-READY");
  });

  it("a missing settings file, with the plugin installed, still stops landing", async () => {
    const { root } = await project();
    installGitPlugin();
    expect(fs.existsSync(userSettings())).toBe(false);
    const r = status(root, "pr-plan");
    expect(r.code).toBe(1);
    expect(r.out).toContain("PR-STOPPED (missing-skill)");
  });

  it("an unparseable settings file, with the plugin installed, still stops landing", async () => {
    const { root } = await project();
    installGitPlugin();
    write(tmp, ".claude/settings.json", "{ not json");
    const r = status(root, "pr-plan");
    expect(r.code).toBe(1);
    expect(r.out).toContain("PR-STOPPED (missing-skill)");
  });
});

describe("land-result pr-opened: refusals record nothing", () => {
  it("a non-URL, a malformed head, an unknown head and a task that is not done are each refused, and nothing changes", async () => {
    const { root, wt } = await project();
    const head = git(wt, "rev-parse", "HEAD");
    const headBefore = git(root, "rev-parse", "HEAD");
    const trackerBefore = fs.readFileSync(path.join(root, TRACKER), "utf8");

    let r = status(root, "land-result", "001-a.md", "pr-opened", "not-a-url", "--head", head, "--commit-record");
    expect(r.code).toBe(1);
    expect(r.out).toContain("is not an http(s) pull request URL");

    r = status(root, "land-result", "001-a.md", "pr-opened", PR, "--head", "zz-not-hex", "--commit-record");
    expect(r.code).toBe(1);
    expect(r.out).toContain("--head needs the PR head's commit id");

    r = status(
      root,
      "land-result",
      "001-a.md",
      "pr-opened",
      PR,
      "--head",
      "0123456789abcdef0123456789abcdef01234567",
      "--commit-record"
    );
    expect(r.code).toBe(1);
    expect(r.out).toContain("is not in this repository");

    r = status(root, "land-result", "002-b.md", "pr-opened", PR, "--head", head, "--commit-record");
    expect(r.code).toBe(1);
    expect(r.out).toContain("is not done");

    expect(git(root, "rev-parse", "HEAD")).toBe(headBefore);
    expect(fs.readFileSync(path.join(root, TRACKER), "utf8")).toBe(trackerBefore);
    expect(tracker(root)["001-a.md"].landing).toBeUndefined();
  });
});

describe("pr-opened: dependents wait, and the worktree and branch survive until mark-merged", () => {
  it("right after the record the dependent is blocked, the worktree and branch exist, and mark-merged refuses before the merge", async () => {
    const { root, wt } = await project();
    expect(
      status(
        root,
        "land-result",
        "001-a.md",
        "pr-opened",
        PR,
        "--head",
        git(wt, "rev-parse", "HEAD"),
        "--commit-record"
      ).code
    ).toBe(0);
    expect(tracker(root)["002-b.md"].status).toBe("blocked");
    expect(fs.existsSync(wt)).toBe(true);
    expect(git(root, "worktree", "list")).toContain(wt);
    expect(git(root, "branch", "--list", "task-001")).toContain("task-001");
    const m = status(root, "mark-merged", "001-a.md");
    expect(m.code, m.out).toBe(1);
    expect(tracker(root)["001-a.md"].landing.result).toBe("pr-opened");
    expect(tracker(root)["002-b.md"].status).toBe("blocked");
  });
});

describe("the end list, through the installed maestro-end-skills.cjs", () => {
  const LANDING = "maestro:land-the-task-with-pr";
  function endLine(root: string): string {
    const r = runScript([path.join(root, ".claude", "scripts", "maestro-end-skills.cjs")], {
      cwd: root,
      encoding: "utf8",
      env: { ...pinnedEnv(tmp), CLAUDE_PROJECT_DIR: root },
    });
    expect(r.status).toBe(0);
    expect(r.stderr).toBe("");
    return r.stdout.trim();
  }
  function setEnd(root: string, maestro: string[], landing: string | null) {
    const cfg = JSON.parse(fs.readFileSync(path.join(root, ".claude/maestro.json"), "utf8"));
    write(
      root,
      ".claude/maestro.json",
      JSON.stringify({ ...cfg, end_skills: { ...cfg.end_skills, maestro }, landing_skill: landing })
    );
  }

  it("the selected PR landing skill runs once, last, and is not in the Maestro end list", async () => {
    const { root } = await project();
    setEnd(root, ["maestro:notes", LANDING], LANDING);
    expect(endLine(root)).toBe(
      "End skills — run these now, in order, with the Skill tool: /maestro:notes, then /" + LANDING + "."
    );
  });

  it("not selected, the PR landing skill is never listed at all, even when a list names it", async () => {
    const { root } = await project();
    setEnd(root, ["maestro:notes", LANDING], null);
    const line = endLine(root);
    expect(line).toBe("End skills — run these now, in order, with the Skill tool: /maestro:notes.");
    expect(line).not.toContain("land-the-task-with-pr");
  });
});

describe("the install manifests: both installers ship the availability lib pr-plan requires", () => {
  it("the app's install and the terminal install copy it, byte-identical to the plugin's built lib", async () => {
    const { root } = await project();
    const terminal = path.join(tmp, "terminal");
    fs.mkdirSync(terminal, { recursive: true });
    git(terminal, "init", "-q", "-b", "main");
    const res = runScript([path.join(PLUGIN_ROOT, "scripts", "maestro-install.js"), terminal], {
      cwd: terminal,
      encoding: "utf8",
      env: pinnedEnv(tmp),
    });
    expect(res.status, `${res.stdout}${res.stderr}`).toBe(0);
    const rel = path.join(".claude", "scripts", "lib", "maestro-skill-availability.cjs");
    const built = fs.readFileSync(path.join(PLUGIN_ROOT, "scripts", "lib", "maestro-skill-availability.cjs"));
    expect(fs.readFileSync(path.join(root, rel))).toEqual(built);
    expect(fs.readFileSync(path.join(terminal, rel))).toEqual(built);
  });
});
