// `270`: the manager reply box's completion lists come from the MANAGER's project root, not the open project's.
// Two temporary projects, each with its own skill, command, agent and git-tracked files (staged with `git add`,
// no commit): each root answers its own and never the other's. One real `git` per root, built once.

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  COMPLETION_FILES_MAX,
  loadManagerCompletions,
  readCommandsFromDir,
  readCompletions,
} from "../../src/core/manager-completions.js";
import { managerKey } from "../../src/core/managers.js";

let tmp: string;
let alpha: string;
let beta: string;
let plain: string;

function put(root: string, rel: string, text: string): void {
  const file = path.join(root, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
}

function project(name: string, git: boolean): string {
  const root = path.join(tmp, name);
  put(
    root,
    `.claude/skills/${name}-skill/SKILL.md`,
    `---\nname: ${name}-skill\ndescription: ${name} skill\n---\nbody\n`
  );
  put(root, `.claude/commands/${name}-cmd.md`, `---\ndescription: ${name} command\n---\nbody\n`);
  put(root, `.claude/commands/grp/${name}-sub.md`, "no frontmatter\n");
  put(root, `.claude/agents/${name}-agent.md`, `---\nname: ${name}-agent\ndescription: ${name} agent\n---\nbody\n`);
  put(root, `.claude/epics/${name}-epic/state.json`, "{}\n");
  put(root, `src/${name}.ts`, "export {};\n");
  put(root, "my notes.md", "x\n");
  put(root, "untracked.txt", "x\n");
  if (git) {
    execFileSync("git", ["init", "-q"], { cwd: root });
    execFileSync("git", ["add", "src", "my notes.md"], { cwd: root });
  }
  return root;
}

beforeAll(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-completions-")));
  alpha = project("alpha", true);
  beta = project("beta", true);
  plain = project("plain", false);
});

afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

const opts = () => ({ bundledAgentsDir: null, homeDir: path.join(tmp, "home") });

describe("readCompletions", () => {
  it("answers each root's own skills, commands, agents and tracked files, never the other root's", async () => {
    const [a, b] = await Promise.all([readCompletions(alpha, opts()), readCompletions(beta, opts())]);
    const names = (c: typeof a) => ({
      slash: c.slash.filter((e) => e.source === "project").map((e) => `${e.kind}:${e.name}`),
      agents: c.agents.filter((e) => e.source === "project").map((e) => e.name),
      files: c.files,
    });
    expect(names(a)).toEqual({
      slash: ["skill:alpha-skill", "command:alpha-cmd", "command:grp:alpha-sub"],
      agents: ["alpha-agent"],
      files: ["my notes.md", "src/alpha.ts"],
    });
    expect(names(b)).toEqual({
      slash: ["skill:beta-skill", "command:beta-cmd", "command:grp:beta-sub"],
      agents: ["beta-agent"],
      files: ["my notes.md", "src/beta.ts"],
    });
    expect(a.filesTruncated).toBe(false);
    expect(a.slash.find((e) => e.name === "alpha-skill")?.description).toBe("alpha skill");
    expect(a.agents.find((e) => e.name === "alpha-agent")?.description).toBe("alpha agent");
  });

  it("answers no files, without throwing, for a folder git does not track", async () => {
    const c = await readCompletions(plain, opts());
    expect(c.files).toEqual([]);
    expect(c.slash.map((e) => e.name)).toContain("plain-skill");
  });

  it("lists the user's commands after the project's and drops a name already listed", async () => {
    const home = path.join(tmp, "home-cmds");
    put(home, ".claude/commands/alpha-cmd.md", "---\ndescription: user copy\n---\n");
    put(home, ".claude/commands/mine.md", "---\ndescription: mine\n---\n");
    const c = await readCompletions(alpha, { bundledAgentsDir: null, homeDir: home });
    expect(c.slash.filter((e) => e.name === "alpha-cmd")).toEqual([
      { name: "alpha-cmd", description: "alpha command", source: "project", kind: "command" },
    ]);
    expect(c.slash.find((e) => e.name === "mine")).toMatchObject({ source: "user", kind: "command" });
  });
});

describe("readCompletions files", () => {
  it("answers paths relative to a project folder nested inside a repository", async () => {
    const repo = path.join(tmp, "monorepo");
    put(repo, "apps/web/src/index.ts", "export {};\n");
    put(repo, "root.txt", "x\n");
    execFileSync("git", ["init", "-q"], { cwd: repo });
    execFileSync("git", ["add", "."], { cwd: repo });
    const c = await readCompletions(path.join(repo, "apps", "web"), opts());
    expect(c.files).toEqual(["src/index.ts"]);
  });

  it("cuts the tracked list at COMPLETION_FILES_MAX and says so", async () => {
    // Index entries only (no files written): one blob, registered under many paths in one git call.
    const big = path.join(tmp, "big");
    fs.mkdirSync(big);
    execFileSync("git", ["init", "-q"], { cwd: big });
    const blob = execFileSync("git", ["hash-object", "-w", "--stdin"], { cwd: big, input: "" }).toString().trim();
    const index =
      Array.from(
        { length: COMPLETION_FILES_MAX + 1 },
        (_, i) => `100644 ${blob} 0\tf${String(i).padStart(6, "0")}.txt`
      ).join("\n") + "\n";
    execFileSync("git", ["update-index", "--add", "--index-info"], { cwd: big, input: index });
    const c = await readCompletions(big, opts());
    expect(c.files.length).toBe(COMPLETION_FILES_MAX);
    expect(c.filesTruncated).toBe(true);
    expect(c.files[0]).toBe("f000000.txt");
  });
});

describe("readCommandsFromDir", () => {
  it("joins subfolders with ':' and reads an empty description when there is no frontmatter", () => {
    expect(readCommandsFromDir(path.join(alpha, ".claude", "commands"))).toEqual([
      { name: "alpha-cmd", description: "alpha command" },
      { name: "grp:alpha-sub", description: "" },
    ]);
  });

  it("answers [] for a missing folder", () => {
    expect(readCommandsFromDir(path.join(tmp, "nope"))).toEqual([]);
  });
});

describe("loadManagerCompletions", () => {
  it("resolves the root from the manager key and reads that project only", async () => {
    const r = await loadManagerCompletions(managerKey(beta, "beta-epic"), opts());
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.projectRoot).toBe(beta);
    expect(r.completions.agents.map((a) => a.name)).toContain("beta-agent");
    expect(r.completions.agents.map((a) => a.name)).not.toContain("alpha-agent");
  });

  it("refuses a key naming no epic, a relative root or a non-string, reading nothing", async () => {
    for (const key of [managerKey(alpha, "beta-epic"), "rel/path#alpha-epic", 42, alpha]) {
      const r = await loadManagerCompletions(key, opts());
      expect(r).toMatchObject({ ok: false, reason: "unknown" });
    }
  });
});
