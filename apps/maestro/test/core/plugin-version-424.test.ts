// The plugin version check and its base (task 424), in-process from the real scripts in scratch repositories,
// plus one real process run of the check for each exit contract. Plugin manifests live under plugins/<name>/.
import fs from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  cleanupHomes,
  isolateGitConfig,
  loadScript,
  makeRepo,
  newHome,
  ROOT,
  Repo,
  runNode,
  VERSION_CHECK,
} from "../helpers/git-repo-424.js";

const verifyBaseLib = () => loadScript(path.join(ROOT, "scripts/verify-base.mjs"), { env: {} }).exports;
const checkLib = (cwd: string) => loadScript(VERSION_CHECK, { cwd, env: {} }).exports;
const manifest = (name: string) => "plugins/" + name + "/.claude-plugin/plugin.json";
const setVersion = (repo: Repo, name: string, version: string) =>
  repo.write(manifest(name), JSON.stringify({ name, version }, null, 2) + "\n");

/** main with one plugin at 1.0.0, and a feature branch cut from it. */
function pluginRepo(): Repo {
  const repo = makeRepo("main");
  setVersion(repo, "alpha", "1.0.0");
  repo.write("plugins/alpha/skills.txt", "one\n");
  repo.write("README.md", "hello\n");
  repo.commit("base");
  repo.git("branch", "feature");
  return repo;
}

let restore: () => void;
beforeAll(() => {
  restore = isolateGitConfig();
});
afterAll(() => {
  restore();
  cleanupHomes();
});

describe("verify base (in-process)", () => {
  it("compares with the local default branch from a feature branch", () => {
    const repo = pluginRepo();
    repo.git("checkout", "-q", "feature");
    const base = verifyBaseLib().verifyBase(repo.root, {});
    expect(base.ok).toBe(true);
    expect(base.label).toBe("main");
    expect(base.tip).toBe(repo.git("rev-parse", "main"));
    expect(base.mergeBase).toBe(repo.git("rev-parse", "main"));
  });

  it("uses origin's copy on the default branch when it exists", () => {
    const repo = pluginRepo();
    const tip = repo.git("rev-parse", "main");
    repo.git("update-ref", "refs/remotes/origin/main", tip);
    const base = verifyBaseLib().verifyBase(repo.root, {});
    expect(base.label).toBe("origin/main");
    expect(base.tip).toBe(tip);
  });

  it("refuses on the default branch with no origin copy", () => {
    const repo = pluginRepo();
    const base = verifyBaseLib().verifyBase(repo.root, {});
    expect(base.ok).toBe(false);
    expect(base.reason).toBe("on main with no origin/main to compare with");
  });

  it("uses the pull request's base in CI", () => {
    const repo = pluginRepo();
    repo.git("update-ref", "refs/remotes/origin/develop", repo.git("rev-parse", "main"));
    const base = verifyBaseLib().verifyBase(repo.root, { GITHUB_BASE_REF: "develop" });
    expect(base.ok).toBe(true);
    expect(base.label).toBe("origin/develop");
  });

  it("says the base is missing when the pull request's base is not fetched", () => {
    const repo = pluginRepo();
    const base = verifyBaseLib().verifyBase(repo.root, { GITHUB_BASE_REF: "absent" });
    expect(base.ok).toBe(false);
    expect(base.reason).toBe("origin/absent is not in this clone (fetch more history)");
  });

  it("uses the commit the branch had before a push", () => {
    const repo = pluginRepo();
    const before = repo.git("rev-parse", "main");
    const base = verifyBaseLib().verifyBase(repo.root, { MAESTRO_VERIFY_PUSH_BEFORE: before });
    expect(base.ok).toBe(true);
    expect(base.tip).toBe(before);
    expect(base.label.startsWith("the commit before the push")).toBe(true);
  });

  it("says there is no base when the push created the branch", () => {
    const repo = pluginRepo();
    const base = verifyBaseLib().verifyBase(repo.root, { MAESTRO_VERIFY_PUSH_BEFORE: "0".repeat(40) });
    expect(base.reason).toBe("the push created the branch, so there is no commit from before it");
  });

  it("says CI set no base when it sets neither variable", () => {
    const repo = pluginRepo();
    const base = verifyBaseLib().verifyBase(repo.root, { CI: "true" });
    expect(base.reason).toBe("CI set neither GITHUB_BASE_REF nor MAESTRO_VERIFY_PUSH_BEFORE");
  });

  it("refuses when there is no default branch", () => {
    const repo = makeRepo("trunk");
    repo.write("a.txt", "x\n");
    repo.commit("base");
    expect(verifyBaseLib().verifyBase(repo.root, {}).reason).toBe("no default branch (main or master)");
  });

  it("compares with the default branch from a detached HEAD", () => {
    const repo = pluginRepo();
    repo.git("checkout", "-q", "--detach");
    expect(verifyBaseLib().verifyBase(repo.root, {}).label).toBe("main");
  });

  it("says there is no shared commit when the history is unrelated", () => {
    const repo = pluginRepo();
    repo.git("checkout", "-q", "--orphan", "island");
    repo.write("island.txt", "x\n");
    repo.commit("island");
    const base = verifyBaseLib().verifyBase(repo.root, {});
    expect(base.reason).toBe("HEAD and main share no commit in this clone (fetch more history)");
  });
});

