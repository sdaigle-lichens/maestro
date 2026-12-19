// `358`: a confined agent's injected skills as SKILL.md paths it can Read where it runs. Real temp
// projects and the real guard; nothing mocked. Tools.Skill stays refused (223), only its refusal text grows.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { checkChannelWrite } from "../../src/core/channel-write-guard.js";
import { confinedReplRefusal, isSkillToolRefusal } from "../../src/core/repl-code.js";
import { skillReadPaths, skillReadLines } from "../../src/core/skill-resolve.js";

let root: string;
let worktree: string;

const writeSkill = (base: string, dir: string, id: string) => {
  const folder = path.join(base, dir);
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(path.join(folder, "SKILL.md"), `---\nname: ${id}\ndescription: test skill\n---\n# ${id}\n`);
  return path.join(folder, "SKILL.md");
};

beforeEach(() => {
  root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-skill-358-")));
  worktree = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-skill-358-wt-")));
  fs.mkdirSync(path.join(root, ".claude", "channels", "task-045"), { recursive: true });
});
afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
  fs.rmSync(worktree, { recursive: true, force: true });
});

describe("skillReadPaths", () => {
  it("gives a project skill its absolute SKILL.md path", () => {
    const file = writeSkill(root, ".claude/skills/guard-design", "guard-design");
    const [entry] = skillReadPaths([root], ["guard-design"]);
    expect(entry).toEqual({ id: "guard-design", path: file });
    expect(path.isAbsolute(entry.path as string)).toBe(true);
  });

  it("resolves a nested skill id to its nested folder", () => {
    const file = writeSkill(root, "apps/tool/.claude/skills/nested-skill", "nested-skill");
    const [entry] = skillReadPaths([root], ["nested-skill"]);
    expect(entry.path).toBe(file);
    expect(entry.path).toContain(path.join("apps", "tool", ".claude", "skills", "nested-skill"));
  });

  it("names a plugin id and an absent id as not readable, with no path", () => {
    writeSkill(root, ".claude/skills/guard-design", "guard-design");
    const out = skillReadPaths([root], ["code-graph:scribe", "no-such-skill"]);
    expect(out).toEqual([
      { id: "code-graph:scribe", path: null },
      { id: "no-such-skill", path: null },
    ]);
    const lines = skillReadLines(out);
    expect(lines).toContain("- `code-graph:scribe`: not readable where you run");
    expect(lines).toContain("no path");
    expect(lines).not.toContain("Read `");
  });

  it("prefers the worktree's copy over the project folder's, and falls back to the project folder", () => {
    const inProject = writeSkill(root, ".claude/skills/guard-design", "guard-design");
    expect(skillReadPaths([worktree, root], ["guard-design"])[0].path).toBe(inProject);
    const inWorktree = writeSkill(worktree, ".claude/skills/guard-design", "guard-design");
    expect(skillReadPaths([worktree, root], ["guard-design"])[0].path).toBe(inWorktree);
  });

  it("skips a root that does not hold the id, and null or empty roots", () => {
    const file = writeSkill(root, ".claude/skills/guard-design", "guard-design");
    expect(skillReadPaths([null, "", worktree, root], ["guard-design"])[0].path).toBe(file);
  });
});

describe("confined REPL refusal of tools.Skill", () => {
  const skillSnippet = "const s = await tools.Skill({ skill: 'guard-design' });";
  const skillBare = "await Skill({ skill: 'guard-design' });";

  it("stays refused for a reviewer, with the SKILL.md path of each injected skill named", () => {
    const file = writeSkill(root, ".claude/skills/guard-design", "guard-design");
    const verdict = checkChannelWrite({
      cwd: root,
      agentType: "reviewer",
      toolName: "REPL",
      toolInput: { code: skillSnippet },
      channelScope: "task-045",
      injectedSkills: () => skillReadPaths([root], ["guard-design", "code-graph:scribe"]),
    });
    expect(verdict.allow).toBe(false);
    if (verdict.allow) return;
    expect(verdict.reason).toContain("The Skill tool stays refused");
    expect(verdict.reason).toContain(`\`guard-design\`: Read \`${file}\``);
    expect(verdict.reason).toContain("`code-graph:scribe`: not readable where you run");
  });

  it("gives the generic sentence and still denies when the list throws or is empty", () => {
    for (const injectedSkills of [
      () => {
        throw new Error("walk failed");
      },
      () => [],
      null,
    ]) {
      const verdict = checkChannelWrite({
        cwd: root,
        agentType: "reviewer",
        toolName: "REPL",
        toolInput: { code: skillBare },
        channelScope: "task-045",
        injectedSkills,
      });
      expect(verdict.allow).toBe(false);
      if (!verdict.allow) {
        expect(verdict.reason).toContain("The Skill tool stays refused");
        expect(verdict.reason).toContain("SKILL.md path your injected skill list names");
      }
    }
  });

  it("leaves every other 223 refusal without the Skill note", () => {
    const write = "await tools.Bash({ command: 'rm -rf src' });";
    const why = confinedReplRefusal(write);
    expect(why).not.toBeNull();
    expect(isSkillToolRefusal(why)).toBe(false);
    const verdict = checkChannelWrite({
      cwd: root,
      agentType: "reviewer",
      toolName: "REPL",
      toolInput: { code: write },
      channelScope: "task-045",
      injectedSkills: () => skillReadPaths([root], ["guard-design"]),
    });
    expect(verdict.allow).toBe(false);
    if (!verdict.allow) {
      expect(verdict.reason).not.toContain("Skill tool");
      expect(verdict.reason.startsWith("Blocked: this agent's file writes are confined")).toBe(true);
    }
  });

  it("is still a non-null 223 refusal in the pure check", () => {
    expect(confinedReplRefusal(skillSnippet)).not.toBeNull();
    expect(isSkillToolRefusal(confinedReplRefusal(skillSnippet))).toBe(true);
    expect(isSkillToolRefusal(confinedReplRefusal(skillBare))).toBe(true);
  });
});

describe("Read of an injected SKILL.md path for a confined agent", () => {
  it("admits a Read of the project skill path", () => {
    const file = writeSkill(root, ".claude/skills/guard-design", "guard-design");
    const [entry] = skillReadPaths([root], ["guard-design"]);
    const verdict = checkChannelWrite({
      cwd: root,
      agentType: "reviewer",
      toolName: "Read",
      toolInput: { file_path: entry.path },
      channelScope: "task-045",
    });
    expect(verdict.allow).toBe(true);
    expect(entry.path).toBe(file);
  });

  it("admits a REPL tools.Read of the same path", () => {
    const file = writeSkill(root, ".claude/skills/guard-design", "guard-design");
    expect(confinedReplRefusal(`await tools.Read({ file_path: '${file}' });`)).toBeNull();
  });
});
