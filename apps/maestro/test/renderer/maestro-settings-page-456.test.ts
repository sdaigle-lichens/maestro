// @vitest-environment jsdom
// @vitest-environment-options {"url":"http://localhost/?project=maestro"}
//
// `456`: the real `/maestro` page, through the router and the browser stand-in for the preload bridge. Each test
// mounts the page at its own hash and status, so the stub's module state starts fresh every time. A status or
// data call a test needs differently is replaced on the stub before the page reads it.
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { RouterProvider, createHashHistory, createRouter } from "@tanstack/react-router";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { InstallReport, InstallStatus } from "../../src/core/contracts";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Stub = any;
const stub = (): Stub => (window as unknown as { maestro: Stub }).maestro;

/** The stub's install status for this repo's runtime, installed and current, with overrides. */
function status(over: Partial<InstallStatus> = {}): InstallStatus {
  return {
    projectRoot: "/home/dev/projects/maestro",
    installed: true,
    orchestratorSkill: true,
    scriptsDir: true,
    configFile: true,
    orchestratorSkillOutOfDate: false,
    scriptsMissing: [],
    scriptsOutOfDate: [],
    hooksRegistered: [],
    hooksMissing: [],
    shippedRuntimeId: "3f9a1c7e20b4",
    installedRuntimeId: "3f9a1c7e20b4",
    stale: false,
    appBehind: null,
    settingsUnreadable: false,
    ...over,
  };
}

const flush = (ms = 30) =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, ms));
  });

const click = (el: Element | null | undefined) => {
  expect(el).toBeTruthy();
  return act(async () => (el as HTMLElement).click());
};

/** Types into a controlled input the way a user does, so React sees the change. */
async function type(input: HTMLInputElement, value: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

/** Picks an option of a controlled select the way a user does. */
async function choose(select: HTMLSelectElement | null, value: string) {
  expect(select).toBeTruthy();
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(select, value);
    select!.dispatchEvent(new Event("change", { bubbles: true }));
  });
}

let host: HTMLDivElement;
let root: Root;
/** The mount owner of the current test: its own host and root, and whether its test has ended. */
let slot: { host: HTMLDivElement; root: Root; ended: boolean; mounts: Promise<unknown>[] };
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

beforeAll(async () => {
  Element.prototype.scrollTo = vi.fn() as never;
  window.scrollTo = vi.fn() as never;
  window.matchMedia ??= (() => ({ matches: false, addEventListener() {}, removeEventListener() {} })) as never;
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as never;
  // The first import of the route tree compiles the whole page (about 20 s cold here). Loading it in this hook,
  // with its own limit, keeps that cost out of the first test's time limit; the mounts below still re-import it.
  await import("../../src/renderer/src/routeTree.gen");
}, 120_000);

beforeEach(() => {
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  slot = { host, root, ended: false, mounts: [] };
});

afterEach(async () => {
  slot.ended = true;
  // A mount whose test timed out may still be inside its act() scope. Wait for it to close (bounded), so the next
  // test's act() calls never overlap it.
  await Promise.race([Promise.allSettled(slot.mounts), wait(30_000)]);
  await act(async () => slot.root.unmount());
  slot.host.remove();
}, 60_000);

type Options = {
  /** The query before the hash; the stub opens a project only with `project=maestro`. */
  search?: string;
  /** Replaces stub calls before the page reads them. */
  prepare?: (maestro: Stub) => void;
};

