// `193`: the `pr_skill` setting in the config reader and the config writer, and the landing-skill
// rules it sits beside (`PR_LANDING_SKILL` may be the landing skill; the Maestro end list never
// runs it). Pure functions over real config objects, no mocks.

import { describe, it, expect } from "vitest";
import { resolveSkillLists, DEFAULT_PR_SKILL, PR_LANDING_SKILL } from "../../src/core/skill-lists.js";
import { mergeSlice } from "../../src/core/config.js";
import { defaultish } from "./fixtures/configs.js";
import type { MaestroConfigV3 } from "../../src/core/types.js";

const v3 = (extra: Record<string, unknown>) => ({ version: 3, ...extra });

describe("pr_skill: the reader", () => {
  it("defaults to git:create-pr when absent", () => {
    expect(DEFAULT_PR_SKILL).toBe("git:create-pr");
    expect(resolveSkillLists(v3({})).prSkill).toBe("git:create-pr");
  });

  it("reads a custom id as written", () => {
    expect(resolveSkillLists(v3({ pr_skill: "my-team:open-pr" })).prSkill).toBe("my-team:open-pr");
  });

  it("trims surrounding whitespace from a custom id", () => {
    expect(resolveSkillLists(v3({ pr_skill: "  create-pr  " })).prSkill).toBe("create-pr");
  });

  it("resolves a blank, whitespace-only, non-string or null value to the default", () => {
    for (const value of ["", "   ", 42, null, { id: "x" }, ["a"]]) {
      expect(resolveSkillLists(v3({ pr_skill: value })).prSkill, JSON.stringify(value)).toBe("git:create-pr");
    }
  });

  it("never throws on a degenerate config", () => {
    expect(resolveSkillLists(null).prSkill).toBe("git:create-pr");
    expect(resolveSkillLists("not a config").prSkill).toBe("git:create-pr");
  });
});

describe("landing skill: the PR landing skill is selectable and never in the end list", () => {
  it("PR_LANDING_SKILL is the maestro-prefixed id the renderer and the config use", () => {
    expect(PR_LANDING_SKILL).toBe("maestro:land-the-task-with-pr");
  });

  it("landing_skill set to the PR skill is the landing skill, and it is not in maestroEnd", () => {
    const r = resolveSkillLists(
      v3({ end_skills: { maestro: ["maestro:notes", PR_LANDING_SKILL] }, landing_skill: PR_LANDING_SKILL })
    );
    expect(r.landingSkill).toBe(PR_LANDING_SKILL);
    expect(r.maestroEnd).toEqual(["maestro:notes"]);
  });

  it("a PR skill listed in end_skills.maestro without being the landing skill is still never in maestroEnd", () => {
    const r = resolveSkillLists(v3({ end_skills: { maestro: [PR_LANDING_SKILL, "a:b"] } }));
    expect(r.maestroEnd).toEqual(["a:b"]);
    expect(r.landingSkill).toBeNull();
  });

  it("the built-in land-the-task landing skill is excluded from the end list the same way", () => {
    const r = resolveSkillLists(
      v3({ end_skills: { maestro: ["maestro:land-the-task", "a:b"] }, landing_skill: PR_LANDING_SKILL })
    );
    expect(r.maestroEnd).toEqual(["a:b"]);
  });
});

describe("pr_skill: the config writer (mergeSlice, skill-lists arm)", () => {
  const base = (extra: Partial<MaestroConfigV3>): MaestroConfigV3 => ({ ...defaultish, ...extra }) as MaestroConfigV3;
  const lists = { start_skills: { maestro: [], to_maestro_tasks: [] }, end_skills: { maestro: [] } };

  it("writes pr_skill when the slice carries it", () => {
    const next = mergeSlice(base({}), { sliceType: "skill-lists", slice: { ...lists, pr_skill: "my-pr" } } as never);
    expect((next as MaestroConfigV3 & { pr_skill?: string }).pr_skill).toBe("my-pr");
  });

  it("keeps the stored pr_skill when the slice does not carry one", () => {
    const stored = base({ pr_skill: "stored-pr" } as Partial<MaestroConfigV3>);
    const next = mergeSlice(stored, { sliceType: "skill-lists", slice: { ...lists } } as never);
    expect((next as MaestroConfigV3 & { pr_skill?: string }).pr_skill).toBe("stored-pr");
  });

  it("a blank value that reaches the writer is still read as the default", () => {
    const next = mergeSlice(base({}), { sliceType: "skill-lists", slice: { ...lists, pr_skill: "  " } } as never);
    expect(resolveSkillLists(next).prSkill).toBe("git:create-pr");
  });
});
