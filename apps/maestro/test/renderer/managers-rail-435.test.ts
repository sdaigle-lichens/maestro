// `435`: the renderer helpers for a non-epic (session) manager: tooltip lines, page heading, reply box label, the
// plain-questions hint, the draft move, and the load state when main stops knowing the key. Plain functions; no jsdom.

import { describe, it, expect } from "vitest";

import type { ManagerAvatar, ManagerPage } from "../../src/shared/ipc";
import { avatarTooltipLines, managerTaskLines, managerTitle } from "../../src/renderer/src/utils/managers";
import {
  PLAIN_QUESTIONS_OFF_HINT,
  PLAIN_QUESTIONS_UNGATED_HINT,
  managerPageHeading,
  nextPageLoad,
  notRunningPage,
  plainQuestionsHint,
  replyBoxLabel,
  replyHint,
} from "../../src/renderer/src/utils/manager-page";
import { moveDraft, readDraft, saveDraft } from "../../src/renderer/src/utils/reply-box";

const TASKS = [
  { number: "435", task: "435-managers.md", title: "Managers with no epic" },
  { number: "412", task: "412-x.md", title: "X" },
  { number: "401", task: "401-y.md", title: "Y" },
];

function avatar(over: Partial<ManagerAvatar> = {}): ManagerAvatar {
  return {
    key: "/r#session:abc",
    kind: "session",
    slug: "session:abc",
    sessionName: "maestro-mgr-d07df4be",
    tasks: TASKS,
    projectName: "alpha",
    projectRoot: "/r",
    paneId: "w1:p1",
    initials: "435",
    color: "#9333ea",
    state: "waiting",
    needsYou: false,
    approvalPending: false,
    unread: false,
    rerunSetManager: false,
    ...over,
  };
}

function page(over: Partial<ManagerPage> = {}): ManagerPage {
  return {
    key: "/r#session:abc",
    kind: "session",
    slug: "session:abc",
    sessionName: "lone-mgr",
    tasks: TASKS,
    projectName: "alpha",
    projectRoot: "/r",
    herdr: "ok",
    live: true,
    paneId: "w1:p1",
    state: "waiting",
    canReply: true,
    needsPerson: false,
    replyBlockedReason: null,
    canPickOption: true,
    pickBlockedReason: null,
    entries: [{ id: "m1", kind: "manager", text: "hello", question: false }],
    omittedEntries: 0,
    pinnedQuestion: null,
    screen: null,
    plainQuestionsOff: false,
    plainQuestionsUngated: false,
    menu: null,
    ...over,
  } as ManagerPage;
}

describe("managerTaskLines / managerTitle (435)", () => {
  it("states the latest task's number and title, then the others' numbers", () => {
    expect(managerTaskLines(TASKS)).toEqual(["Task 435: Managers with no epic", "Other tasks: 412, 401"]);
    expect(managerTaskLines(TASKS.slice(0, 1))).toEqual(["Task 435: Managers with no epic"]);
    expect(managerTaskLines([])).toEqual(["No task yet"]);
  });

  it("names an epic manager by its slug and a session manager by its session name", () => {
    expect(managerTitle({ kind: "epic", slug: "billing", sessionName: null })).toBe("billing");
    expect(managerTitle({ kind: "session", slug: "session:x", sessionName: "lone" })).toBe("lone");
  });
});

describe("avatarTooltipLines (435)", () => {
  it("a session manager: its name and tasks, no epic wording", () => {
    const lines = avatarTooltipLines(avatar());
    expect(lines.slice(0, 3)).toEqual([
      "Manager: maestro-mgr-d07df4be",
      "Task 435: Managers with no epic",
      "Other tasks: 412, 401",
    ]);
    expect(lines.some((l) => l.startsWith("Epic"))).toBe(false);
    expect(lines).toContain("Project: alpha");
  });

  it("a session manager with no task says so", () => {
    expect(avatarTooltipLines(avatar({ tasks: [], initials: "D0" }))[1]).toBe("No task yet");
  });

  it("an epic manager keeps the epic line", () => {
    const lines = avatarTooltipLines(avatar({ kind: "epic", slug: "billing", sessionName: null, tasks: [] }));
    expect(lines[0]).toBe("Epic: billing");
  });
});