/** Mounts the whole page at `hash` (for example `#/maestro?section=skills`) and returns its router. */
async function mount(hash = "#/maestro", { search = "?project=maestro", prepare }: Options = {}) {
  // The stub's convention: a hash query ends with `&x=`, else the router appends the page's own query.
  const target = hash.includes("?") ? `${hash}&x=` : hash;
  window.history.replaceState(null, "", `/${search}${target}`);
  vi.resetModules();
  // This mount renders only into the host and root it started with, and only while its test has not ended.
  const own = slot;
  const done = (async () => {
    await import("../../src/renderer/src/dev-stub/index");
    if (own.ended) return null;
    prepare?.(stub());
    const { routeTree } = await import("../../src/renderer/src/routeTree.gen");
    if (own.ended) return null;
    const router = createRouter({ routeTree, history: createHashHistory() });
    await act(async () => own.root.render(createElement(RouterProvider, { router } as never)));
    await flush(60);
    return router;
  })();
  own.mounts.push(done);
  return done;
}

const navLinks = () => [...host.querySelectorAll<HTMLAnchorElement>("nav[aria-label='Maestro settings'] a")];
const navLink = (label: string) => navLinks().find((a) => a.textContent?.startsWith(label));
const sections = () => [...host.querySelectorAll<HTMLElement>("[data-testid^=maestro-section-]")];
const visibleSections = () =>
  sections()
    .filter((s) => !s.hidden)
    .map((s) => s.dataset.testid);
const section = (id: string) => host.querySelector<HTMLElement>(`[data-testid=maestro-section-${id}]`);
const diagram = (id: string) => host.querySelector<HTMLElement>(`[data-testid=${id}]`);
const stepButton = (key: string) => host.querySelector<HTMLButtonElement>(`[data-testid=skill-step-${key}]`);
const picker = (testId: string) => host.querySelector<HTMLElement>(`[data-testid=${testId}]`);
const pickerButton = (scope: Element, text: string) =>
  [...scope.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent?.trim() === text);

async function savedLists() {
  return (await stub().data.skillLists()).skillLists as {
    start_skills: { maestro: string[]; to_maestro_tasks: string[]; maestro_manager: string[] };
    end_skills: { maestro: string[]; maestro_manager: string[] };
    landing_skill: string | null;
    pr_skill: string | null;
  };
}

describe("sections of the page", () => {
  it("lists the six sections in order and shows one at a time, Runtime by default", async () => {
    await mount("#/maestro");
    const labels = navLinks().map((a) => a.textContent ?? "");
    expect(labels.map((t) => t.replace(/\(.*\)$/, "").trim()).slice(0, 6)).toEqual([
      "Runtime",
      "Project tags",
      "Skills",
      "Managers",
      "Workers",
      "Remove",
    ]);
    expect(visibleSections()).toEqual(["maestro-section-runtime"]);
  });

  it("keeps the open section in the route through a reload", async () => {
    await mount("#/maestro?section=skills");
    expect(visibleSections()).toEqual(["maestro-section-skills"]);
    expect(window.location.hash).toContain("section=skills");
    // A reload is a fresh mount of the same URL.
    await act(async () => root.unmount());
    root = createRoot(host);
    slot.root = root;
    await mount("#/maestro?section=skills");
    expect(visibleSections()).toEqual(["maestro-section-skills"]);
  });

  it("carries each section in its sidebar link, so the route, not component state, holds it", async () => {
    await mount("#/maestro");
    // Back-button restoration is not asserted: after a link click the stub's project query is folded into
    // the section value under jsdom history, so the route reads no section. A fresh mount of each hash is covered.
    for (const id of ["project-tags", "skills", "managers", "workers", "remove"]) {
      expect(navLinks().find((a) => a.getAttribute("href")?.includes(`section=${id}`))).toBeTruthy();
    }
    await click(navLink("Managers"));
    expect(visibleSections()).toEqual(["maestro-section-managers"]);
  });

  it("opens Runtime for an unknown section and does not rewrite the URL", async () => {
    await mount("#/maestro?section=nope");
    expect(visibleSections()).toEqual(["maestro-section-runtime"]);
    expect(window.location.hash).toContain("section=nope");
  });

  it("marks a section that needs attention with its dot, here an update available", async () => {
    await mount("#/maestro", {
      prepare: (m) => (m.install.status = async () => status({ stale: true, scriptsOutOfDate: ["maestro-epic.cjs"] })),
    });
    expect(navLink("Runtime")?.textContent).toContain("update available");
  });
});