describe("plugin version check (in-process, the real check function)", () => {
  it("fails a plugin change without a bump, with the version and the base named", () => {
    const repo = pluginRepo();
    repo.git("checkout", "-q", "feature");
    repo.write("plugins/alpha/skills.txt", "two\n");
    repo.commit("change");
    const base = verifyBaseLib().verifyBase(repo.root, {});
    const problems = checkLib(repo.root).check(repo.root, base);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("plugins/alpha/ changed, but");
    expect(problems[0]).toContain("'s version 1.0.0 is not higher than 1.0.0 on main");
  });

  it("fails a version lower than the base's", () => {
    const repo = pluginRepo();
    repo.git("checkout", "-q", "feature");
    setVersion(repo, "alpha", "0.9.0");
    const base = verifyBaseLib().verifyBase(repo.root, {});
    expect(checkLib(repo.root).check(repo.root, base)[0]).toContain("is not higher than 1.0.0");
  });

  it("passes a higher version", () => {
    const repo = pluginRepo();
    repo.git("checkout", "-q", "feature");
    repo.write("plugins/alpha/skills.txt", "two\n");
    setVersion(repo, "alpha", "1.0.1");
    repo.commit("bump");
    const base = verifyBaseLib().verifyBase(repo.root, {});
    expect(checkLib(repo.root).check(repo.root, base)).toEqual([]);
  });

  it("counts an uncommitted change, and an untracked one, against the bump", () => {
    const repo = pluginRepo();
    repo.git("checkout", "-q", "feature");
    repo.write("plugins/alpha/new.txt", "untracked\n");
    const base = verifyBaseLib().verifyBase(repo.root, {});
    expect(checkLib(repo.root).check(repo.root, base)).toHaveLength(1);
  });

  it("passes a branch behind the default branch that did not touch a plugin", () => {
    const repo = pluginRepo();
    repo.git("checkout", "-q", "feature");
    repo.write("docs.txt", "docs\n");
    repo.commit("docs");
    repo.git("checkout", "-q", "main");
    setVersion(repo, "alpha", "1.0.1");
    repo.commit("main bump");
    repo.git("checkout", "-q", "feature");
    const base = verifyBaseLib().verifyBase(repo.root, {});
    expect(checkLib(repo.root).check(repo.root, base)).toEqual([]);
  });

  it("skips a plugin the default branch does not have yet, and one the branch removed", () => {
    const repo = pluginRepo();
    repo.git("checkout", "-q", "feature");
    setVersion(repo, "beta", "0.1.0");
    repo.write("plugins/beta/x.txt", "x\n");
    repo.git("rm", "-q", "-r", "plugins/alpha");
    repo.commit("add beta, remove alpha");
    const base = verifyBaseLib().verifyBase(repo.root, {});
    expect(checkLib(repo.root).check(repo.root, base)).toEqual([]);
  });

  it("fails a version that is not semantic", () => {
    const repo = pluginRepo();
    repo.git("checkout", "-q", "feature");
    setVersion(repo, "alpha", "v2");
    const base = verifyBaseLib().verifyBase(repo.root, {});
    expect(checkLib(repo.root).check(repo.root, base)[0]).toContain('version "v2" is not a semantic version');
  });

  it("catches a plugin merged to the default branch without a bump, with a landing commit after it", () => {
    const repo = pluginRepo();
    const origin = repo.git("rev-parse", "main");
    repo.git("update-ref", "refs/remotes/origin/main", origin);
    repo.write("plugins/alpha/skills.txt", "merged without bump\n");
    repo.commit("merge change");
    repo.write("landing.txt", "record\n");
    repo.commit("landing record");
    const base = verifyBaseLib().verifyBase(repo.root, {});
    expect(base.label).toBe("origin/main");
    expect(checkLib(repo.root).check(repo.root, base)[0]).toContain("is not higher than 1.0.0 on origin/main");
  });

  it("catches the same on a push to the default branch, comparing with the commit before the push", () => {
    const repo = pluginRepo();
    const before = repo.git("rev-parse", "main");
    repo.write("plugins/alpha/skills.txt", "pushed without bump\n");
    repo.commit("push change");
    const base = verifyBaseLib().verifyBase(repo.root, { MAESTRO_VERIFY_PUSH_BEFORE: before });
    expect(checkLib(repo.root).check(repo.root, base)).toHaveLength(1);
  });
});

