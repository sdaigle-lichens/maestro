// The secret scan (task 424): the rules and the allowlist in-process, then the three modes as real
// processes in scratch repositories. Values are assembled from pieces; the scan must never print them.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { cleanupHomes, loadScript, makeRepo, NEGATIVE, POSITIVE, runScan, SCAN } from "../helpers/git-repo-424.js";

const lib = loadScript(SCAN, { argv: ["node", "", "usage-probe"] }).exports;
const dot = ".";

afterAll(() => cleanupHomes());

describe("content rules (in-process)", () => {
  it.each(POSITIVE.map((p) => [p.rule, p.value] as const))("flags a %s shape on its line", (rule, value) => {
    expect(lib.scanText("ok\n" + value)).toEqual([{ line: 2, rule }]);
  });

  it.each(NEGATIVE.map((v) => [v] as const))("does not flag %j", (value) => {
    expect(lib.scanText(value)).toEqual([]);
  });

  it("reports one finding per rule and line", () => {
    const value = POSITIVE.find((p) => p.rule === "github-token")!.value;
    expect(lib.scanText(value + " " + value)).toEqual([{ line: 1, rule: "github-token" }]);
  });
});

describe("file-name rules (in-process)", () => {
  const rules = (name: string) =>
    lib.FILE_RULES.filter((r: { test: (n: string) => boolean }) => r.test(name)).map((r: { rule: string }) => r.rule);

  it.each([
    [dot + "env", "dotenv-file"],
    [dot + "env.local", "dotenv-file"],
    ["prod." + "env", "dotenv-file"],
    ["id_" + "rsa", "private-key-file"],
    ["id_ed25519_work", "private-key-file"],
    ["key." + "pem", "private-key-file"],
    ["credentials." + "json", "credentials-file"],
    [dot + "netrc", "credentials-file"],
  ])("names %s as %s", (name, rule) => {
    expect(rules(name)).toEqual([rule]);
  });

  it.each([
    [dot + "env" + ".example"],
    [dot + "env" + ".sample"],
    [dot + "env" + ".template"],
    [dot + "env" + ".dist"],
    ["readme.md"],
  ])("does not name %s", (name) => {
    expect(rules(name)).toEqual([]);
  });
});

describe("allowlist (in-process)", () => {
  const entry = (over: Record<string, unknown> = {}) =>
    JSON.stringify([{ file: "a.txt", rule: "github-token", reason: "fixture", ...over }]);

  it("accepts exact file and rule pairs with a reason", () => {
    expect(lib.parseAllowlist(entry()).has("a.txt\0github-token")).toBe(true);
    expect(lib.parseAllowlist(null).size).toBe(0);
  });

  it.each([
    ["not an array", JSON.stringify({ file: "a.txt" })],
    ["invalid JSON", "[{"],
    ["an extra key", entry({ note: "x" })],
    ["a missing reason", JSON.stringify([{ file: "a.txt", rule: "github-token" }])],
    ["an empty reason", entry({ reason: "  " })],
    ["a glob", entry({ file: "*.txt" })],
    ["a bracket glob", entry({ file: "a[1].txt" })],
    ["a dotdot path", entry({ file: "../a.txt" })],
    ["an absolute path", entry({ file: "/a.txt" })],
    ["an empty file", entry({ file: "" })],
    ["an unknown rule", entry({ rule: "all" })],
  ])("refuses %s", (_label, text) => {
    expect(() => lib.parseAllowlist(text)).toThrow();
  });
});