describe("before installation", () => {
  const notInstalled = (m: Stub) =>
    (m.install.status = async () =>
      status({ installed: false, orchestratorSkill: false, scriptsDir: false, configFile: false, stale: true }));

  it("shows only Runtime and Remove in the sidebar", async () => {
    await mount("#/maestro", { prepare: notInstalled });
    expect(navLinks().map((a) => a.textContent?.trim())).toEqual(["Runtime", "Remove"]);
  });

  it("opens Runtime for a deep link to a section that is hidden until installation", async () => {
    await mount("#/maestro?section=workers", { prepare: notInstalled });
    expect(visibleSections()).toEqual(["maestro-section-runtime"]);
    expect(section("workers")).toBeNull();
  });

  it("shows Remove when asked for it", async () => {
    await mount("#/maestro?section=remove", { prepare: notInstalled });
    expect(visibleSections()).toEqual(["maestro-section-remove"]);
  });

  it("shows only the note when no project is open", async () => {
    await mount("#/maestro", { search: "" });
    expect(host.textContent).toContain("No project is open. Choose one from the top bar first.");
    expect(navLinks()).toEqual([]);
  });
});

describe("runtime line", () => {
  const runtime = () => host.querySelector<HTMLElement>("[role=status]")?.textContent ?? "";
  const problems = () => host.querySelector("[data-testid=runtime-problems]");
  const commandText = "/maestro:maestro-update";

  it("says Up to date with Reinstall and Re-check, and no details when all is well", async () => {
    await mount("#/maestro");
    expect(runtime()).toBe("Up to date");
    expect(pickerButton(host, "Reinstall")).toBeTruthy();
    expect(pickerButton(host, "Re-check")).toBeTruthy();
    expect(problems()).toBeNull();
    expect(host.textContent).not.toContain(commandText);
  });

  it("says Update available with the Update button and the copyable command", async () => {
    await mount("#/maestro", {
      prepare: (m) => (m.install.status = async () => status({ stale: true, scriptsOutOfDate: ["maestro-epic.cjs"] })),
    });
    expect(runtime()).toBe("Update available");
    expect(pickerButton(host, "Update")).toBeTruthy();
    expect(host.textContent).toContain(commandText);
    expect(host.textContent).toContain("Or run this in a Claude Code session:");
  });

  it("shows the details of what is out of date, only in the update state", async () => {
    await mount("#/maestro", {
      prepare: (m) => (m.install.status = async () => status({ stale: true, scriptsOutOfDate: ["maestro-epic.cjs"] })),
    });
    expect(problems()?.textContent).toContain("1 runtime file out of date: maestro-epic.cjs.");
  });

  it("says Not installed with Install, and no update command", async () => {
    await mount("#/maestro?section=runtime", {
      prepare: (m) =>
        (m.install.status = async () =>
          status({ installed: false, orchestratorSkill: false, scriptsDir: false, configFile: false, stale: true })),
    });
    expect(runtime()).toBe("Not installed");
    expect(pickerButton(host, "Install")).toBeTruthy();
    expect(host.textContent).not.toContain(commandText);
  });

  it("disables the install button, and says so, when the app is older than the project's runtime", async () => {
    await mount("#/maestro", {
      prepare: (m) =>
        (m.install.status = async () =>
          // What main sends for an older app: `stale` stays false, because the runtime files match the
          // project's own version and only the app is behind.
          status({
            stale: false,
            appBehind: { projectVersion: "9.0.0", shippedVersion: "8.0.0" },
          })),
    });
    expect(runtime()).toBe("Newer than this app");
    expect((pickerButton(host, "Reinstall") as HTMLButtonElement).disabled).toBe(true);
    expect(pickerButton(host, "Update")).toBeUndefined();
    expect(host.textContent).toContain("is newer than the one this app ships");
    expect(problems()).toBeNull();
  });

  it("warns when the settings file is unreadable", async () => {
    await mount("#/maestro", { prepare: (m) => (m.install.status = async () => status({ settingsUnreadable: true })) });
    expect(host.textContent).toContain("is not valid JSON");
  });

  it("warns when the status read fails, and keeps Re-check", async () => {
    await mount("#/maestro", {
      prepare: (m) => (m.install.status = async () => Promise.reject(new Error("disk gone"))),
    });
    expect(host.textContent).toContain("Could not read the install status: disk gone");
    expect(pickerButton(host, "Re-check")).toBeTruthy();
  });
});

