// `448`: the notification decision (core/manager-notifications.ts) over snapshot sequences, and the two sidebar choices'
// file. Pure functions and a temp folder: no Electron, no herdr. Each case feeds the real decider the snapshots a rail
// poll would produce and reads what it returns.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import type { ManagerAvatar, ManagersSnapshot } from "../../src/core/contracts.js";
import {
  createNotificationDecider,
  managerLabel,
  notificationText,
  readNotificationSettings,
  writeNotificationSettings,
  DEFAULT_NOTIFICATION_SETTINGS,
  NOTIFICATION_SETTINGS_FILE,
} from "../../src/core/manager-notifications.js";

function av(over: Record<string, unknown> = {}): ManagerAvatar {
  return {
    key: "/r#billing",
    kind: "epic",
    slug: "billing",
    sessionName: null,
    tasks: [],
    projectName: "alpha",
    projectRoot: "/r",
    paneId: "w1:p1",
    initials: "BI",
    color: "#9333ea",
    state: "working",
    needsYou: false,
    approvalPending: false,
    unread: false,
    rerunSetManager: false,
    displayName: "billing",
    taskNumber: null,
    questionId: null,
    approvalId: null,
    workers: [],
    blockedWorkers: 0,
    ...over,
  } as unknown as ManagerAvatar;
}

function snap(avatars: ManagerAvatar[], herdr: "ok" | "unavailable" = "ok"): ManagersSnapshot {
  return { herdr, avatars } as unknown as ManagersSnapshot;
}

const ON = { notifications: true, sound: true };
const FOCUS_OFF = { focused: false, settings: ON };

describe("baseline: the first herdr-ok snapshot notifies for nothing", () => {
  it("a manager already blocked, with a question and an approval, at app start does not notify", () => {
    const d = createNotificationDecider();
    const start = snap([av({ state: "blocked", questionId: "q1", approvalId: "t1" })]);
    expect(d.decide(start, FOCUS_OFF)).toEqual([]);
    expect(d.decide(start, FOCUS_OFF)).toEqual([]);
  });

  it("the same question id seen again after the baseline does not notify", () => {
    const d = createNotificationDecider();
    d.decide(snap([av({ questionId: "q1" })]), FOCUS_OFF);
    expect(d.decide(snap([av({ questionId: "q1" })]), FOCUS_OFF)).toEqual([]);
  });

  it("herdr unavailable at start: the unavailable snapshot is ignored and the first ok one is the baseline", () => {
    const d = createNotificationDecider();
    expect(d.decide(snap([], "unavailable"), FOCUS_OFF)).toEqual([]);
    expect(d.decide(snap([av({ questionId: "q1", state: "blocked" })]), FOCUS_OFF)).toEqual([]);
    expect(d.decide(snap([av({ questionId: "q1", state: "blocked" })]), FOCUS_OFF)).toEqual([]);
  });

  it("herdr unavailable then back: the state from before the outage is kept, nothing repeats", () => {
    const d = createNotificationDecider();
    d.decide(snap([av({ questionId: "q1", state: "blocked" })]), FOCUS_OFF);
    expect(d.decide(snap([], "unavailable"), FOCUS_OFF)).toEqual([]);
    expect(d.decide(snap([av({ questionId: "q1", state: "blocked" })]), FOCUS_OFF)).toEqual([]);
  });

  it("a manager first seen after the baseline that is already blocked notifies", () => {
    const d = createNotificationDecider();
    d.decide(snap([av()]), FOCUS_OFF);
    const out = d.decide(
      snap([av(), av({ key: "/r#other", slug: "other", displayName: "other", state: "blocked" })]),
      FOCUS_OFF
    );
    expect(out.map((n) => [n.key, n.reason])).toEqual([["/r#other", "blocked"]]);
  });
});

