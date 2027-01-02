// `457` part 4: a Docker worker's packages after a merge. The merge turn's install step (every package manager, the
// host turn unchanged, the real `merge-turn` CLI, and the printed check run on a real merge), the pnpm store variable
// in both containers and refused in a project's own image and secrets, and the texts that state the step.
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { findUpPluginRoot } from "../../src/core/install.js";
import { mergeTurnSteps } from "../../src/core/merge-turn-gate.js";
import { renderRuntime } from "../../src/core/runtime-instructions.js";
import {
  CONTAINER_PNPM_STORE,
  checkDockerfileFragment,
  installCommandFor,
  launcherEnvNames,
  mergeTurnInstall,
  reservedEnvReason,
  workerInstallArgs,
  workerRunArgs,
} from "../../src/core/worker-runtime.js";
import { EPIC, TASK, git, setupEpicRepo, type EpicRepo } from "../helpers/worker-epic-189.js";
import { pinnedEnv } from "../helpers/env.js";

const PLUGIN_ROOT = findUpPluginRoot(path.dirname(fileURLToPath(import.meta.url)))!;
const WT = "/abs/p-task-189";
const SHA = "a".repeat(40);
const PNPM = `pnpm --dir ${WT} install --frozen-lockfile --config.confirmModulesPurge=false --store-dir /pnpm-store`;

let tmp: string;
beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "docker-deps-457-")));
});
afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