describe("manager page wording (435)", () => {
  it("heading: Manager, the session name and its tasks; Epic manager for an epic", () => {
    expect(managerPageHeading(page())).toEqual({
      label: "Manager",
      title: "lone-mgr",
      taskLines: ["Task 435: Managers with no epic", "Other tasks: 412, 401"],
    });
    expect(managerPageHeading(page({ kind: "epic", slug: "billing", sessionName: null, tasks: [] }))).toEqual({
      label: "Epic manager",
      title: "billing",
      taskLines: [],
    });
  });

  it("reply box label: the session name, or the epic for an epic manager", () => {
    expect(replyBoxLabel(page())).toBe("Reply to lone-mgr");
    expect(replyBoxLabel(page({ kind: "epic", slug: "billing", sessionName: null }))).toBe(
      "Reply to the manager of billing"
    );
  });

  it("plain-questions hint: answered in herdr for a manager with no task, else the project setting", () => {
    expect(plainQuestionsHint(page({ tasks: [], plainQuestionsUngated: true }))).toBe(PLAIN_QUESTIONS_UNGATED_HINT);
    expect(PLAIN_QUESTIONS_UNGATED_HINT).toContain("herdr");
    expect(plainQuestionsHint(page({ plainQuestionsOff: true }))).toBe(PLAIN_QUESTIONS_OFF_HINT);
    expect(plainQuestionsHint(page())).toBeNull();
  });
});

describe("nextPageLoad (435)", () => {
  it("a loaded page that main no longer knows stays, not running, with every send refused", () => {
    const ready = { status: "ready" as const, page: page() };
    const next = nextPageLoad(ready, { ok: false, reason: "unknown", message: "No manager is known" });
    expect(next.status).toBe("ready");
    if (next.status !== "ready") return;
    expect(next.gone).toBe(true);
    expect(next.page.entries).toEqual(ready.page.entries);
    expect(next.page.live).toBe(false);
    expect(next.page.canReply).toBe(false);
    expect(next.page.canPickOption).toBe(false);
    expect(next.page.menu).toBeNull();
    expect(replyHint(next.page)).toBe("This manager is not running in herdr.");
  });

  it("unknown with nothing on screen is the error; a failed call keeps what is shown", () => {
    expect(nextPageLoad({ status: "loading" }, { ok: false, reason: "unknown", message: "m" })).toEqual({
      status: "error",
      message: "m",
    });
    const ready = { status: "ready" as const, page: page() };
    expect(nextPageLoad(ready, { ok: false, error: "ipc" })).toBe(ready);
    expect(nextPageLoad({ status: "loading" }, { ok: false, error: "ipc" })).toEqual({
      status: "error",
      message: "ipc",
    });
  });

  it("a later good answer replaces the not-running page", () => {
    const gone = { status: "ready" as const, page: notRunningPage(page()), gone: true };
    expect(nextPageLoad(gone, { ok: true, page: page() })).toEqual({ status: "ready", page: page() });
  });
});

describe("moveDraft (435)", () => {
  it("moves the unsent draft to the epic's key", () => {
    saveDraft("/r#session:m1", "unsent");
    moveDraft("/r#session:m1", "/r#billing-m1");
    expect(readDraft("/r#billing-m1")).toBe("unsent");
    expect(readDraft("/r#session:m1")).toBe("");
  });

  it("keeps a draft already under the target first", () => {
    saveDraft("/r#epic-m2", "old");
    saveDraft("/r#session:m2", "new");
    moveDraft("/r#session:m2", "/r#epic-m2");
    expect(readDraft("/r#epic-m2")).toBe("old\n\nnew");
  });

  it("nothing to move, or the same key, changes nothing", () => {
    saveDraft("/r#epic-m3", "kept");
    moveDraft("/r#session:none", "/r#epic-m3");
    moveDraft("/r#epic-m3", "/r#epic-m3");
    expect(readDraft("/r#epic-m3")).toBe("kept");
  });
});