describe("the new-categories offer after a first install", () => {
  const notInstalled = (m: Stub) => {
    m.install.status = async () =>
      status({ installed: false, orchestratorSkill: false, scriptsDir: false, configFile: false, stale: true });
  };
  const report = (uncatalogedProjectTags: string[] | null): InstallReport => ({
    projectRoot: "/home/dev/projects/maestro",
    orchestratorSkill: { action: "installed", regions: [], backup: null },
    scriptsWritten: [],
    hooksAdded: [],
    hooksRemoved: [],
    retiredScriptsRemoved: [],
    permissionsAdded: [],
    configIssues: [],
    reportsSync: { materialized: [], refreshed: [], adopted: [], staleCustomized: [], unchanged: [] },
    handoffsSync: { materialized: [], refreshed: [], adopted: [], staleCustomized: [], unchanged: [] },
    hooksProtected: true,
    hooksWhy: null,
    hooksMigrated: [],
    oldFormWorktrees: [],
    gitignoreUpdated: false,
    runtimeVersion: "1.0.0",
    runtimeVersionUpdated: false,
    unchanged: false,
    warnings: [],
    configRefusal: null,
    configSeeded: uncatalogedProjectTags === null ? null : { implAgents: [], projectTags: [], uncatalogedProjectTags },
    skillListsSeeded: null,
    status: status(),
  });

  it("opens Project tags with the offer after a first install that finds uncataloged categories", async () => {
    await mount("#/maestro", {
      prepare: (m) => {
        notInstalled(m);
        m.install.run = async () => report(["mobile"]);
      },
    });
    await click(pickerButton(host, "Install"));
    await vi.waitFor(
      async () => {
        await flush();
        expect(visibleSections()).toEqual(["maestro-section-project-tags"]);
      },
      { timeout: 5000 }
    );
    expect(host.textContent).toContain("New categories detected");
    expect(host.textContent).toContain("mobile");
    await click(pickerButton(host, "Dismiss"));
    await flush();
    expect(host.textContent).not.toContain("New categories detected");
  });

  /** Starts a first install that stays pending; `finish` ends it with new categories found. */
  async function startInstall() {
    let resolveRun!: (value: unknown) => void;
    let changeProject!: (next: unknown) => void;
    const router = await mount("#/maestro", {
      prepare: (m) => {
        notInstalled(m);
        m.install.run = vi.fn(() => new Promise((resolve) => (resolveRun = resolve)));
        m.project.onChanged = (listener: typeof changeProject) => {
          changeProject = listener;
          return () => {};
        };
      },
    });
    await click(pickerButton(host, "Install"));
    expect(stub().install.run).toHaveBeenCalledTimes(1);
    const finish = async () => {
      await act(async () => resolveRun(report(["mobile"])));
      await flush(100);
    };
    return { router, finish, changeProject: (next: unknown) => act(async () => changeProject(next)) };
  }

  it("does not pull back a user who left the page while the install ran", async () => {
    const { router, finish } = await startInstall();
    await act(async () => router.navigate({ to: "/docs" }));
    await flush(100);
    expect(router.state.location.pathname).toBe("/docs");
    expect(navLinks()).toEqual([]);
    await finish();
    expect(router.state.location.pathname).toBe("/docs");
  });

  it("does not move or offer anything on another project opened while the install ran", async () => {
    const { router, finish, changeProject } = await startInstall();
    const other = { root: "/home/dev/projects/atlas-api", name: "atlas-api", lastOpened: "2026-10-09T14:12:00Z" };
    await changeProject({ current: other, recent: [other] });
    await flush(100);
    expect(host.textContent).toContain("atlas-api");
    await finish();
    expect(router.state.location.search).not.toMatchObject({ section: "project-tags" });
    expect(visibleSections()).toEqual(["maestro-section-runtime"]);
    expect(host.textContent).not.toContain("New categories detected");
  });

  it("does not offer again on a re-install, where configSeeded is null", async () => {
    await mount("#/maestro", {
      prepare: (m) => {
        notInstalled(m);
        m.install.run = async () => report(null);
      },
    });
    await click(pickerButton(host, "Install"));
    await flush();
    expect(visibleSections()).toEqual(["maestro-section-runtime"]);
    expect(host.textContent).not.toContain("New categories detected");
  });
});

