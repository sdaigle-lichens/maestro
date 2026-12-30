// `442`: the manager page's worker tabs, pure rules (renderer/src/utils/manager-worker-tabs.ts): the tab labels, the
// one line when an open worker finishes, the tab key moves, and the author labels of a worker's rows. Node project, no
// DOM (the core side is test/core/worker-conversation-442.test.ts).

import { describe, it, expect } from "vitest";

import type { ManagerWorkerTab } from "../../src/shared/ipc";
import {
  LAUNCH_PROMPT_LABEL,
  MANAGER_MESSAGE_LABEL,
  MANAGER_TAB,
  UNATTRIBUTED_MESSAGE_LABEL,
  activityNamesManager,
  activityNamesOpenTab,
  openTabAfterWorkers,
  tabForKey,
  workerFinishedNotice,
  workerStateLabel,
  workerTabLabel,
  workerTabTitle,
} from "../../src/renderer/src/utils/manager-worker-tabs";

const tab = (over: Partial<ManagerWorkerTab> = {}): ManagerWorkerTab => ({
  name: "w-host",
  task: "10-x.md",
  number: "10",
  title: "Add the lint step",
  runtime: "host",
  state: "working",
  ...over,
});

describe("worker tab labels (442)", () => {
  it("shows the task number and title, then the state", () => {
    expect(workerTabTitle(tab())).toBe("#10 Add the lint step");
    expect(workerTabLabel(tab())).toBe("#10 Add the lint step · working");
  });

  it("a lone or unnumbered task shows its title alone, and a worker with neither shows its name", () => {
    expect(workerTabTitle(tab({ number: null }))).toBe("Add the lint step");
    expect(workerTabTitle(tab({ number: null, title: "  " }))).toBe("w-host");
    expect(workerTabTitle(tab({ number: "10", title: "" }))).toBe("#10");
  });

  it.each([
    ["working", "working"],
    ["waiting", "waiting"],
    ["blocked", "blocked"],
    ["not-running", "not running"],
  ] as const)("the state %s reads as %s", (state, label) => {
    expect(workerStateLabel(state)).toBe(label);
    expect(workerTabLabel(tab({ state }))).toMatch(new RegExp(label + "$"));
  });
});

describe("open tab after a new worker list (442)", () => {
  it("the manager's tab is never moved", () => {
    expect(openTabAfterWorkers(MANAGER_TAB, [])).toEqual({ open: MANAGER_TAB, finished: null });
  });

  it("an open worker still listed keeps its tab", () => {
    expect(openTabAfterWorkers("w-host", [tab()])).toEqual({ open: "w-host", finished: null });
  });

  it("an open worker that finished returns to the manager's tab, naming the worker that went", () => {
    const after = openTabAfterWorkers("w-host", [tab({ name: "w-dock" })]);
    expect(after).toEqual({ open: MANAGER_TAB, finished: "w-host" });
  });

  it("the one line says why, with the tab's task part when it is known", () => {
    expect(workerFinishedNotice(tab(), "w-host")).toBe(
      "The worker for #10 Add the lint step finished, so its tab closed: back to the manager."
    );
    expect(workerFinishedNotice(null, "w-host")).toBe(
      "The worker for w-host finished, so its tab closed: back to the manager."
    );
  });
});

describe("which conversation is read (442)", () => {
  it("an open worker tab is named by a push for that worker only", () => {
    const push = [{ key: "k1", worker: "w-host" }];
    expect(activityNamesOpenTab(push, "k1", "w-host")).toBe(true);
    expect(activityNamesOpenTab(push, "k1", "w-dock")).toBe(false);
    expect(activityNamesOpenTab(push, "k1", MANAGER_TAB)).toBe(false);
  });

  it("a push for the manager's key re-reads the worker list, and a push for another key is not this page's", () => {
    expect(activityNamesManager([{ key: "k1" }], "k1")).toBe(true);
    expect(activityNamesManager([{ key: "k2" }], "k1")).toBe(false);
  });
});

describe("tab keys (442)", () => {
  const tabs = [MANAGER_TAB, "w-host", "w-dock"];
  it("Right and Left wrap around the tab row; Home and End go to its ends", () => {
    expect(tabForKey(tabs, "w-dock", "ArrowRight")).toBe(MANAGER_TAB);
    expect(tabForKey(tabs, MANAGER_TAB, "ArrowLeft")).toBe("w-dock");
    expect(tabForKey(tabs, "w-host", "Home")).toBe(MANAGER_TAB);
    expect(tabForKey(tabs, "w-host", "End")).toBe("w-dock");
  });

  it("any other key moves nothing, and an empty row moves nothing", () => {
    expect(tabForKey(tabs, "w-host", "a")).toBeUndefined();
    expect(tabForKey([], MANAGER_TAB, "ArrowRight")).toBeUndefined();
  });
});

describe("author labels of a worker's rows (442)", () => {
  it("a manager message is labelled as the manager's, and an unclear one as not confirmed; neither is the user's", () => {
    expect(MANAGER_MESSAGE_LABEL).toBe("From the manager");
    expect(UNATTRIBUTED_MESSAGE_LABEL).toBe("Message, sender not confirmed");
    expect(MANAGER_MESSAGE_LABEL).not.toMatch(/you|user/i);
    expect(UNATTRIBUTED_MESSAGE_LABEL).not.toMatch(/you|user/i);
  });
});

describe("the launcher's first prompt (442, q006)", () => {
  it("is labelled 'Launch prompt', never the user's, and the unclear label is not that label", () => {
    expect(LAUNCH_PROMPT_LABEL).toBe("Launch prompt");
    expect(LAUNCH_PROMPT_LABEL).not.toBe(UNATTRIBUTED_MESSAGE_LABEL);
    expect(LAUNCH_PROMPT_LABEL).not.toMatch(/you|user/i);
  });
});
