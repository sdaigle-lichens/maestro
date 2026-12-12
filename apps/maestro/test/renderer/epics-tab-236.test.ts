// `236`: the Epics tab and the Tasks tab's epic filter. No jsdom, so the components are rendered to
// static markup, the filters are tested as functions, and the page's wiring is pinned at source level.

import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import EpicsTab from "../../src/renderer/src/components/maestro-tasks/epics-tab.js";
import TasksTab from "../../src/renderer/src/components/maestro-tasks/tasks-tab.js";
import {
  ALL_EPICS,
  NO_EPIC,
  countByStatus,
  epicFilterSlugs,
  filterByEpic,
  filterByStatus,
  managerCommandFor,
  type EpicOverview,
} from "../../src/renderer/src/utils/epics.js";
import type { MaestroTask } from "../../src/shared/ipc.js";

const source = (file: string) =>
  readFileSync(fileURLToPath(new URL(`../../src/${file}`, import.meta.url)), "utf8").replace(/\s+/g, " ");

const task = (n: number, status: MaestroTask["status"], epic?: string): MaestroTask => ({
  filename: `00${n}-t.md`,
  relativePath: `.claude/maestro-tasks/00${n}-t.md`,
  title: `Task ${n}`,
  blockedBy: [],
  status,
  content: "",
  claim: null,
  unmergedBlockers: [],
  ...(epic ? { epic } : {}),
});

const TASKS = [
  task(1, "done", "alpha"),
  task(2, "ready", "alpha"),
  task(3, "blocked", "alpha"),
  task(4, "ready"),
  task(5, "done"),
  task(6, "ready", "removed"),
];
const EPICS: EpicOverview[] = [
  {
    slug: "alpha",
    goal: "Alpha goal",
    manager: "alpha-manager",
    unacknowledged: 2,
    channelCommand: null,
    channelWarning: null,
  },
  { slug: "beta", goal: null, manager: null, unacknowledged: 0, channelCommand: null, channelWarning: null },
];
const names = (tasks: MaestroTask[]) => tasks.map((t) => t.title);

describe("the epic filter", () => {
  it("combines All, No epic and one epic with open/closed", () => {
    const pick = (epic: string, status: "open" | "closed") => names(filterByStatus(filterByEpic(TASKS, epic), status));
    expect(pick(ALL_EPICS, "open")).toEqual(["Task 2", "Task 3", "Task 4", "Task 6"]);
    expect(pick(ALL_EPICS, "closed")).toEqual(["Task 1", "Task 5"]);
    expect(pick(NO_EPIC, "open")).toEqual(["Task 4"]);
    expect(pick(NO_EPIC, "closed")).toEqual(["Task 5"]);
    expect(pick("alpha", "open")).toEqual(["Task 2", "Task 3"]);
    expect(pick("alpha", "closed")).toEqual(["Task 1"]);
  });

  it("offers every epic, with or without tasks, and one that only a task still names", () => {
    expect(epicFilterSlugs(EPICS, TASKS)).toEqual(["alpha", "beta", "removed"]);
  });

  it("counts by status, zero included", () => {
    expect(countByStatus(filterByEpic(TASKS, "alpha"))).toEqual({ done: 1, ready: 1, blocked: 1 });
    expect(countByStatus([])).toEqual({ done: 0, ready: 0, blocked: 0 });
  });
});