describe("staged mode (real process, index content)", () => {
  // One repository holds every positive and negative shape, so one run covers the whole matrix.
  let repo: ReturnType<typeof makeRepo>;
  let out: ReturnType<typeof runScan>;

  beforeAll(() => {
    repo = makeRepo("main");
    repo.write("samples.txt", POSITIVE.map((p) => p.value).join("\n") + "\n");
    repo.write("quiet.txt", NEGATIVE.join("\n") + "\n");
    repo.git("add", "-A");
    out = runScan(repo, ["staged"]);
  });

  it("exits 1 when a staged value matches", () => {
    expect(out.status).toBe(1);
  });

  it.each(POSITIVE.map((p, i) => [i, p.rule] as const))("names line %i as its rule %s", (i, rule) => {
    expect(out.stderr).toContain("secret scan: samples.txt:" + (i + 1) + ": " + rule + "\n");
  });

  it("never prints a matched value", () => {
    for (const p of POSITIVE) expect(out.stderr).not.toContain(p.value);
  });

  it("prints one fix line naming the allowlist, and no finding for negative shapes", () => {
    expect(out.stderr).toContain("the commit is refused");
    expect(out.stderr).toContain(".githooks/secret-scan-allowlist.json");
    expect(out.stderr).not.toContain("secret scan: quiet.txt");
  });
});

describe("staged mode, other inputs (real process)", () => {
  it("is silent with exit 0 for a clean staged file", () => {
    const repo = makeRepo("main");
    repo.write("a.txt", "clean\n");
    repo.git("add", "-A");
    const out = runScan(repo, ["staged"]);
    expect(out.status).toBe(0);
    expect(out.stderr).toBe("");
  });

  it("does not block on a secret that is only in the working copy", () => {
    const repo = makeRepo("main");
    repo.write("a.txt", "clean\n");
    repo.commit("base");
    repo.write("a.txt", POSITIVE[2].value + "\n");
    expect(runScan(repo, ["staged"]).status).toBe(0);
  });

  it("blocks a secret that is staged even when the working copy is clean again", () => {
    const repo = makeRepo("main");
    repo.write("a.txt", "clean\n");
    repo.commit("base");
    repo.write("a.txt", POSITIVE[2].value + "\n");
    repo.git("add", "a.txt");
    repo.write("a.txt", "clean again\n");
    const out = runScan(repo, ["staged"]);
    expect(out.status).toBe(1);
    expect(out.stderr).toContain("secret scan: a.txt:1: github-token");
  });

  it("works in a repository with no commit yet", () => {
    const repo = makeRepo("main");
    repo.write("a.txt", POSITIVE[2].value + "\n");
    repo.git("add", "-A");
    expect(runScan(repo, ["staged"]).status).toBe(1);
  });

  it("honours GIT_INDEX_FILE: the alternate index is what is scanned", () => {
    const repo = makeRepo("main");
    const alt = path.join(repo.home, "alt-index");
    repo.write("a.txt", POSITIVE[2].value + "\n");
    const added = spawnSync("git", ["add", "a.txt"], { cwd: repo.root, env: { ...repo.env, GIT_INDEX_FILE: alt } });
    expect(added.status).toBe(0);
    expect(runScan(repo, ["staged"], { GIT_INDEX_FILE: alt }).status).toBe(1);
    expect(runScan(repo, ["staged"]).status).toBe(0);
  });

  it("names a file whose name holds a newline", () => {
    const repo = makeRepo("main");
    repo.write("odd\nname.txt", POSITIVE[2].value + "\n");
    repo.git("add", "-A");
    const out = runScan(repo, ["staged"]);
    expect(out.status).toBe(1);
    expect(out.stderr).toContain("name.txt:1: github-token");
  });

  it("names forbidden file names, and not the example, sample, template or dist variants", () => {
    const repo = makeRepo("main");
    const names = [
      dot + "env",
      dot + "env.local",
      "prod." + "env",
      "id_" + "rsa",
      "key." + "pem",
      "credentials." + "json",
      dot + "netrc",
      dot + "env" + ".example",
    ];
    for (const name of names) repo.write(name, "plain\n");
    repo.git("add", "-A");
    const out = runScan(repo, ["staged"]);
    expect(out.status).toBe(1);
    for (const name of names.slice(0, -1))
      expect(out.stderr).toMatch(new RegExp("secret scan: " + name.replace(/[.]/g, "\\.") + ": \\S+\\n"));
    expect(out.stderr).not.toContain("secret scan: " + names[names.length - 1] + ":");
  });

  it("skips a binary blob's content but still names it", () => {
    const repo = makeRepo("main");
    repo.write("bin.dat", Buffer.concat([Buffer.from([0]), Buffer.from(POSITIVE[2].value)]));
    repo.git("add", "-A");
    expect(runScan(repo, ["staged"]).status).toBe(0);
    repo.write("key." + "pem", Buffer.from([0, 1, 2]));
    repo.git("add", "-A");
    expect(runScan(repo, ["staged"]).stderr).toContain("secret scan: key." + "pem: private-key-file");
  });

  it("does not read a symbolic link's target, but names a forbidden link name", () => {
    const repo = makeRepo("main");
    fs.symlinkSync(POSITIVE[2].value, path.join(repo.root, "link.txt"));
    repo.git("add", "-A");
    expect(runScan(repo, ["staged"]).status).toBe(0);
    fs.symlinkSync("target.txt", path.join(repo.root, dot + "env"));
    repo.git("add", "-A");
    expect(runScan(repo, ["staged"]).stderr).toContain("secret scan: " + dot + "env: dotenv-file");
  });

  it("does not read a submodule entry (a commit, not content)", () => {
    const repo = makeRepo("main");
    repo.git("update-index", "--add", "--cacheinfo", "160000," + "a".repeat(40) + ",sub");
    expect(runScan(repo, ["staged"]).status).toBe(0);
  });

  it("allows exact file and rule pairs from the index allowlist, and nothing else", () => {
    const repo = makeRepo("main");
    repo.write(
      ".githooks/secret-scan-allowlist.json",
      JSON.stringify([{ file: "fixture.txt", rule: "github-token", reason: "test fixture" }])
    );
    repo.write("fixture.txt", POSITIVE[2].value + "\n");
    repo.write("other.txt", POSITIVE[2].value + "\n");
    repo.git("add", "-A");
    const out = runScan(repo, ["staged"]);
    expect(out.status).toBe(1);
    expect(out.stderr).toContain("secret scan: other.txt:1: github-token");
    expect(out.stderr).not.toContain("secret scan: fixture.txt");
  });

  it("exits 2 when the staged allowlist is malformed", () => {
    const repo = makeRepo("main");
    repo.write(
      ".githooks/secret-scan-allowlist.json",
      JSON.stringify([{ file: "*.txt", rule: "github-token", reason: "x" }])
    );
    repo.git("add", "-A");
    const out = runScan(repo, ["staged"]);
    expect(out.status).toBe(2);
    expect(out.stderr).toContain("secret scan: could not run:");
  });
});

