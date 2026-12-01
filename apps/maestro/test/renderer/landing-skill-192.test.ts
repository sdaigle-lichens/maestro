// QA for task 192's renderer side: the landing-skill utilities behind the `/maestro` page's end
// picker and the landing dropdown, the dropdown's markup, the install report's migration wording,
// and the pin that keeps the renderer's copy of DEFAULT_LANDING_SKILL equal to core's.

import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

import { DEFAULT_LANDING_SKILL as CORE_DEFAULT } from "../../src/core/skill-lists.js";
import {
  DEFAULT_LANDING_SKILL,
  bareSkillName,
  endSkillChoices,
  landingSkillChoices,
  withLandingSkill,
} from "../../src/renderer/src/utils/landing-skill.js";
import LandingSkillPicker from "../../src/renderer/src/components/landing-skill-picker.js";
import InstallReportCard from "../../src/renderer/src/components/install-report-card.js";
import type { InstallReport, MaestroSkillListsSlice } from "../../src/shared/ipc.js";

const here = path.dirname(fileURLToPath(import.meta.url));

describe("DEFAULT_LANDING_SKILL is the same in the renderer and in core", () => {
  it("is equal, and is the built-in id", () => {
    expect(DEFAULT_LANDING_SKILL).toBe(CORE_DEFAULT);
    expect(CORE_DEFAULT).toBe("maestro:land-the-task");
  });

  it("the renderer's copy is literally declared with the same value (guards a rename on one side)", () => {
    const src = fs.readFileSync(path.join(here, "../../src/renderer/src/utils/landing-skill.ts"), "utf8");
    expect(src).toContain('export const DEFAULT_LANDING_SKILL = "maestro:land-the-task";');
  });
});

describe("bareSkillName", () => {
  it("compares on what follows the last colon", () => {
    expect(bareSkillName("maestro:land-the-task")).toBe("land-the-task");
    expect(bareSkillName("land-the-task")).toBe("land-the-task");
    expect(bareSkillName("code-graph:scribe")).toBe("scribe");
    expect(bareSkillName("a:b:c")).toBe("c");
  });
});

describe("landingSkillChoices (the dropdown)", () => {
  it("an empty catalog still offers the built-in landing skill", () => {
    expect(landingSkillChoices([], null)).toEqual([DEFAULT_LANDING_SKILL, "maestro:land-the-task-with-pr"]);
  });

  it("offers the installed catalog plus the built-in, with no duplicates", () => {
    // The catalog's own order is kept; the built-in is not repeated when the catalog already has it.
    const choices = landingSkillChoices(["x:y", DEFAULT_LANDING_SKILL, "x:y"], null);
    expect(choices).toEqual(["maestro:land-the-task-with-pr", "x:y", DEFAULT_LANDING_SKILL]);
  });

  it("keeps a stored value that is not in the catalog, so the dropdown can show it", () => {
    expect(landingSkillChoices(["x:y"], "gone:skill")).toEqual([
      DEFAULT_LANDING_SKILL,
      "maestro:land-the-task-with-pr",
      "gone:skill",
      "x:y",
    ]);
  });

  it("a null stored value adds nothing beyond the built-in and the catalog", () => {
    expect(landingSkillChoices(["x:y"], null)).toEqual([DEFAULT_LANDING_SKILL, "maestro:land-the-task-with-pr", "x:y"]);
  });
});

describe("endSkillChoices (the Maestro end picker)", () => {
  it("never offers the built-in landing skill or the selected one, by bare name", () => {
    const available = ["maestro:land-the-task", "land-the-task", "mine:land-the-task-pro", "x:scribe"];
    expect(endSkillChoices(available, null)).toEqual(["mine:land-the-task-pro", "x:scribe"]);
    expect(endSkillChoices(available, "mine:land-the-task-pro")).toEqual(["x:scribe"]);
  });

  it("with the landing skill set to none, the built-in is still not offered (it is the landing skill's own id)", () => {
    expect(endSkillChoices([DEFAULT_LANDING_SKILL, "x:scribe"], null)).toEqual(["x:scribe"]);
  });

  it("a project skill that happens to share the bare name is also hidden (by design: bare-name comparison)", () => {
    expect(endSkillChoices(["land-the-task", "x:scribe"], null)).toEqual(["x:scribe"]);
  });
});

describe("withLandingSkill (the save)", () => {
  const lists: MaestroSkillListsSlice = {
    start_skills: { maestro: [], to_maestro_tasks: [], maestro_manager: [] },
    end_skills: { maestro: ["mine:land-the-task-pro", "x:scribe", "land-the-task-pro"], maestro_manager: [] },
    landing_skill: DEFAULT_LANDING_SKILL,
  };

  it("choosing a landing skill removes its same-named entries from the end list, and only those", () => {
    const next = withLandingSkill(lists, "mine:land-the-task-pro");
    expect(next.landing_skill).toBe("mine:land-the-task-pro");
    expect(next.end_skills.maestro).toEqual(["x:scribe"]);
  });

  it("choosing None leaves the end list exactly as it is", () => {
    const next = withLandingSkill(lists, null);
    expect(next.landing_skill).toBeNull();
    expect(next.end_skills.maestro).toEqual(lists.end_skills.maestro);
  });

  it("does not mutate the input and keeps the start lists", () => {
    const before = JSON.stringify(lists);
    withLandingSkill(lists, null);
    expect(JSON.stringify(lists)).toBe(before);
  });
});