describe("EpicsTab", () => {
  const render = (epics: EpicOverview[] | null, error: string | null = null) =>
    renderToStaticMarkup(createElement(EpicsTab, { epics, error, tasks: TASKS, onOpenTask: () => {} }));

  it("lists every epic with goal, manager, counts and unacknowledged items", () => {
    const rows = render(EPICS).split('data-testid="epic-row"').slice(1);
    expect(rows).toHaveLength(2);
    for (const text of ["alpha", "Alpha goal", "alpha-manager", "1 done", "1 ready", "1 blocked", "2 unacknowledged"])
      expect(rows[0]).toContain(text);
    const beta = rows[1].slice(0, rows[1].indexOf("</aside>"));
    for (const text of ["beta", "No manager recorded", "0 done", "0 ready", "0 blocked", "0 unacknowledged"])
      expect(beta).toContain(text);
  });

  it("shows the selected epic's own tasks and the command that starts its manager", () => {
    const html = render(EPICS);
    const detail = html.slice(html.indexOf("<main"));
    expect(managerCommandFor(EPICS[0])).toBe("/maestro:maestro-manager alpha");
    expect(detail).toContain('aria-label="Copy /maestro:maestro-manager alpha"');
    for (const title of ["Task 1", "Task 2", "Task 3"]) expect(detail).toContain(title);
    for (const title of ["Task 4", "Task 5", "Task 6"]) expect(detail).not.toContain(title);
  });

  it("copies the terminal command when channels are on, and says why when the flag is missing", () => {
    const channelCommand = "claude start --flag plugin:maestro@market";
    const on = render([{ ...EPICS[0], channelCommand }]);
    expect(on).toContain(`aria-label="Copy ${channelCommand}"`);
    expect(on).toContain("Run in a terminal");
    expect(on).not.toContain("/maestro:maestro-manager");

    const unknown = render([{ ...EPICS[0], channelWarning: "no marketplace" }]);
    expect(unknown).toContain('aria-label="Copy /maestro:maestro-manager alpha"');
    expect(unknown).toContain("no marketplace");
  });

  it("explains how epics are created when there are none, but not while loading or on an error", () => {
    const empty = render([]);
    expect(empty).toContain("No epics yet");
    expect(empty).toContain("/to-maestro-tasks");
    expect(empty).toContain("/maestro-manager");
    expect(render(null)).not.toContain("No epics yet");
    const failed = render([], "boom");
    expect(failed).toContain("boom");
    expect(failed).not.toContain("No epics yet");
  });
});

describe("TasksTab", () => {
  const render = (isEmpty: boolean) =>
    renderToStaticMarkup(
      createElement(
        TasksTab,
        {
          isEmpty,
          visible: isEmpty ? [] : filterByStatus(TASKS, "open"),
          active: undefined,
          onSelect: () => {},
          status: "open" as const,
          onStatusChange: () => {},
          counts: { open: 4, closed: 2 },
          epic: ALL_EPICS,
          epicSlugs: ["alpha"],
          onEpicChange: () => {},
          children: null,
        },
        "DETAIL"
      )
    );

  it("shows the filters, the list and the detail pane", () => {
    const html = render(false);
    for (const text of ["open (4)", "closed (2)", "All epics", "Task 2", "DETAIL"]) expect(html).toContain(text);
  });

  it("keeps the no-tasks empty state", () => {
    expect(render(true)).toContain("No Maestro tasks found");
  });
});

describe("the page and channel wiring", () => {
  it("re-reads the epics on each task push, and opens an epic's task with matching filters", () => {
    const page = source("renderer/src/routes/maestro-tasks.tsx");
    expect(page).toContain("onInit: (next) => void apply(next), onUpdate: (next) => void apply(next)");
    expect(page).toContain("await callMain(getEpics)");
    expect(page).toContain("if (read !== latest) return;");
    expect(page).toContain("setEpicFilter(task.epic ?? NO_EPIC);");
    expect(page).toContain('setFilter(isOpen(task) ? "open" : "closed");');
  });

  it("exposes one epics channel, and it is a read of the open project", () => {
    expect(source("shared/ipc.ts").match(/"epics:[^"]*"/g)).toEqual(['"epics:list"']);
    expect(source("preload/index.ts")).toContain("epics: { list: () => ipcRenderer.invoke(IPC.epicsList), }");
    expect(source("main/ipc.ts")).toContain("ipcMain.handle(IPC.epicsList, () => listEpicOverviews(currentRoot()))");
  });
});