describe("tree mode (real process, HEAD content)", () => {
  it("names a committed value, and clears it only from the committed allowlist", () => {
    const repo = makeRepo("main");
    repo.write("keep.txt", POSITIVE[2].value + "\n");
    repo.commit("add");
    const first = runScan(repo, ["tree"]);
    expect(first.status).toBe(1);
    expect(first.stderr).toContain("secret scan: keep.txt:1: github-token");
    expect(first.stderr).toContain("a committed file holds what looks like a secret");
    expect(first.stderr).not.toContain(POSITIVE[2].value);

    repo.write(
      ".githooks/secret-scan-allowlist.json",
      JSON.stringify([{ file: "keep.txt", rule: "github-token", reason: "fixture" }])
    );
    repo.write("unrelated.txt", "x\n");
    repo.commit("allow");
    expect(runScan(repo, ["tree"]).status).toBe(0);
  });

  it("does not see an allowlist entry that is only in the working copy", () => {
    const repo = makeRepo("main");
    repo.write("keep.txt", POSITIVE[2].value + "\n");
    repo.commit("add");
    repo.write(
      ".githooks/secret-scan-allowlist.json",
      JSON.stringify([{ file: "keep.txt", rule: "github-token", reason: "fixture" }])
    );
    expect(runScan(repo, ["tree"]).status).toBe(1);
  });

  it("checks a committed symbolic link's name but not its target", () => {
    const repo = makeRepo("main");
    fs.symlinkSync(POSITIVE[2].value, path.join(repo.root, "link.txt"));
    repo.commit("link");
    expect(runScan(repo, ["tree"]).status).toBe(0);
    fs.symlinkSync("x", path.join(repo.root, "key." + "pem"));
    repo.commit("named link");
    expect(runScan(repo, ["tree"]).stderr).toContain("secret scan: key." + "pem: private-key-file");
  });

  it("skips a committed binary file's content", () => {
    const repo = makeRepo("main");
    repo.write("bin.dat", Buffer.concat([Buffer.from([0]), Buffer.from(POSITIVE[2].value)]));
    repo.commit("bin");
    expect(runScan(repo, ["tree"]).status).toBe(0);
  });
});

