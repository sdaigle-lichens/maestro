// `422`: the descriptions of the plugin's skills sit in every Claude session's context, so they have a size budget:
// at most 2,400 characters for every skill the model can start, none over 300. Who can start each skill (the
// names, disable-model-invocation and user-invocable) is pinned too: shortening a description must not change it.
// The channel server's instructions have their own limit, in epic-doorbell-337.test.ts.
// A changed description also needs the user's run of `node scripts/skill-choice-check.mjs --old <base>` before the merge.

import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const SKILLS = path.resolve(here, "../../../../plugins/maestro/skills");
const TOTAL_MAX = 2400;
const EACH_MAX = 300;

type Skill = { folder: string; name: string; description: string; frontmatter: string };

/** Every plugin skill's frontmatter, name and description (a double-quoted YAML string). Throws on any other shape. */
function readSkills(dir: string): Skill[] {
  return fs
    .readdirSync(dir)
    .filter((folder) => fs.existsSync(path.join(dir, folder, "SKILL.md")))
    .sort()
    .map((folder) => {
      const text = fs.readFileSync(path.join(dir, folder, "SKILL.md"), "utf8");
      const frontmatter = /^---\n([\s\S]*?)\n---\n/.exec(text)?.[1];
      if (frontmatter === undefined) throw new Error(`${folder}: no frontmatter`);
      const name = /^name: (.+)$/m.exec(frontmatter)?.[1]?.trim();
      const quoted = /^description: ("(?:[^"\\]|\\.)*")\s*$/m.exec(frontmatter)?.[1];
      if (!name || !quoted) throw new Error(`${folder}: no name or no double-quoted description`);
      return { folder, name, description: JSON.parse(quoted) as string, frontmatter };
    });
}

const flag = (s: Skill, key: string) => new RegExp(`^${key}:\\s*(\\S+)\\s*$`, "m").exec(s.frontmatter)?.[1];
/** The skills whose description the model sees: every one without disable-model-invocation: true. */
const modelVisible = (skills: Skill[]) => skills.filter((s) => flag(s, "disable-model-invocation") !== "true");

/** Each limit a list of descriptions breaks, as one line per problem; [] when within budget. */
function budgetProblems(skills: Pick<Skill, "name" | "description">[]): string[] {
  const problems = skills
    .filter((s) => s.description.length > EACH_MAX)
    .map((s) => `${s.name}: ${s.description.length} characters, over ${EACH_MAX}`);
  const total = skills.reduce((sum, s) => sum + s.description.length, 0);
  if (total > TOTAL_MAX) problems.push(`total: ${total} characters, over ${TOTAL_MAX}`);
  return problems;
}

const skills = readSkills(SKILLS);
const visible = modelVisible(skills);

describe("the plugin's skill descriptions fit their budget (422)", () => {
  it(`the model-visible descriptions total at most ${TOTAL_MAX} characters and none is over ${EACH_MAX}`, () => {
    expect(visible.length).toBeGreaterThan(0);
    expect(budgetProblems(visible)).toEqual([]);
  });

  it("the budget check fails on a deliberately longer description, and on a longer total", () => {
    const [first, ...rest] = visible;
    const oneLong = [{ ...first, description: first.description + "x".repeat(EACH_MAX) }, ...rest];
    expect(budgetProblems(oneLong)).toContain(
      `${first.name}: ${first.description.length + EACH_MAX} characters, over ${EACH_MAX}`
    );

    const room = TOTAL_MAX - visible.reduce((sum, s) => sum + s.description.length, 0);
    const longer = visible.map((s, i) => (i === 0 ? { ...s, description: s.description + "x".repeat(room + 1) } : s));
    expect(budgetProblems(longer).some((p) => p.startsWith("total: "))).toBe(true);
  });
});

describe("who can start each skill is unchanged (422)", () => {
  it("every skill's name is its folder's", () => {
    for (const s of skills) expect(s.name, s.folder).toBe(s.folder);
  });

  it("the model can start the same fifteen skills", () => {
    expect(visible.map((s) => s.name)).toEqual([
      "confidence-check",
      "create-marketplace",
      "create-plugin",
      "create-skill",
      "create-subagent",
      "create-workflow",
      "land-the-task",
      "land-the-task-with-pr",
      "maestro-help",
      "maestro-manager",
      "maestro-post-mortem",
      "maestro-team-meeting",
      "maestro-update",
      "to-maestro-tasks",
      "update-workflow",
    ]);
  });

  it("the same skills are hidden from the model, and only confidence-check is hidden from the user", () => {
    expect(skills.filter((s) => flag(s, "disable-model-invocation") === "true").map((s) => s.name)).toEqual([
      "maestro-install",
      "maestro-uninstall",
      "manage-marketplace",
      "update-skill-tags",
    ]);
    expect(
      skills.filter((s) => flag(s, "user-invocable") !== undefined).map((s) => [s.name, flag(s, "user-invocable")])
    ).toEqual([["confidence-check", "false"]]);
  });
});

describe("the request words that start a changed skill stay in its description (422)", () => {
  it("to-maestro-tasks keeps 'show' and 'visualize' among its request words", () => {
    const toTasks = skills.find((s) => s.name === "to-maestro-tasks");
    expect(toTasks).toBeDefined();
    expect(toTasks!.description).toMatch(/\bshow\b/);
    expect(toTasks!.description).toMatch(/\bvisualize\b/);
  });
});