describe("skill diagrams", () => {
  // A step's label is its first text row: the button's first span, or the plain step's own text.
  const steps = (id: string) =>
    [...(diagram(id)?.querySelectorAll<HTMLElement>("ol > li") ?? [])].map((li) => {
      const control = li.querySelector<HTMLElement>("button") ?? li.querySelector<HTMLElement>("div");
      return (control?.querySelector("span") ?? control)?.firstChild?.textContent ?? "";
    });

  it("draws the three runs with their steps in run order", async () => {
    await mount("#/maestro?section=skills");
    expect(steps("skill-diagram-maestro").map((t) => t.replace(/\s+/g, " ").slice(0, 24))).toEqual(
      [
        "Start skills",
        "Match the workflow",
        "Run the workflow",
        "Mark the task done",
        "End skills",
        "Landing skill",
        "Pull request skill",
      ].map((t) => t.slice(0, 24))
    );
    expect(steps("skill-diagram-maestro-manager").map((t) => t.slice(0, 18))).toEqual(
      ["Epic start skills", "Spawn the workers", "Review and merge", "Epic end skills"].map((t) => t.slice(0, 18))
    );
    expect(steps("skill-diagram-to-maestro-tasks").map((t) => t.slice(0, 13))).toEqual(
      ["Start skills", "Size the work", "Write the tasks"].map((t) => t.slice(0, 13))
    );
  });

  it("shows the skills each skill step holds now, in order, or none", async () => {
    await mount("#/maestro?section=skills");
    expect(stepButton("maestroStart")?.textContent).toContain("confidence-check");
    expect(stepButton("maestroEnd")?.textContent).toContain("No skills");
    expect(stepButton("managerStart")?.textContent).toContain("No skills");
    expect(stepButton("landing")?.textContent).toContain("land-the-task");
  });

  it("greys out a plain step: it is not a control and opens nothing", async () => {
    await mount("#/maestro?section=skills");
    const plain = [...host.querySelectorAll<HTMLElement>("ol > li")].find((li) =>
      li.textContent?.startsWith("Run the workflow")
    );
    expect(plain?.querySelector("button")).toBeNull();
    await click(plain?.querySelector("div"));
    expect(host.querySelector("[role=region]")).toBeNull();
  });

  it("marks the pull request step not in use while the landing skill is not the PR one", async () => {
    await mount("#/maestro?section=skills");
    expect(stepButton("pr")?.textContent).toContain("not in use");
    expect(stepButton("landing")?.textContent).not.toContain("not in use");
    // Still editable: the step opens its picker.
    await click(stepButton("pr"));
    expect(picker("pr-skill")?.querySelector("select[aria-label='Pull request skill']")).toBeTruthy();
    expect(stepButton("pr")?.getAttribute("aria-pressed")).toBe("true");
  });

  it("marks a skill the project names but nothing installs as not found, once the skill list has loaded", async () => {
    await mount("#/maestro?section=skills");
    await vi.waitFor(
      async () => {
        await flush();
        expect(stepButton("pr")?.textContent).toContain("not found");
      },
      { timeout: 5000 }
    );
    // The landing skill is installed (`land-the-task` is in the stub's list), so it carries no mark.
    expect(stepButton("landing")?.textContent).not.toContain("not found");
  });

  it("never marks a skill as not found while the skill list is still loading", async () => {
    await mount("#/maestro?section=skills", {
      prepare: (m) => (m.data.tools = () => new Promise(() => {})),
    });
    await flush(100);
    expect(stepButton("pr")?.textContent).not.toContain("not found");
    expect(stepButton("pr")?.textContent).toContain("not in use");
  });
});