describe("LandingSkillPicker markup (a single-choice dropdown)", () => {
  const render = (over: Partial<Parameters<typeof LandingSkillPicker>[0]> = {}) =>
    renderToStaticMarkup(
      createElement(LandingSkillPicker, {
        value: DEFAULT_LANDING_SKILL,
        available: ["x:scribe"],
        known: new Set(["x:scribe", DEFAULT_LANDING_SKILL]),
        busy: false,
        onChange: () => {},
        ...over,
      })
    );

  it("renders exactly one select, with no multiple attribute, and a None choice", () => {
    const html = render();
    expect(html.match(/<select/g)).toHaveLength(1);
    expect(html).not.toContain("multiple");
    expect(html).toContain('<option value="">None</option>');
  });

  it("offers the catalog and the built-in, and selects the stored value", () => {
    const html = render();
    expect(html).toContain(`<option value="${DEFAULT_LANDING_SKILL}"`);
    expect(html).toContain('<option value="x:scribe"');
    expect(html).toMatch(new RegExp(`<option value="${DEFAULT_LANDING_SKILL}"[^>]*selected`));
  });

  it("selects None when the stored value is null", () => {
    expect(render({ value: null })).toMatch(/<option value=""[^>]*selected/);
  });

  it("marks a stored value that is missing from the catalog as not found", () => {
    const html = render({ value: "gone:skill", known: new Set(["x:scribe"]) });
    expect(html).toContain("not found");
  });

  it("does not mark a stored value the catalog knows", () => {
    expect(render({ value: "x:scribe", known: new Set(["x:scribe"]) })).not.toContain("not found");
  });

  it("disables the select while busy", () => {
    expect(render({ busy: true })).toMatch(/<select[^>]*disabled/);
    expect(render({ busy: false })).not.toMatch(/<select[^>]*disabled/);
  });

  it("with an empty catalog, still offers None and the built-in", () => {
    const html = render({ available: [] });
    expect(html).toContain('<option value="">None</option>');
    expect(html).toContain(`<option value="${DEFAULT_LANDING_SKILL}"`);
  });
});

// ── the install report's skill-list wording (`192`) ─────────────────────────

function report(over: Partial<InstallReport> = {}): InstallReport {
  return {
    projectRoot: "/p",
    orchestratorSkill: { action: "unchanged", regions: [], backup: null },
    scriptsWritten: [],
    hooksAdded: [],
    hooksRemoved: [],
    retiredScriptsRemoved: [],
    gitignoreUpdated: false,
    runtimeVersion: "1.2.3",
    runtimeVersionUpdated: false,
    configSeeded: null,
    skillListsSeeded: null,
    unchanged: false,
    warnings: [],
    status: {} as InstallReport["status"],
    reportsSync: { materialized: [], refreshed: [], adopted: [], staleCustomized: [], unchanged: [] },
    handoffsSync: { materialized: [], refreshed: [], adopted: [], staleCustomized: [], unchanged: [] },
    configIssues: [],
    configRefusal: null,
    ...over,
  };
}

const card = (r: InstallReport) => renderToStaticMarkup(createElement(InstallReportCard, { report: r }));
const none = { start_skills: false, end_skills: false, gatesRemoved: false };

describe("InstallReportCard skill-list lines (192)", () => {
  it("a migration-only run says the landing skill moved and never 'seeded ... none'", () => {
    const html = card(report({ skillListsSeeded: { ...none, landingSkillMigrated: DEFAULT_LANDING_SKILL } }));
    expect(html).toContain("Removed");
    expect(html).toContain(DEFAULT_LANDING_SKILL);
    expect(html).toContain("from");
    expect(html).toContain("end_skills.maestro");
    expect(html).toContain("landing_skill");
    expect(html).not.toContain("seeded with the defaults");
    expect(html).not.toContain(">none<");
  });

  it("a gates-only removal says a leftover gates key was removed", () => {
    const html = card(report({ skillListsSeeded: { ...none, gatesRemoved: true } }));
    expect(html).toContain("A leftover gates key was removed from .claude/maestro.json.");
    expect(html).not.toContain("Removed <span");
    expect(html).not.toContain("seeded with the defaults");
  });

  it("a seeded run keeps its old sentence, with the list names", () => {
    const html = card(report({ skillListsSeeded: { ...none, start_skills: true, end_skills: true } }));
    expect(html).toContain("Skill lists seeded with the defaults");
    expect(html).toContain("start_skills, end_skills");
    expect(html).not.toContain("landing_skill");
  });

  it("seeding plus migration shows both lines", () => {
    const html = card(
      report({
        skillListsSeeded: { ...none, end_skills: true, landingSkillMigrated: DEFAULT_LANDING_SKILL },
      })
    );
    expect(html).toContain("Skill lists seeded with the defaults");
    expect(html).toContain("landing_skill");
  });

  it("all three at once: seeding, gates removal and migration", () => {
    const html = card(
      report({
        skillListsSeeded: {
          start_skills: true,
          end_skills: false,
          gatesRemoved: true,
          landingSkillMigrated: DEFAULT_LANDING_SKILL,
        },
      })
    );
    expect(html).toContain("(a leftover gates key was removed)");
    expect(html).toContain("landing_skill");
    expect(html).toContain("start_skills");
  });
});
