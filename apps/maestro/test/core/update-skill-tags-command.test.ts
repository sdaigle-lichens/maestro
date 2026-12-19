// `377: "Update skill tags" sends its context as the arguments of `/maestro:update-skill-tags`, because the
// skill is `disable-model-invocation: true` and only a slash command loads it. Pure: the turn's text, the
// seed's wording, the plugin's own frontmatter. Real plugin files are read, nothing is stubbed.

import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { handoffSeed, handoffTurn, UPDATE_SKILL_TAGS_COMMAND } from "../../src/core/session-handoff.js";
import * as core from "../../src/core/index.js";
import type { HandoffContext } from "../../src/core/contracts.js";

const PLUGIN = path.resolve(__dirname, "../../../../plugins/maestro");
const read = (rel: string) => fs.readFileSync(path.join(PLUGIN, rel), "utf8");

const base = {
  name: "x",
  artifact: "/home/dev/project/.claude/skills/x/SKILL.md",
  writeScope: "/home/dev/project/.claude/skills/x",
  scope: "directory" as const,
  state: "---\nname: x\n---",
  repo: "already inside the git repository at /home/dev/project.",
};
const tags: HandoffContext = {
  ...base,
  kind: "update-skill-tags",
  name: "project skill tags",
  artifact: "/home/dev/project/.claude/skills",
  writeScope: "/home/dev/project/.claude/skills",
  state: "| id | description | tags |\n| x | d | - |",
};
const CREATE_KINDS = ["create-skill", "create-subagent", "create-plugin", "create-marketplace"] as const;
const prompt = "Update the tags.\nTable: see above.";
const CMD = "/maestro:update-skill-tags";
const FENCE = "```update-skill-tags```";

describe("the slash command the Update skill tags button sends (377)", () => {
  it("is the plugin skill's own command: plugin name, then skill name", () => {
    const pluginName = JSON.parse(read(".claude-plugin/plugin.json")).name;
    const skillName = /^name: (.+)$/m.exec(read("skills/update-skill-tags/SKILL.md"))?.[1]?.trim();
    expect(UPDATE_SKILL_TAGS_COMMAND).toBe("/" + pluginName + ":" + skillName);
    expect(UPDATE_SKILL_TAGS_COMMAND).toBe(CMD);
  });

  it("is exported from the core index the app imports", () => {
    expect(core.UPDATE_SKILL_TAGS_COMMAND).toBe(UPDATE_SKILL_TAGS_COMMAND);
    expect(core.handoffTurn).toBe(handoffTurn);
  });
});

describe("handoffTurn", () => {
  it("returns the command, a blank line, then the seed whole, for update-skill-tags", () => {
    const seed = handoffSeed(tags, prompt);
    expect(handoffTurn(tags, seed)).toBe(CMD + "\n\n" + seed);
  });

  it("carries a seed of any content after the command without truncating or reordering it", () => {
    const seed = "line one\n\n" + FENCE + "\n  indented end";
    const turn = handoffTurn(tags, seed) as string;
    expect(turn.startsWith(CMD + "\n\n")).toBe(true);
    expect(turn.slice((CMD + "\n\n").length)).toBe(seed);
  });

  it.each(CREATE_KINDS)("returns null for %s, which keeps its shouldQuery:false seed", (kind) => {
    const h: HandoffContext = { ...base, kind };
    expect(handoffTurn(h, handoffSeed(h, prompt))).toBeNull();
  });

  it("never sends a slash command for a create-* kind, whatever the seed says", () => {
    for (const kind of CREATE_KINDS) {
      const h: HandoffContext = { ...base, kind };
      expect(handoffTurn(h, CMD)).toBeNull();
    }
  });
});

describe("the update-skill-tags seed after the change", () => {
  it("no longer says no reply is needed or that it starts no turn", () => {
    const seed = handoffSeed(tags, prompt);
    expect(seed).not.toContain("No reply is needed");
    expect(seed).not.toContain("without starting a turn");
  });

  it("says it is sent with the command, and keeps the table, write scope and fenced-block instructions", () => {
    const seed = handoffSeed(tags, prompt);
    expect(seed).toContain(CMD);
    expect(seed).toContain("The project's skills, as discovered (id — description — tags):");
    expect(seed).toContain(
      "Writable without interrupting the user: " + tags.writeScope + " (this directory and everything under it)."
    );
    expect(seed).toContain("```update-skill-tags```");
    expect(seed).toContain("Only after the user confirms in chat");
  });

  it("keeps the create-* seed unchanged: still no reply needed, no command named", () => {
    for (const kind of CREATE_KINDS) {
      const h: HandoffContext = { ...base, kind };
      const seed = handoffSeed(h, prompt);
      expect(seed).toContain("No reply is needed");
      expect(seed).toContain("appended without starting a turn");
      expect(seed).not.toContain("/maestro:");
    }
  });
});

describe("the skill frontmatter that hides the two skills from the model (377)", () => {
  const frontmatter = (rel: string) => {
    const m = /^---\n([\s\S]*?)\n---/.exec(read(rel));
    if (!m) throw new Error("no frontmatter in " + rel);
    return m[1];
  };

  it.each(["skills/update-skill-tags/SKILL.md", "skills/manage-marketplace/SKILL.md"])(
    "%s carries disable-model-invocation: true",
    (rel) => {
      expect(frontmatter(rel)).toMatch(/^disable-model-invocation: true$/m);
    }
  );

  it.each(["skills/create-plugin/SKILL.md", "skills/create-marketplace/SKILL.md"])(
    "%s does not hide itself from the model",
    (rel) => {
      expect(frontmatter(rel)).not.toMatch(/disable-model-invocation/);
    }
  );

  it("the hidden update-skill-tags body is started by the command, not by a table it never receives", () => {
    expect(read("skills/update-skill-tags/SKILL.md")).toMatch(/Started only by `\/maestro:update-skill-tags`/);
  });
});