describe("skill diagram selection", () => {
  it("selects one step at a time and exposes it to assistive technology", async () => {
    await mount("#/maestro?section=skills");
    const start = stepButton("maestroStart")!;
    expect(start.tagName).toBe("BUTTON");
    expect(start.getAttribute("type")).toBe("button");
    expect(start.getAttribute("aria-pressed")).toBe("false");
    expect(start.getAttribute("aria-controls")).toBeNull();
    await click(start);
    expect(start.getAttribute("aria-pressed")).toBe("true");
    expect(start.getAttribute("aria-controls")).toBe("skill-diagram-maestro-picker");
    expect(document.getElementById("skill-diagram-maestro-picker")?.getAttribute("role")).toBe("region");
    await click(stepButton("maestroEnd"));
    expect(start.getAttribute("aria-pressed")).toBe("false");
    expect(stepButton("maestroEnd")?.getAttribute("aria-pressed")).toBe("true");
    expect(host.querySelectorAll("[role=region]").length).toBe(1);
  });

  it("is reachable by keyboard: each skill step is a focusable button", async () => {
    await mount("#/maestro?section=skills");
    for (const key of ["maestroStart", "toMaestroTasksStart", "managerEnd", "landing", "pr"]) {
      const b = stepButton(key)!;
      expect(b.tabIndex).toBeGreaterThanOrEqual(0);
      b.focus();
      expect(document.activeElement).toBe(b);
    }
  });
});

