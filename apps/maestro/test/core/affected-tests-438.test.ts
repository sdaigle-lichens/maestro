import { afterAll, describe, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

import { ROOT, cleanupHomes, gitEnv, makeRepo, newHome, type Repo } from "../helpers/git-repo-424";

// scripts/affected-tests.mjs (task 438): selects the tests a change affects from three sources (imports, changed or
// removed text, the fixed list) and exits non-zero when it cannot work part of the selection out. Real git in scratch
// repositories under the OS temp folder; the selection runs in process, the CLI as a real node process.

const SCRIPT = path.join(ROOT, "scripts", "affected-tests.mjs");
const CORE = "apps/maestro/test/core";

type Selection = {
  tests: Map<string, Set<string>>;
  incomplete: string[];
  notes: string[];
  byText: Map<string, string[]>;
};
type Api = {
  FIXED_TESTS: string[];
  TOO_COMMON: number;
  selectTests: (root: string, opts: { base?: string; range?: string; env?: Record<string, string> }) => Selection;
};
const api = (await import(SCRIPT)) as Api;

const home = newHome();
afterAll(() => cleanupHomes());

/** A repository with the fixed tests and the files given, committed as the base. */
function start(files: Record<string, string>): { repo: Repo; base: string } {
  const repo = makeRepo("main", home);
  const all: Record<string, string> = { ...files };
  for (const t of api.FIXED_TESTS) all[t] ??= "// fixed\n";
  for (const [rel, text] of Object.entries(all)) repo.write(rel, text);
  return { repo, base: repo.commit("base") };
}

/** Applies edits (null deletes) and commits them; returns the range base..head. */
function change(repo: Repo, base: string, edits: Record<string, string | null>): string {
  for (const [rel, text] of Object.entries(edits)) {
    if (text === null) fs.rmSync(path.join(repo.root, rel));
    else repo.write(rel, text);
  }
  return base + ".." + repo.commit("change");
}

function cli(cwd: string, args: string[]): { status: number | null; out: string } {
  const r = spawnSync(process.execPath, [SCRIPT, ...args], {
    cwd,
    env: gitEnv(home, { TMPDIR: home }),
    encoding: "utf8",
  });
  return { status: r.status, out: (r.stdout ?? "") + (r.stderr ?? "") };
}

const sources = (sel: Selection, rel: string): string[] => [...(sel.tests.get(rel) ?? [])].sort();
const testFile = (name: string) => CORE + "/" + name + ".test.ts";
const FIXED_ONLY = { [CORE + "/unrelated.test.ts"]: "it('x', () => {});\n" };

describe("affected-tests (438): imports source", () => {
  it("selects a test that imports a changed module directly, and not one that does not", () => {
    const { repo, base } = start({
      "apps/maestro/src/util.ts": "export const v = 1;\n",
      "apps/maestro/src/other.ts": "export const o = 1;\n",
      [testFile("uses-util")]: 'import { v } from "../../src/util";\n',
      [testFile("uses-other")]: 'import { o } from "../../src/other";\n',
    });
    const range = change(repo, base, { "apps/maestro/src/util.ts": "export const v = 2;\n" });
    const sel = api.selectTests(repo.root, { range });
    expect(sources(sel, testFile("uses-util"))).toEqual(["imports"]);
    expect(sel.tests.has(testFile("uses-other"))).toBe(false);
  });

  it("selects a test through re-export, extension, and directory index hops", () => {
    const { repo, base } = start({
      "apps/maestro/src/util.ts": "export const v = 1;\n",
      "apps/maestro/src/index.ts": 'export * from "./util";\n',
      "apps/maestro/src/lib/index.ts": 'export * from "../util.js";\n',
      [testFile("via-index")]: 'import "../../src/index";\n',
      [testFile("via-js-suffix")]: 'import "../../src/util.js";\n',
      [testFile("via-dir-index")]: 'import "../../src/lib";\n',
    });
    const range = change(repo, base, { "apps/maestro/src/util.ts": "export const v = 2;\n" });
    const sel = api.selectTests(repo.root, { range });
    for (const name of ["via-index", "via-js-suffix", "via-dir-index"]) {
      expect(sources(sel, testFile(name)), name).toEqual(["imports"]);
    }
  });

  it("counts vi.mock, require and dynamic import(), but not an import written inside a string", () => {
    const { repo, base } = start({
      "apps/maestro/src/util.ts": "export const v = 1;\n",
      [testFile("mocks")]: 'vi.mock("../../src/util", () => ({}));\n',
      [testFile("dynamic")]: 'const m = await import("../../src/util");\n',
      [testFile("cjs")]: 'const m = require("../../src/util");\n',
      [testFile("fixture-text")]: "const fixture = `import { v } from '../../src/util';`;\n",
    });
    const range = change(repo, base, { "apps/maestro/src/util.ts": "export const v = 2;\n" });
    const sel = api.selectTests(repo.root, { range });
    expect(sources(sel, testFile("mocks"))).toEqual(["imports"]);
    expect(sources(sel, testFile("dynamic"))).toEqual(["imports"]);
    expect(sources(sel, testFile("cjs"))).toEqual(["imports"]);
    expect(sel.tests.has(testFile("fixture-text"))).toBe(false);
  });

  it("selects a test that imports a deleted or renamed module", () => {
    const { repo, base } = start({
      "apps/maestro/src/gone.ts": "export const g = 1;\n",
      "apps/maestro/src/moved.ts": "export const m = 1;\n",
      [testFile("imports-gone")]: 'import { g } from "../../src/gone";\n',
      [testFile("imports-moved")]: 'import { m } from "../../src/moved";\n',
    });
    const range = change(repo, base, {
      "apps/maestro/src/gone.ts": null,
      "apps/maestro/src/moved.ts": null,
      "apps/maestro/src/renamed.ts": "export const m = 1;\n",
    });
    const sel = api.selectTests(repo.root, { range });
    expect(sel.tests.get(testFile("imports-gone"))?.has("imports")).toBe(true);
    expect(sel.tests.get(testFile("imports-moved"))?.has("imports")).toBe(true);
  });
});

describe("affected-tests (438): changed or removed text source", () => {
  it("selects a test containing a phrase the change adds, and not one without it", () => {
    const { repo, base } = start({
      "apps/maestro/src/note.ts": 'export const NOTE = "old";\n',
      [testFile("has-phrase")]: "// Run the affected tests before the landing\n",
      [testFile("no-phrase")]: "// unrelated words only here\n",
    });
    const range = change(repo, base, {
      "apps/maestro/src/note.ts": 'export const NOTE = "Run the affected tests before the landing";\n',
    });
    const sel = api.selectTests(repo.root, { range });
    expect(sources(sel, testFile("has-phrase"))).toEqual(["text"]);
    expect(sel.tests.has(testFile("no-phrase"))).toBe(false);
  });

  it("matches case-folded and ignores punctuation between the words", () => {
    const { repo, base } = start({
      "apps/maestro/src/p.ts": 'export const P = "x";\n',
      [testFile("punctuated")]: "// run the affected tests before the landing\n",
    });
    const range = change(repo, base, {
      "apps/maestro/src/p.ts": 'export const P = "Run the affected tests, before the landing!";\n',
    });
    const sel = api.selectTests(repo.root, { range });
    expect(sources(sel, testFile("punctuated"))).toEqual(["text"]);
  });

  it("selects a test that still holds a phrase the change removes", () => {
    const { repo, base } = start({
      "apps/maestro/src/msg.ts": 'export const MSG = "Keep the old handoff wording for every builder";\n',
      [testFile("holds-removed")]: "// Keep the old handoff wording for every builder\n",
    });
    const range = change(repo, base, { "apps/maestro/src/msg.ts": 'export const MSG = "new";\n' });
    const sel = api.selectTests(repo.root, { range });
    expect(sources(sel, testFile("holds-removed"))).toEqual(["text"]);
  });

  it("drops a phrase the change only moves inside one file", () => {
    const { repo, base } = start({
      "apps/maestro/src/mv.ts": "// head\nexport const A = 'Run the affected tests before the landing';\n// tail\n",
      [testFile("holds-moved")]: "// Run the affected tests before the landing\n",
    });
    const range = change(repo, base, {
      "apps/maestro/src/mv.ts": "export const A = 'Run the affected tests before the landing';\n// head\n// tail\n",
    });
    const sel = api.selectTests(repo.root, { range });
    expect(sel.tests.has(testFile("holds-moved"))).toBe(false);
  });

  it("drops a phrase found in more than TOO_COMMON test files, with a note", () => {
    const files: Record<string, string> = {};
    for (let i = 0; i < api.TOO_COMMON + 1; i++) {
      files[testFile("common-" + i)] = "// Run the affected tests before the landing\n";
    }
    const { repo, base } = start({ ...files, "apps/maestro/src/c.ts": 'export const C = "x";\n' });
    const range = change(repo, base, {
      "apps/maestro/src/c.ts": 'export const C = "Run the affected tests before the landing";\n',
    });
    const sel = api.selectTests(repo.root, { range });
    expect([...sel.tests.keys()].filter((t) => t.includes("/common-"))).toEqual([]);
    expect(sel.notes.join("\n")).toContain("too broad");
  });
});

describe("affected-tests (438): fixed source", () => {
  it("always selects the fixed tests, even when nothing related changed", () => {
    const { repo, base } = start({ "apps/maestro/src/unrelated.ts": "export const u = 1;\n" });
    const range = change(repo, base, { "apps/maestro/src/unrelated.ts": "export const u = 2;\n" });
    const sel = api.selectTests(repo.root, { range });
    for (const t of api.FIXED_TESTS) expect(sources(sel, t), t).toEqual(["fixed"]);
    expect(sel.incomplete).toEqual([]);
  });

  it("makes a working-tree selection incomplete when a fixed test does not exist", () => {
    const missing = api.FIXED_TESTS[0];
    const { repo, base } = start({ "apps/maestro/src/unrelated.ts": "export const u = 1;\n" });
    fs.rmSync(path.join(repo.root, missing));
    const sel = api.selectTests(repo.root, { base });
    expect(sel.incomplete).toContain("fixed test " + missing + " does not exist");
  });

  it("only notes a missing fixed test when replaying an older tree", () => {
    const missing = api.FIXED_TESTS[0];
    const { repo, base } = start({ "apps/maestro/src/unrelated.ts": "export const u = 1;\n" });
    fs.rmSync(path.join(repo.root, missing));
    const range = change(repo, base, { "apps/maestro/src/unrelated.ts": "export const u = 2;\n" });
    const sel = api.selectTests(repo.root, { range });
    expect(sel.incomplete).toEqual([]);
    expect(sel.notes.join("\n")).toContain("fixed test " + missing + " is not in");
  });
});

describe("affected-tests (438): selection it cannot work out exits non-zero", () => {
  it("names a test whose import chain leads to a path that resolves to no file, and exits 2", () => {
    const { repo, base } = start({
      "apps/maestro/src/mid.ts": 'import "./gone";\nexport const x = 1;\n',
      "apps/maestro/src/unrelated.ts": "export const u = 1;\n",
      [testFile("through-mid")]: 'import "../../src/mid";\n',
      ...FIXED_ONLY,
    });
    const range = change(repo, base, { "apps/maestro/src/unrelated.ts": "export const u = 2;\n" });
    const sel = api.selectTests(repo.root, { range });
    expect(sel.incomplete.join("\n")).toContain(
      testFile("through-mid") + ": apps/maestro/src/mid.ts imports ./gone, which resolves to no file"
    );
    const run = cli(repo.root, ["--range", range, "--list"]);
    expect(run.status).toBe(2);
    expect(run.out).toContain("INCOMPLETE: the selection could not be worked out for 1 case:");
  });

  it("exits 2 with the reason for each refused argument form", () => {
    const { repo } = start({});
    const cases: Array<[string[], string]> = [
      [["--bogus"], "INCOMPLETE: affected-tests cannot select: unknown argument --bogus"],
      [["--base"], "--base needs a revision"],
      [["--range"], "--range needs <a>..<b>"],
      [["--base", "HEAD", "--range", "HEAD^..HEAD"], "--base and --range exclude each other"],
      [["--range", "nosuchrev..alsomissing", "--list"], "INCOMPLETE: affected-tests cannot select: git diff"],
    ];
    for (const [args, text] of cases) {
      const run = cli(repo.root, args);
      expect(run.status, args.join(" ")).toBe(2);
      expect(run.out, args.join(" ")).toContain(text);
    }
  });

  it("exits 2 for a change range it cannot read, even when no test failed", () => {
    const { repo, base } = start({ ...FIXED_ONLY });
    const run = cli(repo.root, ["--range", base + "..nosuchrev", "--list"]);
    expect(run.status).toBe(2);
    expect(run.out).toMatch(/INCOMPLETE: affected-tests cannot select: git /);
  });
});

describe("affected-tests (438): CLI output", () => {
  it("lists the selection with its sources and exits 0 when complete", () => {
    const { repo, base } = start({
      "apps/maestro/src/util.ts": "export const v = 1;\n",
      [testFile("uses-util")]: 'import { v } from "../../src/util";\n',
    });
    const range = change(repo, base, { "apps/maestro/src/util.ts": "export const v = 2;\n" });
    const run = cli(repo.root, ["--range", range, "--list"]);
    expect(run.status).toBe(0);
    expect(run.out.split("\n")[0]).toMatch(
      /^affected tests: 7 files \(changed 0, imports 1, text \d+, fixed 6\) from 1 changed file/
    );
    expect(run.out).toContain(testFile("uses-util") + "\timports");
    expect(run.out).not.toContain("INCOMPLETE");
  });

  it("prints FAILED and exits 1 when vitest gives no result, with the log path", () => {
    const { repo, base } = start({ "apps/maestro/src/util.ts": "export const v = 1;\n" });
    const range = change(repo, base, { "apps/maestro/src/util.ts": "export const v = 2;\n" });
    const run = cli(repo.root, ["--range", range]);
    expect(run.status).toBe(1);
    expect(run.out).toContain("FAILED: vitest gave no result (exit ");
    expect(run.out).toMatch(/log: .*affected-tests\.log/);
  });
});

const replayCommit = spawnSync("git", ["cat-file", "-e", "99df23ac^{commit}"], { cwd: ROOT }).status === 0;

describe("affected-tests (438): replay of 426's change", () => {
  it.runIf(replayCommit)("selects both landing-guards-182 files that 426 missed", () => {
    const run = cli(ROOT, ["--range", "99df23ac^..99df23ac", "--list"]);
    expect(run.status).toBe(0);
    expect(run.out).toContain("apps/maestro/test/core/landing-guards-182.test.ts\timports");
    expect(run.out).toContain("apps/maestro/test/core/landing-guards-182-qa.test.ts\timports");
  });
});