describe("older transcript reads do not repeat an approval or question", () => {
  it("one older read during a pending approval (approvalId null, then back) gives no second notification", () => {
    const d = createNotificationDecider();
    d.decide(snap([av({ state: "waiting" })]), FOCUS_OFF);
    const first = d.decide(snap([av({ state: "waiting", approvalId: "t1" })]), FOCUS_OFF);
    expect(first.map((n) => n.reason)).toEqual(["approval"]);
    expect(d.decide(snap([av({ state: "waiting", approvalId: null })]), FOCUS_OFF)).toEqual([]);
    expect(d.decide(snap([av({ state: "waiting", approvalId: "t1" })]), FOCUS_OFF)).toEqual([]);
  });

  it("two older reads in a row during a pending approval give no notification", () => {
    const d = createNotificationDecider();
    d.decide(snap([av()]), FOCUS_OFF);
    d.decide(snap([av({ approvalId: "t1" })]), FOCUS_OFF);
    expect(d.decide(snap([av({ approvalId: null })]), FOCUS_OFF)).toEqual([]);
    expect(d.decide(snap([av({ approvalId: null })]), FOCUS_OFF)).toEqual([]);
    expect(d.decide(snap([av({ approvalId: "t1" })]), FOCUS_OFF)).toEqual([]);
  });
});

describe("one notification per new question, approval or blocked status", () => {
  it("a new question notifies once; the same id again does not; a new id notifies again", () => {
    const d = createNotificationDecider();
    d.decide(snap([av()]), FOCUS_OFF);
    const a = d.decide(snap([av({ questionId: "q1" })]), FOCUS_OFF);
    expect(a).toHaveLength(1);
    expect(a[0]).toMatchObject({ key: "/r#billing", reason: "question", worker: null, silent: false });
    expect(d.decide(snap([av({ questionId: "q1" })]), FOCUS_OFF)).toEqual([]);
    expect(d.decide(snap([av({ questionId: "q2" })]), FOCUS_OFF).map((n) => n.reason)).toEqual(["question"]);
  });

  it("a pending approval notifies once per tool call id", () => {
    const d = createNotificationDecider();
    d.decide(snap([av()]), FOCUS_OFF);
    expect(d.decide(snap([av({ approvalId: "t1" })]), FOCUS_OFF).map((n) => n.reason)).toEqual(["approval"]);
    expect(d.decide(snap([av({ approvalId: "t1" })]), FOCUS_OFF)).toEqual([]);
  });

  it("two events in one snapshot give two notifications", () => {
    const d = createNotificationDecider();
    d.decide(snap([av()]), FOCUS_OFF);
    const out = d.decide(snap([av({ questionId: "q1", approvalId: "t1" })]), FOCUS_OFF);
    expect(out.map((n) => n.reason)).toEqual(["question", "approval"]);
  });

  it("a manager that turns blocked notifies once; it re-arms only after herdr reports another status", () => {
    const d = createNotificationDecider();
    d.decide(snap([av({ state: "working" })]), FOCUS_OFF);
    expect(d.decide(snap([av({ state: "blocked" })]), FOCUS_OFF).map((n) => n.reason)).toEqual(["blocked"]);
    expect(d.decide(snap([av({ state: "blocked" })]), FOCUS_OFF)).toEqual([]);
    expect(d.decide(snap([av({ state: "working" })]), FOCUS_OFF)).toEqual([]);
    expect(d.decide(snap([av({ state: "blocked" })]), FOCUS_OFF).map((n) => n.reason)).toEqual(["blocked"]);
  });

  it("a manager missing from a snapshot keeps its last state: back blocked, it does not notify again", () => {
    const d = createNotificationDecider();
    d.decide(snap([av({ state: "working" })]), FOCUS_OFF);
    d.decide(snap([av({ state: "blocked" })]), { focused: true, settings: ON });
    expect(d.decide(snap([]), FOCUS_OFF)).toEqual([]);
    expect(d.decide(snap([av({ state: "blocked" })]), FOCUS_OFF)).toEqual([]);
  });

  it("a worker that turns blocked notifies with its name; blocked again without a change does not; re-arms", () => {
    const d = createNotificationDecider();
    d.decide(snap([av({ workers: [{ name: "w-a", state: "working" }] })]), FOCUS_OFF);
    const a = d.decide(snap([av({ workers: [{ name: "w-a", state: "blocked" }] })]), FOCUS_OFF);
    expect(a).toHaveLength(1);
    expect(a[0]).toMatchObject({ reason: "worker-blocked", worker: "w-a" });
    expect(d.decide(snap([av({ workers: [{ name: "w-a", state: "blocked" }] })]), FOCUS_OFF)).toEqual([]);
    expect(d.decide(snap([av({ workers: [{ name: "w-a", state: "working" }] })]), FOCUS_OFF)).toEqual([]);
    expect(d.decide(snap([av({ workers: [{ name: "w-a", state: "blocked" }] })]), FOCUS_OFF)).toHaveLength(1);
  });
});