describe("each skill step opens its picker and saves to its list", () => {
  const lists: [string, string, string, (l: Awaited<ReturnType<typeof savedLists>>) => string[] | null | undefined][] =
    [
      ["maestroStart", "skill-list-maestroStart", "Maestro start", (l) => l.start_skills.maestro],
      [
        "toMaestroTasksStart",
        "skill-list-toMaestroTasksStart",
        "To-maestro-tasks start",
        (l) => l.start_skills.to_maestro_tasks,
      ],
      ["maestroEnd", "skill-list-maestroEnd", "Maestro end", (l) => l.end_skills.maestro],
      ["managerStart", "skill-list-managerStart", "Maestro-manager epic start", (l) => l.start_skills.maestro_manager],
      ["managerEnd", "skill-list-managerEnd", "Maestro-manager epic end", (l) => l.end_skills.maestro_manager],
    ];

  it.each(lists)(
    "%s: picks a skill into the list it names, and the step shows it",
    async (key, testId, label, read) => {
      await mount("#/maestro?section=skills");
      const before = read(await savedLists()) ?? [];
      await click(stepButton(key));
      const card = picker(testId)!;
      expect(card).toBeTruthy();
      await choose(
        card.querySelector<HTMLSelectElement>(`select[aria-label='Add a skill to ${label}']`),
        "test-maestro"
      );
      await click(pickerButton(card, "Add"));
      await vi.waitFor(
        async () => {
          await flush();
          expect(stepButton(key)?.textContent).toContain("test-maestro");
        },
        { timeout: 5000 }
      );
      expect(read(await savedLists())).toEqual([...before, "test-maestro"]);
    }
  );

  it("the landing skill picker saves landing_skill, and the PR step leaves not in use only for the PR landing skill", async () => {
    await mount("#/maestro?section=skills", {
      prepare: (m) => {
        const tools = m.data.tools;
        m.data.tools = async () => {
          const r = await tools();
          return {
            skills: [
              ...r.skills,
              { id: "land-the-task-with-pr", description: "", source: "maestro", projectTags: [], agentTypes: [] },
            ],
          };
        };
      },
    });
    await click(stepButton("landing"));
    const landingSelect = host.querySelector<HTMLSelectElement>("select[aria-label='Landing skill']");
    expect(landingSelect).toBeTruthy();
    await choose(landingSelect, "maestro:land-the-task-with-pr");
    await vi.waitFor(
      async () => {
        await flush();
        expect(stepButton("pr")?.textContent).not.toContain("not in use");
      },
      { timeout: 5000 }
    );
    expect((await savedLists()).landing_skill).toBe("maestro:land-the-task-with-pr");
  });

  it("the pull request picker saves pr_skill", async () => {
    await mount("#/maestro?section=skills", {
      prepare: (m) => {
        const tools = m.data.tools;
        m.data.tools = async () => {
          const r = await tools();
          return {
            skills: [
              ...r.skills,
              { id: "pr-helper", description: "", source: "project", projectTags: [], agentTypes: [] },
            ],
          };
        };
      },
    });
    await click(stepButton("pr"));
    const select = host.querySelector<HTMLSelectElement>("select[aria-label='Pull request skill']");
    expect(select?.disabled).toBe(false);
    const option = [...(select?.options ?? [])].find((o) => o.value.endsWith("pr-helper"));
    expect(option).toBeTruthy();
    await choose(select, option!.value);
    await vi.waitFor(
      async () => {
        await flush();
        expect(stepButton("pr")?.textContent).toContain("pr-helper");
      },
      { timeout: 5000 }
    );
    expect((await savedLists()).pr_skill).toBe(option!.value);
  });
});

describe("the draft survives a section switch on the real page", () => {
  it("keeps typed text in the Workers card through a switch to Managers and back", async () => {
    const router = await mount("#/maestro?section=workers");
    void router;
    const field = () =>
      section("workers")?.querySelector<HTMLInputElement>("input:not([type=checkbox]):not([type=radio])");
    await type(field()!, "draft-model");
    await click(navLink("Managers"));
    expect(section("workers")!.hidden).toBe(true);
    await click(navLink("Workers"));
    expect(field()!.value).toBe("draft-model");
  });

  it("the draft does not follow when the app switches to another project mid-edit", async () => {
    // The page has no picker of its own: it shows the app's current project, and the switch arrives
    // as main's project.onChanged broadcast (the same path a switch from another window takes).
    const atlasProject = {
      root: "/home/dev/projects/atlas-api",
      name: "atlas-api",
      lastOpened: "2026-10-09T14:12:00Z",
    };
    let changeProject: (next: unknown) => void = () => {};
    await mount("#/maestro?section=workers", {
      prepare: (m) => {
        const realStatus = m.install.status;
        m.install.status = vi.fn((root?: string) => realStatus(root));
        m.project.onChanged = (listener: typeof changeProject) => {
          changeProject = listener;
          return () => {};
        };
      },
    });
    const field = () =>
      section("workers")?.querySelector<HTMLInputElement>("input:not([type=checkbox]):not([type=radio])");
    await type(field()!, "draft-model");
    await act(async () => changeProject({ current: atlasProject, recent: [atlasProject] }));
    await vi.waitFor(
      async () => {
        await flush();
        expect(stub().install.status).toHaveBeenCalledWith(atlasProject.root);
      },
      { timeout: 5000 }
    );
    expect(field()!.value).not.toBe("draft-model");
  });
});
