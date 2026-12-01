// `193`'s renderer side: the pull-request skill picker on the `/maestro` page (its markup and the
// choices it offers), the lists helpers behind it, and the pin that keeps the renderer's copies of
// the PR constants equal to core's. Rendered with renderToStaticMarkup, as the other renderer tests.

import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  DEFAULT_PR_SKILL as CORE_DEFAULT_PR,
  PR_LANDING_SKILL as CORE_PR_LANDING,
} from "../../src/core/skill-lists.js";
import {
  DEFAULT_PR_SKILL,
  PR_LANDING_SKILL,
  endSkillChoices,
  prSkillChoices,
  withPrSkill,
  withLandingSkill,
} from "../../src/renderer/src/utils/landing-skill.js";
import PrSkillPicker from "../../src/renderer/src/components/pr-skill-picker.js";
import type { MaestroSkillListsSlice } from "../../src/shared/ipc.js";

const here = path.dirname(fileURLToPath(import.meta.url));

const lists: MaestroSkillListsSlice = {
  start_skills: { maestro: [], to_maestro_tasks: [] },
  end_skills: { maestro: ["maestro:notes", PR_LANDING_SKILL, "maestro:land-the-task"] },
  landing_skill: null,
  pr_skill: "git:create-pr",
} as MaestroSkillListsSlice;

const render = (props: Partial<Parameters<typeof PrSkillPicker>[0]>) =>
  renderToStaticMarkup(
    createElement(PrSkillPicker, {
      value: "git:create-pr",
      available: [],
      known: new Set<string>(),
      busy: false,
      onChange: () => {},
      ...props,
    })
  );

describe("the PR skill constants are the same in the renderer and in core", () => {
  it("are equal, and are the built-in ids", () => {
    expect(DEFAULT_PR_SKILL).toBe(CORE_DEFAULT_PR);
    expect(PR_LANDING_SKILL).toBe(CORE_PR_LANDING);
    expect(CORE_DEFAULT_PR).toBe("git:create-pr");
    expect(CORE_PR_LANDING).toBe("maestro:land-the-task-with-pr");
  });

  it("the renderer's copies are literally declared with the same values", () => {
    const src = fs.readFileSync(path.join(here, "../../src/renderer/src/utils/landing-skill.ts"), "utf8");
    expect(src).toContain('export const PR_LANDING_SKILL = "maestro:land-the-task-with-pr";');
    expect(src).toContain('export const DEFAULT_PR_SKILL = "git:create-pr";');
  });
});

describe("prSkillChoices (the dropdown's options)", () => {
  it("an empty catalog still offers the default and the stored value", () => {
    expect(prSkillChoices([], "my:pr")).toEqual(["git:create-pr", "my:pr"]);
  });

  it("the default is not duplicated when it is installed", () => {
    expect(prSkillChoices(["git:create-pr", "a:b"], "git:create-pr")).toEqual(["git:create-pr", "a:b"]);
  });

  it("a stored value the catalog lacks is offered first, so it can be shown and kept", () => {
    expect(prSkillChoices(["a:b"], "gone:away")).toEqual(["git:create-pr", "gone:away", "a:b"]);
  });
});

describe("withPrSkill (the save)", () => {
  it("sets the skill and keeps every other list as it was", () => {
    const next = withPrSkill(lists, "my:pr");
    expect(next.pr_skill).toBe("my:pr");
    expect(next.end_skills).toEqual(lists.end_skills);
    expect(next.landing_skill).toBe(lists.landing_skill);
  });

  it("trims, and a blank value saves the default", () => {
    expect(withPrSkill(lists, "  my:pr  ").pr_skill).toBe("my:pr");
    expect(withPrSkill(lists, "   ").pr_skill).toBe("git:create-pr");
    expect(withPrSkill(lists, "").pr_skill).toBe("git:create-pr");
  });
});

describe("the landing skill and the PR skill in the end list", () => {
  it("selecting the PR landing skill takes it out of the Maestro end list, so it runs once", () => {
    const next = withLandingSkill(lists, PR_LANDING_SKILL);
    expect(next.landing_skill).toBe(PR_LANDING_SKILL);
    expect(next.end_skills.maestro).toEqual(["maestro:notes", "maestro:land-the-task"]);
  });

  it("the end picker's choices never offer either landing skill", () => {
    const available = ["maestro:notes", PR_LANDING_SKILL, "maestro:land-the-task", "x:y"];
    expect(endSkillChoices(available, PR_LANDING_SKILL)).toEqual(["maestro:notes", "x:y"]);
  });
});

describe("PrSkillPicker markup", () => {
  it("is a labelled single-choice select with the default offered", () => {
    const html = render({ available: ["a:b"] });
    expect(html).toContain('data-testid="pr-skill"');
    expect(html).toContain('aria-label="Pull request skill"');
    expect(html).toContain("<option");
    expect(html).toContain(">git:create-pr</option>");
    expect(html).toContain(">a:b</option>");
  });

  it("marks a stored value the catalog does not hold as not found", () => {
    const html = render({ value: "gone:away", known: new Set<string>() });
    expect(html).toContain("not found");
    expect(html).toContain(">gone:away</option>");
  });

  it("does not mark a stored value that is known", () => {
    const html = render({ value: "a:b", available: ["a:b"], known: new Set(["a:b"]) });
    expect(html).not.toContain("not found");
  });

  it("is disabled while a save is in flight", () => {
    expect(render({ busy: true })).toMatch(/<select[^>]*disabled=""/);
    expect(render({ busy: false })).not.toMatch(/<select[^>]*disabled/);
  });

  it("names the landing skill it serves and the default", () => {
    const html = render({});
    expect(html).toContain("land-the-task-with-pr");
    expect(html).toContain("git:create-pr");
  });
});
