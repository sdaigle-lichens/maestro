import { describe, it, expect } from "vitest";
import {
  MAESTRO_SECTIONS,
  openSection,
  parseMaestroSearch,
  visibleSections,
} from "../../src/renderer/src/utils/maestro-sections";
import {
  RUNTIME_LINE,
  runtimeProblems,
  runtimeState,
  UPDATE_COMMAND,
} from "../../src/renderer/src/utils/runtime-status";
import type { InstallStatus } from "../../src/shared/ipc";

function status(over: Partial<Record<string, unknown>> = {}): InstallStatus {
  return {
    installed: true,
    stale: false,
    appBehind: null,
    settingsUnreadable: false,
    orchestratorSkill: true,
    orchestratorSkillOutOfDate: false,
    scriptsDir: true,
    scriptsMissing: [],
    scriptsOutOfDate: [],
    hooksMissing: [],
    configFile: true,
    ...over,
  } as unknown as InstallStatus;
}

describe("maestro sections: order and visibility", () => {
  it("lists the six sections in the task's order, Runtime first", () => {
    expect(MAESTRO_SECTIONS.map((s) => s.label)).toEqual([
      "Runtime",
      "Project tags",
      "Skills",
      "Managers",
      "Workers",
      "Remove",
    ]);
  });

  it("shows every section once installed", () => {
    expect(visibleSections(true).map((s) => s.id)).toEqual(MAESTRO_SECTIONS.map((s) => s.id));
  });

  it("shows only Runtime and Remove before installation", () => {
    expect(visibleSections(false).map((s) => s.id)).toEqual(["runtime", "remove"]);
  });
});

describe("maestro sections: the open one", () => {
  it("opens the asked section once installed", () => {
    expect(openSection("workers", true)).toBe("workers");
    expect(openSection("skills", true)).toBe("skills");
  });

  it("opens Runtime when nothing is asked", () => {
    expect(openSection(undefined, true)).toBe("runtime");
    expect(openSection(undefined, false)).toBe("runtime");
  });

  it("opens Runtime for a deep link to a section hidden before installation", () => {
    expect(openSection("workers", false)).toBe("runtime");
    expect(openSection("project-tags", false)).toBe("runtime");
    expect(openSection("remove", false)).toBe("remove");
  });

  it("parses a known section from the route search and drops anything else", () => {
    expect(parseMaestroSearch({ section: "skills" })).toEqual({ section: "skills" });
    expect(parseMaestroSearch({ section: "nope" })).toEqual({});
    expect(parseMaestroSearch({})).toEqual({});
  });
});

describe("runtime status: one line", () => {
  it("is not installed when the project has no runtime", () => {
    expect(runtimeState(status({ installed: false }))).toBe("not-installed");
    expect(RUNTIME_LINE["not-installed"]).toBe("Not installed");
  });

  it("is up to date when nothing is stale", () => {
    expect(runtimeState(status())).toBe("current");
    expect(RUNTIME_LINE.current).toBe("Up to date");
  });

  it("is update available when the install is stale, with the copyable update command", () => {
    expect(runtimeState(status({ stale: true }))).toBe("update");
    expect(RUNTIME_LINE.update).toBe("Update available");
    expect(UPDATE_COMMAND).toBe("/maestro:maestro-update");
  });

  it("is newer-than-app when the project runtime is ahead, with stale false as main sends it", () => {
    expect(runtimeState(status({ stale: false, appBehind: { projectVersion: "2", shippedVersion: "1" } }))).toBe(
      "app-behind"
    );
    expect(RUNTIME_LINE["app-behind"]).toBe("Newer than this app");
  });

  it("asks for a save when maestro.json is missing", () => {
    expect(runtimeProblems(status({ configFile: false }))).toEqual([
      "No .claude/maestro.json yet. It is written the first time you save on Workflows.",
    ]);
  });

  it("explains a stale install whose every file is current, without a file list", () => {
    expect(runtimeProblems(status({ stale: true }))).toEqual([
      "This project still registers session hooks the maestro plugin now runs. Updating removes them.",
    ]);
  });

  it("lists no problem when nothing is wrong", () => {
    expect(runtimeProblems(status())).toEqual([]);
    expect(runtimeProblems(status({ installed: false, orchestratorSkill: false, scriptsDir: false }))).toEqual([]);
  });

  it("names the missing files and the out-of-date files when something is wrong", () => {
    const problems = runtimeProblems(
      status({ stale: true, scriptsMissing: ["a.cjs"], scriptsOutOfDate: ["b.cjs"], hooksMissing: ["h.cjs"] })
    );
    expect(problems).toEqual([
      "1 runtime file missing: a.cjs.",
      "1 runtime file out of date: b.cjs.",
      "1 session hook not registered: h.cjs.",
    ]);
  });

  it("names at most five files and says how many more", () => {
    const names = ["1", "2", "3", "4", "5", "6", "7"].map((n) => `f${n}.cjs`);
    expect(runtimeProblems(status({ scriptsMissing: names }))[0]).toBe(
      "7 runtime files missing: f1.cjs, f2.cjs, f3.cjs, f4.cjs, f5.cjs and 2 more."
    );
  });

  it("drops the differing-files list when the app is behind, since differing files are expected", () => {
    const problems = runtimeProblems(
      status({
        appBehind: { projectVersion: "2", shippedVersion: "1" },
        scriptsOutOfDate: ["b.cjs"],
        orchestratorSkillOutOfDate: true,
      })
    );
    expect(problems.join(" ")).not.toContain("out of date");
  });
});