describe("none while a window has the focus, or with notifications off; events are dropped, not queued", () => {
  it("a question during focus is not shown, and is not shown after the focus leaves", () => {
    const d = createNotificationDecider();
    d.decide(snap([av()]), FOCUS_OFF);
    expect(d.decide(snap([av({ questionId: "q1" })]), { focused: true, settings: ON })).toEqual([]);
    expect(d.decide(snap([av({ questionId: "q1" })]), FOCUS_OFF)).toEqual([]);
  });

  it("a blocked transition during focus is dropped, not queued", () => {
    const d = createNotificationDecider();
    d.decide(snap([av({ state: "working" })]), FOCUS_OFF);
    expect(d.decide(snap([av({ state: "blocked" })]), { focused: true, settings: ON })).toEqual([]);
    expect(d.decide(snap([av({ state: "blocked" })]), FOCUS_OFF)).toEqual([]);
  });

  it("with notifications off nothing is returned, and the event is not shown after they are turned on", () => {
    const d = createNotificationDecider();
    d.decide(snap([av()]), FOCUS_OFF);
    const off = { focused: false, settings: { notifications: false, sound: true } };
    expect(d.decide(snap([av({ questionId: "q1" })]), off)).toEqual([]);
    expect(d.decide(snap([av({ questionId: "q1" })]), FOCUS_OFF)).toEqual([]);
    expect(d.decide(snap([av({ questionId: "q2" })]), FOCUS_OFF)).toHaveLength(1);
  });

  it("a silent one when only the sound is off: returned with silent true", () => {
    const d = createNotificationDecider();
    d.decide(snap([av()]), FOCUS_OFF);
    const out = d.decide(snap([av({ questionId: "q1" })]), {
      focused: false,
      settings: { notifications: true, sound: false },
    });
    expect(out).toHaveLength(1);
    expect(out[0].silent).toBe(true);
  });
});

describe("text names the manager, the project and the reason, never message text", () => {
  it("title and body for a question, with the task number before the name", () => {
    const a = av({ displayName: "Billing rework", taskNumber: 12, projectName: "alpha", questionId: "SECRET-MSG-ID" });
    expect(managerLabel(a)).toBe("#12 Billing rework");
    const t = notificationText(a, "question", null);
    expect(t.title).toBe("#12 Billing rework needs you");
    expect(t.body).toBe("alpha: #12 Billing rework asks you a question.");
    expect(t.body).not.toContain("SECRET-MSG-ID");
  });

  it("a worker's notification names the worker", () => {
    const t = notificationText(av({ displayName: "billing", projectName: "alpha" }), "worker-blocked", "w-a");
    expect(t.body).toBe("alpha: billing its worker w-a is blocked.");
  });
});

describe("the two choices' file", () => {
  let dir: string;
  let file: string;
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "notif-448-"));
    file = path.join(dir, "data", NOTIFICATION_SETTINGS_FILE);
  });
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

  it("a missing file, a malformed one, an array, null and a non-object all read as both on", () => {
    expect(readNotificationSettings(file)).toEqual(DEFAULT_NOTIFICATION_SETTINGS);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    for (const text of ["{not json", "[]", "null", "42", '"x"']) {
      fs.writeFileSync(file, text);
      expect(readNotificationSettings(file)).toEqual({ notifications: true, sound: true });
    }
  });

  it("a non-boolean field reads as on, the other field is kept", () => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify({ notifications: "no", sound: false }));
    expect(readNotificationSettings(file)).toEqual({ notifications: true, sound: false });
  });

  it("a write merges over the stored choices and survives a re-read (a restart)", () => {
    expect(writeNotificationSettings(file, { sound: false })).toEqual({ notifications: true, sound: false });
    expect(writeNotificationSettings(file, { notifications: false })).toEqual({ notifications: false, sound: false });
    expect(readNotificationSettings(file)).toEqual({ notifications: false, sound: false });
    expect(writeNotificationSettings(file, { sound: true })).toEqual({ notifications: false, sound: true });
  });

  it("a non-boolean field in a write is ignored; a non-object write changes nothing", () => {
    writeNotificationSettings(file, { notifications: false });
    expect(writeNotificationSettings(file, { notifications: "yes", sound: 0 })).toEqual({
      notifications: false,
      sound: true,
    });
    expect(writeNotificationSettings(file, null)).toEqual({ notifications: false, sound: true });
  });
});