describe("the merge turn's install step (457)", () => {
  it.each([
    ["pnpm-lock.yaml", PNPM],
    ["yarn.lock", `yarn --cwd ${WT} install --frozen-lockfile`],
    ["package-lock.json", `npm --prefix ${WT} ci`],
  ])("%s: the launcher's own frozen install, for the worktree", (lockfile, command) => {
    fs.writeFileSync(path.join(tmp, lockfile), "");
    expect(mergeTurnInstall(tmp, WT)).toEqual({ lockfile, command });
  });

  it("is the launcher's command with only the folder added", () => {
    for (const pm of ["pnpm", "yarn", "npm"]) {
      const [program, , , ...rest] = installCommandFor(pm, WT)!;
      expect([program, ...rest]).toEqual(installCommandFor(pm));
    }
  });

  it("an unknown package manager gives no step, and the turn's text is as before", () => {
    expect(mergeTurnInstall(tmp, WT)).toBeNull();
    fs.writeFileSync(path.join(tmp, "package.json"), JSON.stringify({ packageManager: "bun@1.2.0" }));
    expect(mergeTurnInstall(tmp, WT)).toBeNull();
    const steps = mergeTurnSteps(TASK, WT, SHA, false, null);
    expect(steps).toBe(mergeTurnSteps(TASK, WT, SHA));
    expect(steps).not.toContain("install");
    expect(steps).toContain("(3) when plugin files or their sources changed");
    expect(steps).toContain("(5) when it is green");
  });

  it("sits right after the merge, before the version commit and the tests, and only on a changed lockfile", () => {
    const steps = mergeTurnSteps(TASK, WT, SHA, false, { lockfile: "pnpm-lock.yaml", command: PNPM });
    const at = (text: string) => {
      expect(steps).toContain(text);
      return steps.indexOf(text);
    };
    const order = [
      at("(2) merge the handed commit"),
      at("(3) when the merge changed the lockfile"),
      at(PNPM),
      at("skip this step"),
      at("(4) when plugin files or their sources changed"),
      at("(5) run the project's full suite"),
      at("(6) when it is green"),
    ];
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  it("a host worker's turn never holds it", () => {
    const install = { lockfile: "pnpm-lock.yaml", command: PNPM };
    expect(mergeTurnSteps(TASK, WT, SHA, true, install)).toBe(mergeTurnSteps(TASK, WT, SHA, true));
    expect(mergeTurnSteps(TASK, WT, SHA, true, install)).not.toContain("lockfile");
  });

  // Fixed text, written out: the host turn as it was before 457, the bare folder after `--worktree` included.
  it.each([
    ["a plain path", "/abs/p-task-189", "/abs/p-task-189"],
    ["a path with a space", "/abs/my wt/p-task-189", "'/abs/my wt/p-task-189'"],
  ])("a host worker's turn is the same text as before: %s", (_, worktree, gitFolder) => {
    expect(mergeTurnSteps("189-host.md", worktree, SHA, true)).toBe(
      "(1) get the commit approval for your branch's current commit (git rev-parse HEAD in your worktree); " +
        `(2) detach HEAD at that commit: git -C ${gitFolder} switch --detach; ` +
        `(3) merge the handed commit, never rebase, with exactly this command, alone in the call: git -C ${gitFolder} merge ${SHA} ` +
        "(on a conflict, resolve it in your worktree and run git commit: the same commit approval covers it, so ask for nothing new); " +
        "(4) on the still-detached HEAD, if the project requires a version bump for your changed files and your version is not higher than the handed commit's " +
        "(read it from the handed commit, never from this checkout's view of the default branch), add one commit with only the version change; " +
        "when the merge conflicted, set the version in the conflict resolution instead, with no extra commit. " +
        "That extra commit is not covered by this turn's approval: run the tests your change affects on the merge commit, then ask for a new commit approval for the merge commit, naming that run, and commit only once it is approved; " +
        "(5) move your branch to that last commit with the advance-branch command your worktree's sandbox.excludedCommands lists, " +
        `exactly as listed and alone in the call (node <installed plugin>/scripts/maestro-advance-branch.cjs --task 189 --worktree ${worktree}); ` +
        `(6) run the project's full suite: node .claude/scripts/maestro-task-status.cjs tested 189-host.md --base ${SHA}; ` +
        "(7) when it is green, ask for the merge approval for the new commit."
    );
  });
});

describe("the real merge-turn command (457)", () => {
  let repo: EpicRepo;
  beforeEach(async () => {
    repo = await setupEpicRepo(tmp);
  }, 60_000);

  const commitOnMain = (file: string, text: string) => {
    fs.writeFileSync(path.join(repo.root, file), text);
    git(repo.home, repo.root, "add", file);
    git(repo.home, repo.root, "commit", "-q", "-m", file);
    return git(repo.home, repo.root, "rev-parse", "HEAD");
  };
  const recordWorker = (runtime: "host" | "docker") => {
    const file = path.join(repo.root, ".claude", "epics", EPIC, "state.json");
    const state = JSON.parse(fs.readFileSync(file, "utf8"));
    state.workers = [{ name: "w-457", task: TASK, added_at: "2026-01-01T00:00:00.000Z", runtime }];
    fs.writeFileSync(file, JSON.stringify(state));
  };
  const turnText = () => {
    const r = repo.cli(["merge-turn", TASK, "--base", "main"]);
    expect(r.status, r.stderr).toBe(0);
    return r.stdout;
  };
  /** The check exactly as the turn prints it, run by a shell. */
  const runPrintedCheck = (turn: string) => {
    const command = /\((git -C \S+ diff --name-only HEAD~1 HEAD -- \S+) prints its name\)/.exec(turn)?.[1];
    expect(command).toBeTruthy();
    return execFileSync("sh", ["-c", command!], { encoding: "utf8", env: pinnedEnv(repo.home, {}) }).trim();
  };

  it("a Docker worker is handed the step; its check names a lockfile the merge changed", () => {
    const base = commitOnMain("pnpm-lock.yaml", "lockfileVersion: '9.0'\n");
    recordWorker("docker");
    const turn = turnText();
    expect(turn).toContain(
      `: pnpm --dir ${repo.wt} install --frozen-lockfile --config.confirmModulesPurge=false --store-dir ${CONTAINER_PNPM_STORE};`
    );
    git(repo.home, repo.wt, "merge", "--no-edit", base);
    expect(runPrintedCheck(turn)).toBe("pnpm-lock.yaml");
  }, 60_000);

  it("the check prints nothing when the merge left the lockfile as the branch had it", () => {
    commitOnMain("pnpm-lock.yaml", "lockfileVersion: '9.0'\n");
    git(repo.home, repo.wt, "merge", "--no-edit", "main");
    const base = commitOnMain("other.txt", "x\n");
    recordWorker("docker");
    const turn = turnText();
    git(repo.home, repo.wt, "merge", "--no-edit", base);
    expect(runPrintedCheck(turn)).toBe("");
  }, 60_000);

  it("a host worker, and a project with no known package manager, get no install step", () => {
    recordWorker("docker");
    const unknown = turnText();
    expect(unknown).toContain("Your merge turn.");
    expect(unknown).not.toContain("--frozen-lockfile");
    expect(repo.cli(["merge-turn", TASK, "--release"]).status).toBe(0);
    commitOnMain("pnpm-lock.yaml", "lockfileVersion: '9.0'\n");
    recordWorker("host");
    const host = turnText();
    expect(host).toContain("switch --detach");
    expect(host).not.toContain("--frozen-lockfile");
  }, 60_000);
});

describe("the pnpm store variable (457)", () => {
  const store = [{ source: "vol", target: CONTAINER_PNPM_STORE, readonly: false }];
  const names = ["npm_config_store_dir", "pnpm_config_store_dir"];
  const install = (mounts: typeof store) =>
    workerInstallArgs({ tag: "t", name: "w", worktreePath: WT, mounts, command: installCommandFor("pnpm")! });
  const agent = (mounts: typeof store) =>
    workerRunArgs({ tag: "t", name: "w", taskRel: ".claude/maestro-tasks/189-x.md", repoRoot: "/abs/p", mounts });

  it.each([
    ["install", install],
    ["agent", agent],
  ])("the %s container gets both names with the store mounted, neither without", (_label, args) => {
    const on = args(store);
    for (const n of names) {
      const i = on.indexOf(`${n}=${CONTAINER_PNPM_STORE}`);
      expect(on[i - 1], n).toBe("-e");
    }
    expect(args([]).join(" ")).not.toContain("store_dir");
  });

  it.each(["pnpm_config_store_dir", "pnpm_config_registry", "PNPM_CONFIG_STORE_DIR"])(
    "a project's Dockerfile fragment may not set %s",
    (name) => {
      const r = checkDockerfileFragment(`ENV ${name}=/x\n`, "worker.Dockerfile");
      expect(r.ok).toBe(false);
      expect(JSON.stringify(r)).toContain(`ENV ${name} is reserved`);
    }
  );

  it("the secrets filter follows the launcher's names: the pnpm family is refused, an ordinary name is not", () => {
    expect(launcherEnvNames()).toContain("pnpm_config_store_dir");
    expect(reservedEnvReason("pnpm_config_store_dir")).not.toBeNull();
    expect(reservedEnvReason("pnpm_config_registry")).not.toBeNull();
    const without = launcherEnvNames().filter((n) => !n.startsWith("pnpm_"));
    expect(reservedEnvReason("pnpm_config_registry", without)).toBeNull();
    expect(reservedEnvReason("AWS_REGION")).toBeNull();
  });
});

describe("the texts that state it (457)", () => {
  const reference = (...p: string[]) =>
    fs.readFileSync(path.join(PLUGIN_ROOT, "skills", ...p), "utf8").replace(/\s+/g, " ");

  it("a Docker worker is told to use the package manager, a host worker is not", () => {
    const sentence =
      "Add a dependency with the project's package manager (such as `pnpm add`), never by editing the lockfile by hand.";
    expect(renderRuntime("worker", true)).toContain(sentence);
    expect(renderRuntime("worker", false)).not.toContain(sentence);
    expect(renderRuntime("merge", true)).toContain("the install the turn prints when the merge changed the lockfile");
    expect(renderRuntime("merge", false)).not.toContain("the install the turn prints");
  });

  it("the worker's and the manager's references give the turn's condition, command source and order", () => {
    const worker = reference("land-the-task", "references", "containerized-worker.md");
    const manager = reference("maestro-manager", "references", "containerized-worker.md");
    for (const [text, order] of [
      [worker, "before any other commit or test run"],
      [manager, "before any version commit or test run"],
    ] as const) {
      const from = text.indexOf("Right after the merge (after the resolution commit when it conflicted)");
      expect(from).toBeGreaterThan(-1);
      const step = text.slice(from, from + 420);
      expect(step).toContain("when the merge changed the lockfile");
      expect(step).toContain("frozen install command the turn");
      expect(step).toContain(order);
    }
  });
});