describe("range mode (real process, lines each commit adds)", () => {
  const short = (repo: ReturnType<typeof makeRepo>, sha: string) => repo.git("log", "-1", "--format=%h", sha);

  it("finds a secret added in one commit and deleted in a later one, then accepts it once a later commit allowlists it", () => {
    const repo = makeRepo("main");
    const base = repo.commit("base");
    repo.write("leak.txt", POSITIVE[2].value + "\n");
    const added = repo.commit("add fixture");
    repo.write("leak.txt", "clean\n");
    repo.commit("remove it");
    const out = runScan(repo, ["range", base]);
    expect(out.status).toBe(1);
    expect(out.stderr).toContain("secret scan: commit " + short(repo, added) + ": leak.txt:1: github-token");
    expect(out.stderr).toContain("deleting it in a new commit is not enough");
    expect(out.stderr).not.toContain(POSITIVE[2].value);

    repo.write(
      ".githooks/secret-scan-allowlist.json",
      JSON.stringify([{ file: "leak.txt", rule: "github-token", reason: "fixture" }])
    );
    repo.commit("allowlist");
    expect(runScan(repo, ["range", base]).status).toBe(0);
  });

  it("names a forbidden file name added and later removed", () => {
    const repo = makeRepo("main");
    const base = repo.commit("base");
    repo.write(dot + "env", "plain\n");
    const added = repo.commit("add env");
    repo.git("rm", "-q", dot + "env");
    repo.commit("remove env");
    expect(runScan(repo, ["range", base]).stderr).toContain(
      "secret scan: commit " + short(repo, added) + ": ." + "env: dotenv-file"
    );
  });

  it("checks a merge's lines against every parent, so a value resolved in by hand is found", () => {
    const repo = makeRepo("main");
    repo.write("f.txt", "x\n");
    const base = repo.commit("base");
    repo.git("checkout", "-q", "-b", "feat");
    repo.write("f.txt", "feat\n");
    repo.commit("feat");
    repo.git("checkout", "-q", "main");
    repo.write("f.txt", "main\n");
    repo.commit("main");
    repo.raw("merge", "--no-edit", "feat");
    repo.write("f.txt", POSITIVE[2].value + "\n");
    const merge = repo.commit("merge");
    const out = runScan(repo, ["range", base]);
    expect(out.status).toBe(1);
    expect(out.stderr).toContain("secret scan: commit " + short(repo, merge) + ": f.txt:1: github-token");
  });

  it("exits 2 for a base that is not a commit, and for no base", () => {
    const repo = makeRepo("main");
    repo.commit("base");
    expect(runScan(repo, ["range", "no-such-ref"]).status).toBe(2);
    expect(runScan(repo, ["range"]).status).toBe(2);
  });
});

describe("the scan source", () => {
  it("holds no path, name or fixture of this repository", () => {
    const text = fs.readFileSync(SCAN, "utf8");
    for (const word of ["apps/", "plugins/", ".claude/", "approval-guard", "justfile", "pnpm"])
      expect(text).not.toContain(word);
  });
});