describe("plugin version check (real process)", () => {
  const run = (repo: Repo, env: Record<string, string> = {}) =>
    runNode(VERSION_CHECK, [], repo.root, { ...repo.env, ...env });

  it("exits 1 with the bump line for a change without a bump", () => {
    const repo = pluginRepo();
    repo.git("checkout", "-q", "feature");
    repo.write("plugins/alpha/skills.txt", "two\n");
    repo.commit("change");
    const out = run(repo);
    expect(out.status).toBe(1);
    expect(out.stderr).toContain("bump the version in plugin.json");
  });

  it("exits 0 and says ok against the base when the bump is there", () => {
    const repo = pluginRepo();
    repo.git("checkout", "-q", "feature");
    setVersion(repo, "alpha", "1.0.1");
    repo.commit("bump");
    const out = run(repo);
    expect(out.status).toBe(0);
    expect(out.stdout).toContain("plugin version check: ok (against main)");
  });

  it("fails in CI when there is no base, with the reason", () => {
    const repo = makeRepo("trunk", newHome());
    repo.write("a.txt", "x\n");
    repo.commit("base");
    const out = run(repo, { CI: "true" });
    expect(out.status).toBe(1);
    expect(out.stderr).toContain(
      "no base to compare with: CI set neither GITHUB_BASE_REF nor MAESTRO_VERIFY_PUSH_BEFORE; failing in CI"
    );
  });

  it("skips with exit 0 outside CI when there is no base", () => {
    const repo = makeRepo("trunk", newHome());
    repo.write("a.txt", "x\n");
    repo.commit("base");
    const out = runNode(VERSION_CHECK, [], repo.root, { ...repo.env, CI: "" });
    expect(out.status).toBe(0);
    expect(out.stderr).toContain("no base to compare with: no default branch (main or master); skipped");
  });
});

describe("configuration that makes the cached test result change", () => {
  it("lists the scan's scripts as test inputs in turbo.json", () => {
    const turbo = JSON.parse(fs.readFileSync(path.join(ROOT, "turbo.json"), "utf8"));
    expect(turbo.tasks.test.inputs).toEqual(
      expect.arrayContaining([
        "$TURBO_DEFAULT$",
        "$TURBO_ROOT$/.githooks/**",
        "$TURBO_ROOT$/scripts/**",
        "$TURBO_ROOT$/plugins/maestro/scripts/**",
      ])
    );
  });

  it("lists the new files in the guarded files list", () => {
    const guarded = fs
      .readFileSync(path.join(ROOT, ".claude/skills/guard-design/guarded-files.txt"), "utf8")
      .split("\n");
    for (const file of [
      "plugins/maestro/scripts/maestro-secret-scan.mjs",
      "plugins/maestro/scripts/maestro-secret-scan-hook.cjs",
      "apps/maestro/src/core/secret-scan-hook.ts",
      ".githooks/secret-scan-allowlist.json",
      "scripts/default-branch.mjs",
      "scripts/verify-base.mjs",
      "scripts/plugin-version-check.mjs",
      "scripts/secret-scan-verify.mjs",
    ])
      expect(guarded).toContain(file);
  });
});
