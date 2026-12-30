// `267`: the managers rail's core module, through its interface. Real epic state files and tasks in tmp
// projects, a fake herdr (the HerdrPort) and a fake transcript reader (ReadMessages). Unit only: no
// Electron, no live herdr, no real session. HOME is the per-file throwaway from test/setup-isolation.ts.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { createEpic, setManager } from "../../src/core/epics.js";
import { writeConfig } from "../../src/core/config.js";
import { sessionPathsFor } from "../../src/core/session-paths.js";
import { recordChannelsBlocked, CHANNEL_DIALOG_NOTICE } from "../../src/core/manager-channels.js";
import { MANAGER_QUESTION_MARKER } from "../../src/core/manager-question-gate.js";
import { shellQuoteAlways } from "../../src/core/runtime-helpers.js";
import {
  MANAGER_PALETTE,
  TRANSCRIPT_MAX_AGE_MS,
  gitRootOf,
  isUserReply,
  managerColor,
  managerInitials,
  managerKey,
  markSeen,
  markedQuestionOptions,
  questionTextWithoutOptions,
  parseManagerKey,
  readSeen,
  snapshotManagers,
  startLine,
  transcriptFacts,
  type ManagerMessage,
  type ReadMessages,
  type SnapshotOptions,
  type TranscriptCache,
} from "../../src/core/managers.js";
import { IDLE_WITH_A_NUMBERED_QUESTION } from "./manager-screens-436.js";
import type { HerdrPane, HerdrPort } from "../../src/core/herdr-client.js";
import {
  focusManager,
  loadManagerPage,
  pickManagerOption,
  pickRefusal,
  replyRefusal,
  replyToManager,
} from "../../src/core/manager-page.js";
import { defaultish } from "./fixtures/configs.js";

const SID_A = "0b5e1d3a-9c2f-4a77-8d10-0123456789ab";
const SID_B = "1c6f2e4b-0d3a-4b88-9e21-123456789abc";
const SID_C = "2d7a3f5c-1e4b-4c99-8f32-23456789abcd";
const SID_OLD = "3e8b4a6d-2f5c-4daa-9043-3456789abcde";

let tmp: string;
beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "maestro-267-"));
});
afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

// ── fixtures ────────────────────────────────────────────────────────────────────────────────────

/** A project folder with a `.git` folder. No git process: the module only checks that the folder exists. */
function project(name: string): string {
  const root = path.join(tmp, name);
  fs.mkdirSync(path.join(root, ".git"), { recursive: true });
  return root;
}

/** An epic created through the real command module, its manager recorded with a name and optionally an id. */
function epic(root: string, slug: string, manager?: { name: string; sid?: string }) {
  createEpic(root, slug, { goal: `${slug} goal` });
  if (manager) setManager(root, slug, manager.name, manager.sid ?? null);
}

/** The task queue: each task file name -> its status and epic, as status.json holds them. */
function tasks(root: string, entries: Record<string, { status: string; epic: string }>) {
  const dir = path.join(root, ".claude", "maestro-tasks");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "status.json"), JSON.stringify(entries));
}

/** A LIVE session of `name`: a session record that names it, with a log written just now. */
function liveSession(root: string, sid: string, name: string) {
  const p = sessionPathsFor(path.join(root, ".claude"), sid)!;
  fs.mkdirSync(p.dir, { recursive: true });
  fs.writeFileSync(p.state, JSON.stringify({ session_name: name, session_name_role: "manager" }));
  fs.writeFileSync(path.join(p.dir, "log.jsonl"), '{"kind":"tool_call"}\n');
}

/** A user-scope install of the maestro plugin from `marketplace`, or none, under a fake home. */
function homeWith(marketplace: string | null): string {
  const home = path.join(tmp, "home");
  const plugins = marketplace ? { [`maestro@${marketplace}`]: [{ scope: "user", version: "1" }] } : {};
  fs.mkdirSync(path.join(home, ".claude", "plugins"), { recursive: true });
  fs.writeFileSync(
    path.join(home, ".claude", "plugins", "installed_plugins.json"),
    JSON.stringify({ version: 2, plugins })
  );
  return home;
}

let paneSeq = 0;
function pane(over: Partial<HerdrPane> & { cwd: string }): HerdrPane {
  paneSeq += 1;
  return { paneId: `w1:p${paneSeq}`, agentStatus: "idle", title: "", sessionId: null, ...over };
}

/** A fake HerdrPort: `listPanes` answers `panes` (null = herdr unavailable, an Error = it throws). */
function herdrWith(panes: HerdrPane[] | null | Error): HerdrPort {
  const refuse = async () => ({ ok: false as const, error: "fake herdr: not used by the snapshot" });
  return {
    listPanes: async () => {
      if (panes instanceof Error) throw panes;
      return panes;
    },
    readPane: async () => null,
    promptAgent: refuse,
    sendKeys: refuse,
    focusPane: refuse,
  };
}

/** A fake transcript reader: answers per session id and records every (session, folder) it was asked for. */
function transcripts(by: Record<string, ManagerMessage[]>): { read: ReadMessages; calls: [string, string][] } {
  const calls: [string, string][] = [];
  const read: ReadMessages = async (sid, dir) => {
    calls.push([sid, dir]);
    return by[sid] ?? [];
  };
  return { read, calls };
}

const none: ReadMessages = async () => [];

function snap(over: Partial<SnapshotOptions> & { herdr: HerdrPort }) {
  return snapshotManagers({ openProjectRoot: null, readMessages: none, seen: {}, now: Date.now(), ...over });
}

// Transcript messages in the shape readStoredMessages hands over.
const asst = (uuid: string, text: string): ManagerMessage => ({
  type: "assistant",
  uuid,
  message: { content: [{ type: "text", text }] },
});
const reply = (uuid: string, text: string): ManagerMessage => ({ type: "user", uuid, message: { content: text } });
const question = (uuid: string, text = "Ship it?") => asst(uuid, `${MANAGER_QUESTION_MARKER}\n${text}`);

const cfg = (channels: boolean) => ({ ...defaultish, ...(channels ? { manager_channels: true } : {}) }) as never;

describe("listing across projects (267)", () => {
  it("lists the managers of two projects, whichever project is open, and keeps them across a switch", async () => {
    const alpha = project("alpha");
    const beta = project("beta");
    epic(alpha, "billing", { name: "bill-mgr", sid: SID_A });
    epic(beta, "search", { name: "search-mgr", sid: SID_B });
    const herdr = herdrWith([
      pane({ paneId: "w1:pa", cwd: alpha, sessionId: SID_A }),
      pane({ paneId: "w2:pb", cwd: beta, sessionId: SID_B }),
    ]);
    const shape = (s: { avatars: { projectName: string; slug: string; projectRoot: string }[] }) =>
      s.avatars.map((a) => [a.projectName, a.slug, a.projectRoot]);
    const expected = [
      ["alpha", "billing", alpha],
      ["beta", "search", beta],
    ];
    expect(shape(await snap({ herdr, openProjectRoot: alpha }))).toEqual(expected);
    expect(shape(await snap({ herdr, openProjectRoot: beta }))).toEqual(expected);
    const nullOpen = await snap({ herdr, openProjectRoot: null });
    expect(shape(nullOpen)).toEqual(expected);
    expect(nullOpen.herdr).toBe("ok");
  });

  it("finds a manager whose pane cwd is a subfolder of its repository", async () => {
    const root = project("alpha");
    const deep = path.join(root, "src", "deep");
    fs.mkdirSync(deep, { recursive: true });
    epic(root, "billing", { name: "bill-mgr", sid: SID_A });
    const s = await snap({ herdr: herdrWith([pane({ cwd: deep, sessionId: SID_A })]) });
    expect(s.avatars).toHaveLength(1);
    expect(s.avatars[0]).toMatchObject({ slug: "billing", projectRoot: root, rerunSetManager: false });
  });

  it("resolves a linked worktree's pane to the main checkout", async () => {
    const main = project("main");
    const wt = path.join(tmp, "wt");
    fs.mkdirSync(path.join(main, ".git", "worktrees", "wt"), { recursive: true });
    fs.mkdirSync(wt, { recursive: true });
    fs.writeFileSync(path.join(wt, ".git"), `gitdir: ${path.join(main, ".git", "worktrees", "wt")}\n`);
    epic(main, "billing", { name: "bill-mgr", sid: SID_A });
    const s = await snap({ herdr: herdrWith([pane({ cwd: wt, sessionId: SID_A })]) });
    expect(s.avatars.map((a) => a.projectRoot)).toEqual([main]);
  });

  it("ignores a pane outside any repository and a relative cwd", async () => {
    const root = project("alpha");
    epic(root, "billing", { name: "bill-mgr", sid: SID_A });
    const s = await snap({
      herdr: herdrWith([pane({ cwd: "", sessionId: SID_A }), pane({ cwd: "relative/dir", sessionId: SID_A })]),
    });
    expect(s.avatars).toEqual([]);
    expect(gitRootOf("relative/dir")).toBeNull();
  });
});

describe("the join and its title fallback (267)", () => {
  it("matches a pane to the epic whose recorded manager session id it runs", async () => {
    const root = project("alpha");
    epic(root, "billing", { name: "bill-mgr", sid: SID_A });
    const s = await snap({ herdr: herdrWith([pane({ cwd: root, sessionId: SID_A, title: "anything" })]) });
    expect(s.avatars).toHaveLength(1);
    expect(s.avatars[0]).toMatchObject({ slug: "billing", rerunSetManager: false });
  });

  it("falls back to the pane title after /clear and asks for set-manager to be re-run", async () => {
    const root = project("alpha");
    epic(root, "billing", { name: "bill-mgr", sid: SID_OLD });
    const s = await snap({ herdr: herdrWith([pane({ cwd: root, sessionId: SID_B, title: "bill-mgr" })]) });
    expect(s.avatars).toHaveLength(1);
    expect(s.avatars[0]).toMatchObject({ slug: "billing", rerunSetManager: true });
  });

  it("does not ask for set-manager when the title matches and the pane has no session id", async () => {
    const root = project("alpha");
    epic(root, "billing", { name: "bill-mgr", sid: SID_OLD });
    const s = await snap({ herdr: herdrWith([pane({ cwd: root, sessionId: null, title: "bill-mgr" })]) });
    expect(s.avatars[0]).toMatchObject({ slug: "billing", rerunSetManager: false });
  });

  it("treats an old epic with no recorded id, found by title, as needing set-manager", async () => {
    const root = project("alpha");
    epic(root, "old", { name: "old-mgr" });
    const s = await snap({ herdr: herdrWith([pane({ cwd: root, sessionId: SID_B, title: "old-mgr" })]) });
    expect(s.avatars[0]).toMatchObject({ slug: "old", rerunSetManager: true });
  });

  it("gives one avatar per pane when two epics record the same manager name", async () => {
    const root = project("alpha");
    epic(root, "billing", { name: "mgr" });
    epic(root, "search", { name: "mgr" });
    const s = await snap({ herdr: herdrWith([pane({ cwd: root, sessionId: SID_B, title: "mgr" })]) });
    expect(s.avatars.map((a) => a.slug)).toEqual(["billing"]);
  });

  it("shows no avatar for a pane that matches no epic", async () => {
    const root = project("alpha");
    epic(root, "billing", { name: "bill-mgr", sid: SID_A });
    const s = await snap({ herdr: herdrWith([pane({ cwd: root, sessionId: SID_C, title: "stranger" })]) });
    expect(s.avatars).toEqual([]);
  });
});

describe("initials, colour and keys (267)", () => {
  it.each([
    ["billing", "BI"],
    ["search-boss", "SB"],
    ["a", "A"],
    ["x1-y2", "XY"],
    ["42-x", "4X"],
    ["", "?"],
  ])("initials of %j are %j", (slug, initials) => {
    expect(managerInitials(slug)).toBe(initials);
  });

  it("colour is a fixed palette entry, pinned for a fixed key so a restart keeps it", () => {
    expect(MANAGER_PALETTE).toContain(managerColor("/work/proj#billing"));
    expect(managerColor("/work/proj#billing")).toBe("#9333ea");
    expect(managerColor("/work/proj#search-boss")).toBe("#0d9488");
    expect(managerColor("/work/proj#billing")).toBe(managerColor("/work/proj#billing"));
  });

  it("an avatar carries the colour and initials of its project and epic key", async () => {
    const root = project("alpha");
    epic(root, "billing", { name: "bill-mgr", sid: SID_A });
    const first = await snap({ herdr: herdrWith([pane({ cwd: root, sessionId: SID_A })]) });
    const again = await snap({ herdr: herdrWith([pane({ cwd: root, sessionId: SID_A })]) });
    const key = managerKey(root, "billing");
    expect(first.avatars[0]).toMatchObject({ key, initials: "BI", color: managerColor(key) });
    expect(again.avatars[0].color).toBe(first.avatars[0].color);
  });

  it("parses a key back into its project root and slug", () => {
    expect(parseManagerKey(managerKey("/a/b", "search-boss"))).toEqual({ projectRoot: "/a/b", slug: "search-boss" });
    expect(parseManagerKey("no-hash")).toBeNull();
    expect(parseManagerKey("/a/b#")).toBeNull();
  });
});

describe("the badge and the unread dot (267)", () => {
  const root0 = (): string => project("alpha");

  it("a blocked manager gets the badge and no dot, even with no transcript", async () => {
    const root = root0();
    epic(root, "billing", { name: "bill-mgr", sid: SID_A });
    const s = await snap({ herdr: herdrWith([pane({ cwd: root, sessionId: SID_A, agentStatus: "blocked" })]) });
    expect(s.avatars[0]).toMatchObject({ state: "blocked", needsYou: true, unread: false });
  });

  it.each([
    ["working", "working"],
    ["idle", "waiting"],
    ["done", "waiting"],
    [null, "waiting"],
  ])("agent_status %j shows as %j", async (status, state) => {
    const root = root0();
    epic(root, "billing", { name: "bill-mgr", sid: SID_A });
    const s = await snap({ herdr: herdrWith([pane({ cwd: root, sessionId: SID_A, agentStatus: status })]) });
    expect(s.avatars[0].state).toBe(state);
  });

  it("an unanswered marked question gets the badge, not the dot", async () => {
    const root = root0();
    epic(root, "billing", { name: "bill-mgr", sid: SID_A });
    const t = transcripts({ [SID_A]: [reply("u1", "go"), question("a1")] });
    const s = await snap({ herdr: herdrWith([pane({ cwd: root, sessionId: SID_A })]), readMessages: t.read });
    expect(s.avatars[0]).toMatchObject({ needsYou: true, unread: false });
  });

  it("a marked question the user has answered no longer needs them", async () => {
    const root = root0();
    epic(root, "billing", { name: "bill-mgr", sid: SID_A });
    const t = transcripts({ [SID_A]: [question("a1"), reply("u2", "yes"), asst("a3", "Shipped.")] });
    const s = await snap({ herdr: herdrWith([pane({ cwd: root, sessionId: SID_A })]), readMessages: t.read });
    expect(s.avatars[0]).toMatchObject({ needsYou: false, unread: true });
  });

  it("a [manager message] typed into the pane does not answer the question", async () => {
    const root = root0();
    epic(root, "billing", { name: "bill-mgr", sid: SID_A });
    const t = transcripts({
      [SID_A]: [question("a1"), reply("u2", "[manager message] report from worker")],
    });
    const s = await snap({ herdr: herdrWith([pane({ cwd: root, sessionId: SID_A })]), readMessages: t.read });
    expect(s.avatars[0].needsYou).toBe(true);
  });

  it("a tool-result-only user message does not answer the question", async () => {
    const root = root0();
    epic(root, "billing", { name: "bill-mgr", sid: SID_A });
    const toolResult: ManagerMessage = {
      type: "user",
      uuid: "u2",
      message: { content: [{ type: "tool_result", tool_use_id: "t1", content: "ok" }] },
    };
    const t = transcripts({ [SID_A]: [question("a1"), toolResult] });
    const s = await snap({ herdr: herdrWith([pane({ cwd: root, sessionId: SID_A })]), readMessages: t.read });
    expect(s.avatars[0].needsYou).toBe(true);
  });

  it("a subagent's marked question is not the manager's question", async () => {
    const root = root0();
    epic(root, "billing", { name: "bill-mgr", sid: SID_A });
    const sub: ManagerMessage = { ...question("a1"), parent_tool_use_id: "toolu_1" };
    const t = transcripts({ [SID_A]: [sub] });
    const s = await snap({ herdr: herdrWith([pane({ cwd: root, sessionId: SID_A })]), readMessages: t.read });
    expect(s.avatars[0].needsYou).toBe(false);
  });

  it("an ordinary status message gets the unread dot and no badge", async () => {
    const root = root0();
    epic(root, "billing", { name: "bill-mgr", sid: SID_A });
    const t = transcripts({ [SID_A]: [reply("u1", "go"), asst("a2", "Worker 2 merged.")] });
    const s = await snap({ herdr: herdrWith([pane({ cwd: root, sessionId: SID_A })]), readMessages: t.read });
    expect(s.avatars[0]).toMatchObject({ needsYou: false, unread: true });
  });

  it("a manager that wrote no text has no dot", async () => {
    const root = root0();
    epic(root, "billing", { name: "bill-mgr", sid: SID_A });
    const t = transcripts({ [SID_A]: [reply("u1", "go")] });
    const s = await snap({ herdr: herdrWith([pane({ cwd: root, sessionId: SID_A })]), readMessages: t.read });
    expect(s.avatars[0]).toMatchObject({ needsYou: false, unread: false });
  });

  it("the dot clears once the newest message is the one the user saw, and returns on a newer one", async () => {
    const root = root0();
    epic(root, "billing", { name: "bill-mgr", sid: SID_A });
    const key = managerKey(root, "billing");
    const seenFile = path.join(tmp, "seen.json");
    const herdr = herdrWith([pane({ cwd: root, sessionId: SID_A })]);
    const before = transcripts({ [SID_A]: [asst("a1", "Hello.")] });
    expect((await snap({ herdr, readMessages: before.read, seen: readSeen(seenFile) })).avatars[0].unread).toBe(true);

    markSeen(seenFile, key, new Date(), "a1");
    const cleared = await snap({ herdr, readMessages: before.read, seen: readSeen(seenFile) });
    expect(cleared.avatars[0].unread).toBe(false);

    const after = transcripts({ [SID_A]: [asst("a1", "Hello."), asst("a2", "Newer.")] });
    const back = await snap({ herdr, readMessages: after.read, seen: readSeen(seenFile) });
    expect(back.avatars[0].unread).toBe(true);
  });
});

describe("transcriptFacts and isUserReply (267)", () => {
  it("reads an open question, then its answer, from the message order", () => {
    expect(transcriptFacts([question("a1")]).openQuestion).toBe(true);
    expect(transcriptFacts([question("a1"), reply("u1", "yes")]).openQuestion).toBe(false);
    expect(transcriptFacts([question("a1"), reply("u1", "yes"), question("a2")]).openQuestion).toBe(true);
  });

  it("names the newest manager text message by its uuid, or null when there is none", () => {
    expect(transcriptFacts([asst("a1", "x"), asst("a2", "y"), reply("u1", "z")]).lastMessageId).toBe("a2");
    expect(transcriptFacts([reply("u1", "z")]).lastMessageId).toBeNull();
  });

  it("accepts typed text and rejects tags, channel lines and empty text", () => {
    expect(isUserReply(reply("u", "ship it"))).toBe(true);
    expect(isUserReply(reply("u", '<channel source="epic">x</channel>'))).toBe(false);
    expect(isUserReply(reply("u", "   "))).toBe(false);
    expect(isUserReply(reply("u", "[manager message] hi"))).toBe(false);
  });
});

describe("markSeen and the seen record (267)", () => {
  it("round-trips the record through the seen file", () => {
    const file = path.join(tmp, "seen.json");
    const at = new Date("2026-12-18T10:00:00.000Z");
    const written = markSeen(file, "/a#billing", at, "a9");
    expect(written).toEqual({ "/a#billing": { at: at.toISOString(), lastMessageId: "a9" } });
    expect(readSeen(file)).toEqual(written);
  });

  it("keeps the other keys when a second manager is marked", () => {
    const file = path.join(tmp, "seen.json");
    markSeen(file, "/a#one", new Date(), "x1");
    const both = markSeen(file, "/a#two", new Date(), null);
    expect(Object.keys(both).sort()).toEqual(["/a#one", "/a#two"]);
    expect(readSeen(file)["/a#one"].lastMessageId).toBe("x1");
  });

  it("creates a missing folder and leaves only the file behind (atomic write)", () => {
    const file = path.join(tmp, "user-data", "nested", "seen.json");
    markSeen(file, "/a#billing", new Date(), null);
    expect(fs.readdirSync(path.dirname(file))).toEqual(["seen.json"]);
  });

  it("reads a missing, unreadable or malformed file as empty", () => {
    expect(readSeen(path.join(tmp, "absent.json"))).toEqual({});
    const bad = path.join(tmp, "bad.json");
    fs.writeFileSync(bad, "{ not json");
    expect(readSeen(bad)).toEqual({});
    fs.writeFileSync(bad, JSON.stringify([1, 2]));
    expect(readSeen(bad)).toEqual({});
  });

  it("drops a malformed entry and keeps a well-formed one", () => {
    const file = path.join(tmp, "seen.json");
    fs.writeFileSync(
      file,
      JSON.stringify({
        "/a#ok": { at: "2026-01-01T00:00:00.000Z", lastMessageId: 7 },
        "/a#no-at": { lastMessageId: "x" },
        "/a#str": "y",
      })
    );
    expect(readSeen(file)).toEqual({ "/a#ok": { at: "2026-01-01T00:00:00.000Z", lastMessageId: null } });
  });
});

describe("herdr unavailable (267)", () => {
  it("answers unavailable with no avatars and still lists the open project's closed managers", async () => {
    const root = project("alpha");
    tasks(root, { "001-billing.md": { status: "ready", epic: "billing" } });
    epic(root, "billing", { name: "bill-mgr", sid: SID_A });
    const s = await snap({ herdr: herdrWith(null), openProjectRoot: root });
    expect(s.herdr).toBe("unavailable");
    expect(s.avatars).toEqual([]);
    expect(s.notRunning.map((m) => m.slug)).toEqual(["billing"]);
  });

  it("a herdr that throws reads as unavailable and does not throw", async () => {
    const root = project("alpha");
    const s = await snap({ herdr: herdrWith(new Error("spawn herdr ENOENT")), openProjectRoot: root });
    expect(s).toMatchObject({ herdr: "unavailable", avatars: [], notRunning: [] });
  });

  it("herdr answering with no panes is ok and empty, not unavailable", async () => {
    const s = await snap({ herdr: herdrWith([]) });
    expect(s).toMatchObject({ herdr: "ok", avatars: [], notRunning: [] });
  });
});

describe("the Not running group (267)", () => {
  it("lists unfinished, not-live, avatar-less epics of the open project only", async () => {
    const open = project("open");
    const other = project("other");
    epic(open, "billing", { name: "bill-mgr" }); // unfinished, no manager session
    epic(open, "finished", { name: "fin-mgr" }); // only done tasks
    epic(open, "live", { name: "live-mgr" }); // live session outside herdr
    epic(open, "avatared", { name: "av-mgr", sid: SID_A }); // a pane stands for it
    epic(open, "nomgr"); // unfinished, no manager recorded at all
    epic(other, "elsewhere", { name: "el-mgr" }); // another project's epic
    tasks(open, {
      "001-billing.md": { status: "ready", epic: "billing" },
      "002-finished.md": { status: "done", epic: "finished" },
      "003-live.md": { status: "ready", epic: "live" },
      "004-avatared.md": { status: "blocked", epic: "avatared" },
      "005-nomgr.md": { status: "ready", epic: "nomgr" },
    });
    tasks(other, { "001-elsewhere.md": { status: "ready", epic: "elsewhere" } });
    liveSession(open, SID_C, "live-mgr");

    const herdr = herdrWith([pane({ cwd: open, sessionId: SID_A, title: "av-mgr" })]);
    const s = await snap({ herdr, openProjectRoot: open });
    expect(s.avatars.map((a) => a.slug)).toEqual(["avatared"]);
    expect(s.notRunning.map((m) => [m.slug, m.manager, m.openTasks])).toEqual([
      ["billing", "bill-mgr", 1],
      ["nomgr", null, 1],
    ]);
    expect(s.notRunning[0]).toMatchObject({ key: managerKey(open, "billing"), projectRoot: open, initials: "BI" });
  });

  it("is empty when no project is open, and does not depend on herdr", async () => {
    const open = project("open");
    epic(open, "billing", { name: "bill-mgr" });
    tasks(open, { "001-billing.md": { status: "ready", epic: "billing" } });
    expect((await snap({ herdr: herdrWith([]), openProjectRoot: null })).notRunning).toEqual([]);
    const withHerdr = (await snap({ herdr: herdrWith(null), openProjectRoot: open })).notRunning.map((m) => m.slug);
    const withPanes = (await snap({ herdr: herdrWith([]), openProjectRoot: open })).notRunning.map((m) => m.slug);
    expect(withHerdr).toEqual(["billing"]);
    expect(withPanes).toEqual(["billing"]);
  });

  it("a manager with a live session outside herdr is never offered as a second session", async () => {
    const open = project("open");
    epic(open, "billing", { name: "bill-mgr", sid: SID_A });
    tasks(open, { "001-billing.md": { status: "ready", epic: "billing" } });
    liveSession(open, SID_B, "bill-mgr");
    const s = await snap({ herdr: herdrWith(null), openProjectRoot: open });
    expect(s.notRunning).toEqual([]);
  });
});

describe("the transcript throttle (267, q002)", () => {
  function oneManager() {
    const root = project("alpha");
    epic(root, "billing", { name: "bill-mgr", sid: SID_A });
    return root;
  }

  it("re-reads a transcript only when the pane's state or title changes, or after 30 s", async () => {
    const root = oneManager();
    const cache: TranscriptCache = new Map();
    const t = transcripts({ [SID_A]: [asst("a1", "hi")] });
    const at = (ms: number, p: Partial<HerdrPane> = {}) =>
      snap({
        herdr: herdrWith([
          pane({ paneId: "w1:pt", cwd: root, sessionId: SID_A, agentStatus: "working", title: "bill-mgr", ...p }),
        ]),
        readMessages: t.read,
        transcripts: cache,
        now: 1_000_000 + ms,
      });

    await at(0);
    expect(t.calls).toHaveLength(1);
    await at(5_000); // same session, status and title, young cache
    expect(t.calls).toHaveLength(1);
    await at(6_000, { agentStatus: "idle" }); // state changed
    expect(t.calls).toHaveLength(2);
    await at(7_000, { title: "renamed" }); // title changed
    expect(t.calls).toHaveLength(3);
    await at(7_000 + TRANSCRIPT_MAX_AGE_MS - 1, { title: "renamed" }); // just under 30 s since the last read
    expect(t.calls).toHaveLength(3);
    await at(7_000 + TRANSCRIPT_MAX_AGE_MS, { title: "renamed" }); // 30 s old: read again
    expect(t.calls).toHaveLength(4);
  });

  it("drops a cache entry once its manager has no avatar", async () => {
    const root = oneManager();
    const cache: TranscriptCache = new Map();
    const t = transcripts({ [SID_A]: [asst("a1", "hi")] });
    await snap({ herdr: herdrWith([pane({ cwd: root, sessionId: SID_A })]), readMessages: t.read, transcripts: cache });
    expect(cache.has(managerKey(root, "billing"))).toBe(true);
    await snap({ herdr: herdrWith([]), readMessages: t.read, transcripts: cache });
    expect(cache.has(managerKey(root, "billing"))).toBe(false);
  });

  it("a transcript that throws reads as empty, not as an error", async () => {
    const root = oneManager();
    const boom: ReadMessages = async () => {
      throw new Error("sdk unavailable");
    };
    const s = await snap({ herdr: herdrWith([pane({ cwd: root, sessionId: SID_A })]), readMessages: boom });
    expect(s.avatars[0]).toMatchObject({ needsYou: false, unread: false });
  });

  it("tries the pane's folder first and falls back to the main checkout when that is empty", async () => {
    const root = oneManager();
    const deep = path.join(root, "src");
    fs.mkdirSync(deep, { recursive: true });
    const read: ReadMessages = async (_sid, dir) => (dir === root ? [asst("a1", "found")] : []);
    const calls: string[] = [];
    const spy: ReadMessages = async (sid, dir) => {
      calls.push(dir);
      return read(sid, dir);
    };
    const s = await snap({ herdr: herdrWith([pane({ cwd: deep, sessionId: SID_A })]), readMessages: spy });
    expect(calls).toEqual([deep, root]);
    expect(s.avatars[0].unread).toBe(true);
  });
});

describe("startLine: the copied start command (267)", () => {
  it("resumes the recorded session when one is recorded", () => {
    const root = project("alpha");
    epic(root, "billing", { name: "bill-mgr", sid: SID_A });
    const r = startLine(root, "billing", Date.now(), homeWith(null));
    expect(r).toEqual({ ok: true, line: `cd '${root}' && claude --resume '${SID_A}' --autocompact 140k`, notices: [] });
  });

  it("starts a fresh /maestro-manager session when none is recorded, named after the manager", () => {
    const root = project("alpha");
    epic(root, "billing", { name: "bill-mgr" });
    const r = startLine(root, "billing", Date.now(), homeWith(null));
    expect(r).toEqual({
      ok: true,
      line: `cd '${root}' && claude -n 'bill-mgr' --autocompact 140k '/maestro-manager billing'`,
      notices: [],
    });
  });

  it("starts a fresh session with no name when the epic has no manager", () => {
    const root = project("alpha");
    epic(root, "billing");
    const r = startLine(root, "billing", Date.now(), homeWith(null));
    expect(r).toEqual({
      ok: true,
      line: `cd '${root}' && claude --autocompact 140k '/maestro-manager billing'`,
      notices: [],
    });
  });

  it("quotes a launch folder with a space and an apostrophe", () => {
    const root = project("my project's");
    epic(root, "billing");
    const r = startLine(root, "billing", Date.now(), homeWith(null));
    const quoted = "'" + root.replace(/'/g, "'\\''") + "'";
    expect(r.ok && r.line.startsWith(`cd ${quoted} && `)).toBe(true);
    expect(shellQuoteAlways(root)).toBe(quoted);
  });

  it("with manager_channels on and the plugin installed, carries the channel flag last and notes the dialog", () => {
    const root = project("alpha");
    writeConfig(root, cfg(true));
    epic(root, "billing", { name: "bill-mgr", sid: SID_A });
    const r = startLine(root, "billing", Date.now(), homeWith("maestro"));
    expect(r).toEqual({
      ok: true,
      line: `cd '${root}' && claude --resume '${SID_A}' --autocompact 140k --dangerously-load-development-channels plugin:maestro@maestro`,
      notices: [CHANNEL_DIALOG_NOTICE],
    });
  });

  it("with manager_channels off, carries no channel flag", () => {
    const root = project("alpha");
    writeConfig(root, cfg(false));
    epic(root, "billing", { name: "bill-mgr" });
    const r = startLine(root, "billing", Date.now(), homeWith("maestro"));
    expect(r).toEqual({
      ok: true,
      line: `cd '${root}' && claude -n 'bill-mgr' --autocompact 140k '/maestro-manager billing'`,
      notices: [],
    });
  });

  it("with manager_channels on but no single marketplace, copies without the flag and says why", () => {
    const root = project("alpha");
    writeConfig(root, cfg(true));
    epic(root, "billing");
    const r = startLine(root, "billing", Date.now(), homeWith(null));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.line).not.toContain("--dangerously-load-development-channels");
    expect(r.notices).toHaveLength(1);
    expect(r.notices[0]).toContain("Copied without the channel flag");
    expect(r.notices[0]).toContain("not installed from a single marketplace");
  });

  it("says a manager reported the channel blocked, when one did", () => {
    const root = project("alpha");
    writeConfig(root, cfg(true));
    epic(root, "billing", { name: "bill-mgr", sid: SID_A });
    recordChannelsBlocked(root, "billing", "bill-mgr", "2026-12-17T09:00:00.000Z");
    const r = startLine(root, "billing", Date.now(), homeWith("maestro"));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.notices.some((n) => n.includes("reported the channel as blocked") && n.includes("2026-12-17"))).toBe(true);
    expect(r.notices).toContain(CHANNEL_DIALOG_NOTICE);
  });

  it("a live manager gives nothing to copy, and says it is already running", () => {
    const root = project("alpha");
    epic(root, "billing", { name: "bill-mgr", sid: SID_A });
    liveSession(root, SID_B, "bill-mgr");
    const r = startLine(root, "billing", Date.now(), homeWith(null));
    expect(r.ok).toBe(false);
    expect(r).toMatchObject({ reason: "live" });
    expect(r).not.toHaveProperty("line");
    expect((r as { message: string }).message).toContain("already running");
  });

  it("an epic that does not exist gives an error and nothing to copy", () => {
    const root = project("alpha");
    const r = startLine(root, "ghost", Date.now(), homeWith(null));
    expect(r).toMatchObject({ ok: false, reason: "error" });
    expect(r).not.toHaveProperty("line");
  });

  it("reads the live state at click time: a manager started after the list was drawn is refused", async () => {
    const root = project("alpha");
    epic(root, "billing", { name: "bill-mgr" });
    tasks(root, { "001-billing.md": { status: "ready", epic: "billing" } });
    const drawn = await snap({ herdr: herdrWith(null), openProjectRoot: root });
    expect(drawn.notRunning.map((m) => m.slug)).toEqual(["billing"]);
    liveSession(root, SID_B, "bill-mgr");
    expect(startLine(root, "billing", Date.now(), homeWith(null))).toMatchObject({ ok: false, reason: "live" });
  });

  it("reads the channel setting at click time: a setting changed after the list was drawn counts", () => {
    const root = project("alpha");
    epic(root, "billing", { name: "bill-mgr", sid: SID_A });
    const home = homeWith("maestro");
    expect(startLine(root, "billing", Date.now(), home)).toMatchObject({ ok: true, notices: [] });
    writeConfig(root, cfg(true));
    expect(startLine(root, "billing", Date.now(), home)).toMatchObject({ ok: true, notices: [CHANNEL_DIALOG_NOTICE] });
  });
});

// ── 268: the manager page ──────────────────────────────────────────────────────────────────────────

/** A fake herdr that records the actions the page takes; `screen` is what `agent read` answers. */
function recordingHerdr(panes: HerdrPane[] | null, screen: string | null = IDLE_WITH_A_NUMBERED_QUESTION) {
  const calls: string[][] = [];
  const port: HerdrPort = {
    listPanes: async () => panes,
    readPane: async (id) => {
      calls.push(["read", id]);
      return screen;
    },
    promptAgent: async (id, text) => {
      calls.push(["prompt", id, text]);
      return { ok: true };
    },
    sendKeys: async () => ({ ok: false, error: "unused" }),
    focusPane: async (id) => {
      calls.push(["focus", id]);
      return { ok: true };
    },
  };
  return { port, calls };
}

/** `436`: the calls that type or focus, without the screen reads the menu check now makes before typing. */
const typedCalls = (calls: string[][]) => calls.filter((c) => c[0] !== "read");

describe("a reply starting with < answers the open question (268)", () => {
  it("clears the needs-you badge", async () => {
    const root = project("alpha");
    epic(root, "billing", { name: "bill-mgr", sid: SID_A });
    const t = transcripts({ [SID_A]: [question("a1"), reply("u2", "<- the first one")] });
    const s = await snap({ herdr: herdrWith([pane({ cwd: root, sessionId: SID_A })]), readMessages: t.read });
    expect(s.avatars[0].needsYou).toBe(false);
  });

  it("still tells a harness block (a tag the text also closes) from a reply", () => {
    for (const text of ["<3 yes", "< 2", "<option 2>", "<2>"]) expect(isUserReply(reply("u", text))).toBe(true);
    for (const text of [
      '<channel source="epic" kind="report">x</channel>',
      "<command-message>maestro</command-message>\n<command-name>/maestro</command-name>",
      "<local-command-stdout>ok</local-command-stdout>",
      "<system-reminder>\nnote\n</system-reminder>",
    ])
      expect(isUserReply(reply("u", text))).toBe(false);
  });
});

describe("the reply rule (268, 414)", () => {
  it("a waiting or working manager takes a reply; blocked and not live are refused", () => {
    expect(replyRefusal("waiting")).toBeNull();
    expect(replyRefusal("working")).toBeNull();
    expect(replyRefusal("blocked")).toEqual({
      reason: "blocked",
      message: "The manager is blocked on a prompt in herdr. Nothing was sent: answer this in herdr.",
    });
    expect(replyRefusal(null)).toEqual({
      reason: "not-live",
      message: "This manager is not running in herdr. Nothing was sent.",
    });
  });

  it("refuses while blocked and types nothing", async () => {
    const root = project("alpha");
    epic(root, "billing", { name: "bill-mgr", sid: SID_A });
    const h = recordingHerdr([pane({ cwd: root, sessionId: SID_A, agentStatus: "blocked" })]);
    const r = await replyToManager(managerKey(root, "billing"), "2", h.port);
    expect(r).toMatchObject({ ok: false, reason: "blocked", message: expect.stringContaining("Nothing was sent") });
    expect(h.calls).toEqual([]);
  });

  it.each([
    ["idle", "waiting"],
    ["done", "waiting"],
    ["working", "working"],
  ])("sends the text verbatim, exactly once, while %s", async (status, state) => {
    const root = project("alpha");
    epic(root, "billing", { name: "bill-mgr", sid: SID_A });
    const p = pane({ cwd: root, sessionId: SID_A, agentStatus: status });
    const h = recordingHerdr([p]);
    const text = "  <2> ship it\n'quoted' $HOME ";
    const now = () => new Date("2026-12-27T10:00:00.000Z");
    expect(await replyToManager(managerKey(root, "billing"), text, h.port, now)).toEqual({
      ok: true,
      state,
      sentAt: "2026-12-27T10:00:00.000Z",
    });
    expect(typedCalls(h.calls)).toEqual([["prompt", p.paneId, text]]);
  });

  it.each(["idle", "working"])(
    "judges the state again at send time: a page loaded while %s, then herdr turns blocked, types nothing",
    async (status) => {
      const root = project("alpha");
      epic(root, "billing", { name: "bill-mgr", sid: SID_A });
      const p = pane({ cwd: root, sessionId: SID_A, agentStatus: status });
      const h = recordingHerdr([p]);
      const key = managerKey(root, "billing");
      const page = await loadManagerPage(key, { herdr: h.port, readMessages: none });
      expect(page.ok && page.page.canReply).toBe(true);
      p.agentStatus = "blocked";
      expect(await replyToManager(key, "go on", h.port)).toMatchObject({ ok: false, reason: "blocked" });
      expect(h.calls.filter((c) => c[0] === "prompt")).toEqual([]);
    }
  );

  it("a page loaded while working, then the pane gone from herdr, is refused not-live", async () => {
    const root = project("alpha");
    epic(root, "billing", { name: "bill-mgr", sid: SID_A });
    const panes = [pane({ cwd: root, sessionId: SID_A, agentStatus: "working" })];
    const h = recordingHerdr(panes);
    const key = managerKey(root, "billing");
    expect((await loadManagerPage(key, { herdr: h.port, readMessages: none })).ok).toBe(true);
    panes.length = 0;
    expect(await replyToManager(key, "go on", h.port)).toMatchObject({ ok: false, reason: "not-live" });
    expect(typedCalls(h.calls)).toEqual([]);
  });

  it("says herdr's own refusal is failed", async () => {
    const root = project("alpha");
    epic(root, "billing", { name: "bill-mgr", sid: SID_A });
    const h = recordingHerdr([pane({ cwd: root, sessionId: SID_A, agentStatus: "working" })]);
    h.port.promptAgent = async () => ({ ok: false, error: "agent is busy" });
    expect(await replyToManager(managerKey(root, "billing"), "x", h.port)).toEqual({
      ok: false,
      reason: "failed",
      message: "herdr did not send the reply: agent is busy",
    });
  });

  it("refuses a blank reply, a manager not in herdr and an unknown key, typing nothing", async () => {
    const root = project("alpha");
    epic(root, "billing", { name: "bill-mgr", sid: SID_A });
    const h = recordingHerdr([]);
    expect(await replyToManager(managerKey(root, "billing"), "  ", h.port)).toMatchObject({ reason: "empty" });
    expect(await replyToManager(managerKey(root, "billing"), "2", h.port)).toMatchObject({ reason: "not-live" });
    expect(await replyToManager(managerKey(root, "nope"), "2", h.port)).toMatchObject({ reason: "unknown" });
    expect(typedCalls(h.calls)).toEqual([]);
  });
});

describe("picking the pinned question's option (414)", () => {
  const Q = MANAGER_QUESTION_MARKER;
  const options = (uuid: string) => asst(uuid, `${Q}\nShip 12?\n1. Yes, merge it\n2. No, wait\nAnswer with a number.`);

  it("only a waiting manager takes a pick", () => {
    expect(pickRefusal("waiting", "idle")).toBeNull();
    expect(pickRefusal("waiting", "done")).toBeNull();
    expect(pickRefusal("working", "working")).toEqual({
      reason: "working",
      message: "The manager is working. Nothing was sent: pick an option once it has finished its turn.",
    });
    expect(pickRefusal("blocked", "blocked")).toEqual(replyRefusal("blocked"));
    expect(pickRefusal(null, null)).toEqual(replyRefusal(null));
  });

  it("types the option's reply verbatim, once, while the manager waits", async () => {
    const root = project("alpha");
    epic(root, "billing", { name: "bill-mgr", sid: SID_A });
    const p = pane({ cwd: root, sessionId: SID_A });
    const h = recordingHerdr([p]);
    const t = transcripts({ [SID_A]: [options("a1")] });
    const now = () => new Date("2026-12-27T10:00:00.000Z");
    const r = await pickManagerOption(
      managerKey(root, "billing"),
      "a1",
      2,
      { herdr: h.port, readMessages: t.read },
      now
    );
    expect(r).toEqual({ ok: true, reply: "2. No, wait", sentAt: "2026-12-27T10:00:00.000Z" });
    expect(typedCalls(h.calls)).toEqual([["prompt", p.paneId, "2. No, wait"]]);
  });

  it.each([
    ["working", "working"],
    ["blocked", "blocked"],
  ])("refuses a pick while %s and types nothing", async (status, reason) => {
    const root = project("alpha");
    epic(root, "billing", { name: "bill-mgr", sid: SID_A });
    const h = recordingHerdr([pane({ cwd: root, sessionId: SID_A, agentStatus: status })]);
    const t = transcripts({ [SID_A]: [options("a1")] });
    const r = await pickManagerOption(managerKey(root, "billing"), "a1", 1, { herdr: h.port, readMessages: t.read });
    expect(r).toMatchObject({ ok: false, reason });
    expect(typedCalls(h.calls)).toEqual([]);
  });

  it("refuses a pick from a page loaded while waiting once herdr says working, typing nothing", async () => {
    const root = project("alpha");
    epic(root, "billing", { name: "bill-mgr", sid: SID_A });
    const p = pane({ cwd: root, sessionId: SID_A });
    const h = recordingHerdr([p]);
    const t = transcripts({ [SID_A]: [options("a1")] });
    const key = managerKey(root, "billing");
    const page = await loadManagerPage(key, { herdr: h.port, readMessages: t.read });
    expect(page.ok && page.page.canPickOption).toBe(true);
    p.agentStatus = "working";
    const r = await pickManagerOption(key, "a1", 1, { herdr: h.port, readMessages: t.read });
    expect(r).toMatchObject({ ok: false, reason: "working" });
    expect(typedCalls(h.calls)).toEqual([]);
  });

  it.each([
    ["working", "working"],
    ["blocked", "blocked"],
  ])("refuses a pick when herdr turns %s during the transcript read, typing nothing", async (status, reason) => {
    const root = project("alpha");
    epic(root, "billing", { name: "bill-mgr", sid: SID_A });
    const p = pane({ cwd: root, sessionId: SID_A });
    const h = recordingHerdr([p]);
    const readMessages: ReadMessages = async () => {
      p.agentStatus = status; // the manager starts its turn while main reads the transcript
      return [options("a1")];
    };
    const r = await pickManagerOption(managerKey(root, "billing"), "a1", 1, { herdr: h.port, readMessages });
    expect(r).toMatchObject({ ok: false, reason });
    expect(typedCalls(h.calls)).toEqual([]);
  });

  it("refuses a pick when the pane leaves herdr or is replaced during the transcript read, typing nothing", async () => {
    const root = project("alpha");
    epic(root, "billing", { name: "bill-mgr", sid: SID_A });
    const panes = [pane({ cwd: root, sessionId: SID_A })];
    const h = recordingHerdr(panes);
    const key = managerKey(root, "billing");
    const gone: ReadMessages = async () => {
      panes.length = 0;
      return [options("a1")];
    };
    expect(await pickManagerOption(key, "a1", 1, { herdr: h.port, readMessages: gone })).toMatchObject({
      ok: false,
      reason: "not-live",
    });
    panes.push(pane({ cwd: root, sessionId: SID_A }));
    const replaced: ReadMessages = async () => {
      panes[0] = pane({ cwd: root, sessionId: SID_A });
      return [options("a1")];
    };
    expect(await pickManagerOption(key, "a1", 1, { herdr: h.port, readMessages: replaced })).toMatchObject({
      ok: false,
      reason: "changed",
    });
    expect(typedCalls(h.calls)).toEqual([]);
  });

  it("refuses a pick when the same pane id runs a different session during the transcript read, typing nothing", async () => {
    const root = project("alpha");
    epic(root, "billing", { name: "bill-mgr", sid: SID_A });
    const panes = [pane({ cwd: root, sessionId: SID_A, title: "bill-mgr" })];
    const h = recordingHerdr(panes);
    const key = managerKey(root, "billing");
    const swapped: ReadMessages = async () => {
      panes[0] = { ...panes[0], sessionId: SID_B };
      return [options("a1")];
    };
    expect(await pickManagerOption(key, "a1", 1, { herdr: h.port, readMessages: swapped })).toMatchObject({
      ok: false,
      reason: "changed",
    });
    expect(typedCalls(h.calls)).toEqual([]);
  });

  it("a pick from a page loaded while waiting, once herdr says blocked, types nothing", async () => {
    const root = project("alpha");
    epic(root, "billing", { name: "bill-mgr", sid: SID_A });
    const p = pane({ cwd: root, sessionId: SID_A });
    const h = recordingHerdr([p]);
    const t = transcripts({ [SID_A]: [options("a1")] });
    const key = managerKey(root, "billing");
    expect((await loadManagerPage(key, { herdr: h.port, readMessages: t.read })).ok).toBe(true);
    p.agentStatus = "blocked";
    expect(await pickManagerOption(key, "a1", 2, { herdr: h.port, readMessages: t.read })).toMatchObject({
      ok: false,
      reason: "blocked",
    });
    expect(typedCalls(h.calls)).toEqual([]);
  });

  it("a pick from a page loaded while waiting, then the pane gone from herdr, is refused not-live", async () => {
    const root = project("alpha");
    epic(root, "billing", { name: "bill-mgr", sid: SID_A });
    const panes = [pane({ cwd: root, sessionId: SID_A })];
    const h = recordingHerdr(panes);
    const t = transcripts({ [SID_A]: [options("a1")] });
    const key = managerKey(root, "billing");
    expect((await loadManagerPage(key, { herdr: h.port, readMessages: t.read })).ok).toBe(true);
    panes.length = 0;
    expect(await pickManagerOption(key, "a1", 1, { herdr: h.port, readMessages: t.read })).toMatchObject({
      ok: false,
      reason: "not-live",
    });
    expect(h.calls).toEqual([]);
  });

  it("refuses a stale question id, a missing option, an answered question, not live and an unknown key", async () => {
    const root = project("alpha");
    epic(root, "billing", { name: "bill-mgr", sid: SID_A });
    const h = recordingHerdr([pane({ cwd: root, sessionId: SID_A })]);
    const key = managerKey(root, "billing");
    const open = {
      herdr: h.port,
      readMessages: transcripts({ [SID_A]: [options("a1"), reply("u2"), options("a3")] }).read,
    };
    expect(await pickManagerOption(key, "a1", 1, open)).toMatchObject({ ok: false, reason: "changed" });
    expect(await pickManagerOption(key, "a3", 3, open)).toMatchObject({ ok: false, reason: "changed" });
    expect(await pickManagerOption(key, "a3", "1", open)).toMatchObject({ ok: false, reason: "changed" });
    const answered = {
      herdr: h.port,
      readMessages: transcripts({ [SID_A]: [options("a1"), reply("u2", "yes")] }).read,
    };
    expect(await pickManagerOption(key, "a1", 1, answered)).toMatchObject({ ok: false, reason: "changed" });
    const gone = { herdr: recordingHerdr([]).port, readMessages: open.readMessages };
    expect(await pickManagerOption(key, "a3", 1, gone)).toMatchObject({ ok: false, reason: "not-live" });
    expect(await pickManagerOption(managerKey(root, "nope"), "a3", 1, open)).toMatchObject({ reason: "unknown" });
    expect(h.calls).toEqual([]);
  });

  it.each([
    ["idle", true, null, true, null],
    [
      "working",
      true,
      null,
      false,
      "The manager is working. Nothing was sent: pick an option once it has finished its turn.",
    ],
    [
      "blocked",
      false,
      "The manager is blocked on a prompt in herdr. Nothing was sent: answer this in herdr.",
      false,
      "The manager is blocked on a prompt in herdr. Nothing was sent: answer this in herdr.",
    ],
  ])("the page's send and pick conditions while %s", async (status, canReply, replyWhy, canPick, pickWhy) => {
    const root = project("alpha");
    epic(root, "billing", { name: "bill-mgr", sid: SID_A });
    const h = recordingHerdr([pane({ cwd: root, sessionId: SID_A, agentStatus: status })]);
    const r = await loadManagerPage(managerKey(root, "billing"), { herdr: h.port, readMessages: none });
    expect(r.ok && r.page).toMatchObject({
      canReply,
      replyBlockedReason: replyWhy,
      canPickOption: canPick,
      pickBlockedReason: pickWhy,
    });
  });

  it("a manager not in herdr can neither send nor pick", async () => {
    const root = project("alpha");
    epic(root, "billing", { name: "bill-mgr", sid: SID_A });
    const r = await loadManagerPage(managerKey(root, "billing"), {
      herdr: recordingHerdr([]).port,
      readMessages: none,
    });
    const notLive = "This manager is not running in herdr. Nothing was sent.";
    expect(r.ok && r.page).toMatchObject({
      canReply: false,
      replyBlockedReason: notLive,
      canPickOption: false,
      pickBlockedReason: notLive,
    });
  });
});

describe("a message sent mid-turn, as the transcript reader returns it (414)", () => {
  // Recorded shapes (notes/414-mid-turn-transcript.md): while queued, the .jsonl holds only a
  // queue-operation line, and an absorbed message becomes a queued_command attachment. The SDK reader
  // returns neither, so the page sees no row for it. Once dequeued and submitted, it is an ordinary user
  // message with the SDK's timestamp.
  const sentText = "also check the 13 branch";
  const userAt = (uuid: string, text: string, timestamp: string): ManagerMessage => ({
    type: "user",
    uuid,
    timestamp,
    message: { role: "user", content: text },
  });

  async function entriesFor(msgs: ManagerMessage[]) {
    const root = project("alpha");
    epic(root, "billing", { name: "bill-mgr", sid: SID_A });
    const h = recordingHerdr([pane({ cwd: root, sessionId: SID_A, agentStatus: "working" })]);
    const t = transcripts({ [SID_A]: msgs });
    const r = await loadManagerPage(managerKey(root, "billing"), { herdr: h.port, readMessages: t.read });
    if (!r.ok) throw new Error(r.message);
    return r.page.entries;
  }

  it("before it is read (queued or absorbed): no row for it, so nothing claims it was read", async () => {
    const before = [asst("a1", "Merging 12 now.")];
    const entries = await entriesFor(before);
    expect(entries).toEqual([{ kind: "manager", id: "a1", text: "Merging 12 now.", question: false }]);
    expect(entries.some((e) => e.kind === "user")).toBe(false);
  });

  it("after it is submitted as the next prompt: one user row, with the transcript's time", async () => {
    const entries = await entriesFor([
      asst("a1", "Merging 12 now."),
      userAt("u2", sentText, "2026-12-27T10:00:03.120Z"),
      asst("a3", "Checked 13."),
    ]);
    expect(entries.filter((e) => e.kind === "user")).toEqual([
      { kind: "user", id: "u2", text: sentText, at: "2026-12-27T10:00:03.120Z" },
    ]);
  });

  it("a user message with no string timestamp has no at", async () => {
    const entries = await entriesFor([{ type: "user", uuid: "u1", timestamp: 7, message: { content: sentText } }]);
    expect(entries).toEqual([{ kind: "user", id: "u1", text: sentText }]);
  });
});

describe("the manager page (268)", () => {
  it("pins the open marked question after the manager handled a report, not the newest message", async () => {
    const root = project("alpha");
    epic(root, "billing", { name: "bill-mgr", sid: SID_A });
    const report: ManagerMessage = {
      type: "user",
      uuid: "u3",
      message: { content: '<channel source="epic" kind="report">r</channel>' },
    };
    const t = transcripts({
      [SID_A]: [
        question("a1", "Ship 12?"),
        reply("u2", "wait"),
        question("a2", "Ship 13?"),
        report,
        asst("a4", "Merged 14."),
      ],
    });
    const h = recordingHerdr([pane({ cwd: root, sessionId: SID_A })]);
    const r = await loadManagerPage(managerKey(root, "billing"), { herdr: h.port, readMessages: t.read });
    if (!r.ok) throw new Error(r.message);
    expect(r.page.pinnedQuestion).toEqual({
      id: "a2",
      text: `${MANAGER_QUESTION_MARKER}\nShip 13?`,
      options: [],
      displayText: `${MANAGER_QUESTION_MARKER}\nShip 13?`,
    });
    expect(r.page.entries.map((e) => e.kind)).toEqual(["manager", "user", "manager", "input", "manager"]);
    expect(r.page).toMatchObject({ live: true, state: "waiting", canReply: true, screen: null });
  });

  it("drops the pin once the user replies", async () => {
    const root = project("alpha");
    epic(root, "billing", { name: "bill-mgr", sid: SID_A });
    const t = transcripts({ [SID_A]: [question("a1"), reply("u2", "yes")] });
    const h = recordingHerdr([pane({ cwd: root, sessionId: SID_A })]);
    const r = await loadManagerPage(managerKey(root, "billing"), { herdr: h.port, readMessages: t.read });
    expect(r.ok && r.page.pinnedQuestion).toBeNull();
  });

  it("collapses consecutive tool calls into one row and leaves tool results out", async () => {
    const root = project("alpha");
    epic(root, "billing", { name: "bill-mgr", sid: SID_A });
    const use = (uuid: string, name: string, input: object): ManagerMessage => ({
      type: "assistant",
      uuid,
      message: { content: [{ type: "tool_use", id: uuid, name, input }] },
    });
    const result: ManagerMessage = {
      type: "user",
      uuid: "r1",
      message: { content: [{ type: "tool_result", tool_use_id: "t1", content: "ok" }] },
    };
    const t = transcripts({
      [SID_A]: [use("t1", "Bash", { command: "git status\nmore" }), result, use("t2", "Read", { file_path: "/x" })],
    });
    const h = recordingHerdr([pane({ cwd: root, sessionId: SID_A })]);
    const r = await loadManagerPage(managerKey(root, "billing"), { herdr: h.port, readMessages: t.read });
    expect(r.ok && r.page.entries).toEqual([
      {
        kind: "tools",
        id: "t1:tools",
        calls: [
          { name: "Bash", detail: "git status" },
          { name: "Read", detail: "/x" },
        ],
      },
    ]);
  });

  it("shows a blocked manager's screen and refuses the reply box", async () => {
    const root = project("alpha");
    epic(root, "billing", { name: "bill-mgr", sid: SID_A });
    const p = pane({ cwd: root, sessionId: SID_A, agentStatus: "blocked" });
    const h = recordingHerdr([p], "Allow this edit? 1. Yes 2. No");
    const r = await loadManagerPage(managerKey(root, "billing"), { herdr: h.port, readMessages: none });
    expect(r.ok && r.page).toMatchObject({
      state: "blocked",
      canReply: false,
      screen: "Allow this edit? 1. Yes 2. No",
    });
    expect(h.calls).toEqual([["read", p.paneId]]);
  });

  it("'Open in herdr' focuses the manager's pane, and says so when it is not live", async () => {
    const root = project("alpha");
    epic(root, "billing", { name: "bill-mgr", sid: SID_A });
    const p = pane({ cwd: root, sessionId: SID_A });
    const h = recordingHerdr([p]);
    expect(await focusManager(managerKey(root, "billing"), h.port)).toEqual({ ok: true });
    expect(h.calls).toEqual([["focus", p.paneId]]);
    expect(await focusManager(managerKey(root, "billing"), recordingHerdr(null).port)).toMatchObject({
      reason: "not-live",
    });
  });

  it("hints when the project's manager_plain_questions is off, not when it is on", async () => {
    const root = project("alpha");
    epic(root, "billing", { name: "bill-mgr", sid: SID_A });
    const h = recordingHerdr([]);
    const key = managerKey(root, "billing");
    const off = await loadManagerPage(key, { herdr: h.port, readMessages: none });
    expect(off.ok && off.page).toMatchObject({ plainQuestionsOff: true, live: false, canReply: false });
    writeConfig(root, { ...defaultish, manager_plain_questions: true } as never);
    const on = await loadManagerPage(key, { herdr: h.port, readMessages: none });
    expect(on.ok && on.page.plainQuestionsOff).toBe(false);
  });

  it("reads a manager not in herdr from its recorded session, and answers unknown for a key with no epic", async () => {
    const root = project("alpha");
    epic(root, "billing", { name: "bill-mgr", sid: SID_A });
    const t = transcripts({ [SID_A]: [asst("a1", "Hello.")] });
    const r = await loadManagerPage(managerKey(root, "billing"), {
      herdr: recordingHerdr(null).port,
      readMessages: t.read,
    });
    expect(r.ok && r.page).toMatchObject({
      herdr: "unavailable",
      live: false,
      entries: [{ kind: "manager", id: "a1" }],
    });
    expect(
      await loadManagerPage(managerKey(root, "nope"), { herdr: recordingHerdr([]).port, readMessages: none })
    ).toMatchObject({
      ok: false,
      reason: "unknown",
    });
  });
});

// ── 268: the manager page, the edges the page depends on ─────────────────────────────────────────

/** A HerdrPort whose actions answer as given: a refused prompt, a failed focus, a throwing screen read. */
function portWith(
  panes: HerdrPane[] | null | Error,
  over: Partial<HerdrPort> = {}
): { port: HerdrPort; calls: string[][] } {
  const calls: string[][] = [];
  const port: HerdrPort = {
    listPanes: async () => {
      if (panes instanceof Error) throw panes;
      return panes;
    },
    readPane: async (id) => {
      calls.push(["read", id]);
      return IDLE_WITH_A_NUMBERED_QUESTION;
    },
    promptAgent: async (id, text) => {
      calls.push(["prompt", id, text]);
      return { ok: true };
    },
    sendKeys: async () => ({ ok: false, error: "unused" }),
    focusPane: async (id) => {
      calls.push(["focus", id]);
      return { ok: true };
    },
    ...over,
  };
  return { port, calls };
}

describe("the manager page: pin, reply and herdr edges (268)", () => {
  it("pins a question older than the 400-entry cut, and counts the rows it leaves out", async () => {
    const root = project("alpha");
    epic(root, "billing", { name: "bill-mgr", sid: SID_A });
    const rows: ManagerMessage[] = [question("q0", "Old?")];
    for (let i = 1; i <= 450; i++) rows.push(asst(`m${i}`, `line ${i}`));
    const t = transcripts({ [SID_A]: rows });
    const r = await loadManagerPage(managerKey(root, "billing"), {
      herdr: recordingHerdr([pane({ cwd: root, sessionId: SID_A })]).port,
      readMessages: t.read,
    });
    expect(r.ok && r.page).toMatchObject({ entries: expect.any(Array), omittedEntries: 51 });
    expect(r.ok && r.page.entries).toHaveLength(400);
    expect(r.ok && r.page.pinnedQuestion).toEqual({
      id: "q0",
      text: `${MANAGER_QUESTION_MARKER}\nOld?`,
      options: [],
      displayText: `${MANAGER_QUESTION_MARKER}\nOld?`,
    });
  });

  it("does not pin a question from a subagent", async () => {
    const root = project("alpha");
    epic(root, "billing", { name: "bill-mgr", sid: SID_A });
    const sub: ManagerMessage = {
      type: "assistant",
      uuid: "s1",
      parent_tool_use_id: "tool-9",
      message: { content: `${MANAGER_QUESTION_MARKER}\nSub?` },
    };
    const t = transcripts({ [SID_A]: [sub] });
    const r = await loadManagerPage(managerKey(root, "billing"), {
      herdr: recordingHerdr([pane({ cwd: root, sessionId: SID_A })]).port,
      readMessages: t.read,
    });
    expect(r.ok && r.page.pinnedQuestion).toBeNull();
  });

  it("a reply starting with < unpins the question", async () => {
    const root = project("alpha");
    epic(root, "billing", { name: "bill-mgr", sid: SID_A });
    const t = transcripts({ [SID_A]: [question("a1"), reply("u2", "<- the first one")] });
    const r = await loadManagerPage(managerKey(root, "billing"), {
      herdr: recordingHerdr([pane({ cwd: root, sessionId: SID_A })]).port,
      readMessages: t.read,
    });
    expect(r.ok && r.page.pinnedQuestion).toBeNull();
  });

  it("a channel report after an open question keeps both the pin and the needs-you badge", async () => {
    const root = project("alpha");
    epic(root, "billing", { name: "bill-mgr", sid: SID_A });
    const report: ManagerMessage = {
      type: "user",
      uuid: "u3",
      message: { content: '<channel source="epic" kind="report">r</channel>' },
    };
    const t = transcripts({ [SID_A]: [question("a1"), report] });
    const h = herdrWith([pane({ cwd: root, sessionId: SID_A })]);
    const r = await loadManagerPage(managerKey(root, "billing"), {
      herdr: recordingHerdr([pane({ cwd: root, sessionId: SID_A })]).port,
      readMessages: t.read,
    });
    expect(r.ok && r.page.pinnedQuestion?.id).toBe("a1");
    const s = await snap({ herdr: h, readMessages: t.read });
    expect(s.avatars[0].needsYou).toBe(true);
  });

  it.each(["idle", "working"])("never reads the screen of a %s manager", async (status) => {
    const root = project("alpha");
    epic(root, "billing", { name: "bill-mgr", sid: SID_A });
    const h = recordingHerdr([pane({ cwd: root, sessionId: SID_A, agentStatus: status })], "screen");
    const r = await loadManagerPage(managerKey(root, "billing"), { herdr: h.port, readMessages: none });
    expect(r.ok && r.page.screen).toBeNull();
    expect(h.calls.filter((c) => c[0] === "read")).toEqual([]);
  });

  it("a blocked manager whose screen cannot be read still answers, with no screen", async () => {
    const root = project("alpha");
    epic(root, "billing", { name: "bill-mgr", sid: SID_A });
    const p = pane({ cwd: root, sessionId: SID_A, agentStatus: "blocked" });
    const { port } = portWith([p], {
      readPane: async () => {
        throw new Error("herdr went away");
      },
    });
    const r = await loadManagerPage(managerKey(root, "billing"), { herdr: port, readMessages: none });
    expect(r.ok && r.page).toMatchObject({ state: "blocked", screen: null, canReply: false });
  });

  it("herdr's refusal of a prompt is 'failed' with herdr's words, and the send is not reported as sent", async () => {
    const root = project("alpha");
    epic(root, "billing", { name: "bill-mgr", sid: SID_A });
    const p = pane({ cwd: root, sessionId: SID_A, agentStatus: "idle" });
    const { port } = portWith([p], { promptAgent: async () => ({ ok: false, error: "agent is blocked" }) });
    const r = await replyToManager(managerKey(root, "billing"), "2", port);
    expect(r).toMatchObject({ ok: false, reason: "failed" });
    expect(r.ok === false && r.message).toContain("agent is blocked");
  });

  it("a failed focus is 'failed' with herdr's words", async () => {
    const root = project("alpha");
    epic(root, "billing", { name: "bill-mgr", sid: SID_A });
    const p = pane({ cwd: root, sessionId: SID_A });
    const { port } = portWith([p], { focusPane: async () => ({ ok: false, error: "no such pane" }) });
    const r = await focusManager(managerKey(root, "billing"), port);
    expect(r).toMatchObject({ ok: false, reason: "failed" });
    expect(r.ok === false && r.message).toContain("no such pane");
  });

  it("herdr throwing on listPanes reads as unavailable: no live manager, nothing typed or focused", async () => {
    const root = project("alpha");
    epic(root, "billing", { name: "bill-mgr", sid: SID_A });
    const { port, calls } = portWith(new Error("socket closed"));
    const key = managerKey(root, "billing");
    const page = await loadManagerPage(key, { herdr: port, readMessages: none });
    expect(page.ok && page.page).toMatchObject({ herdr: "unavailable", live: false, canReply: false });
    expect(await replyToManager(key, "2", port)).toMatchObject({ ok: false, reason: "not-live" });
    expect(await focusManager(key, port)).toMatchObject({ ok: false, reason: "not-live" });
    expect(calls).toEqual([]);
  });

  it("a corrupt maestro.json reads as plain questions off, so the hint shows", async () => {
    const root = project("alpha");
    epic(root, "billing", { name: "bill-mgr", sid: SID_A });
    fs.mkdirSync(path.join(root, ".claude"), { recursive: true });
    fs.writeFileSync(path.join(root, ".claude", "maestro.json"), "{not json");
    const r = await loadManagerPage(managerKey(root, "billing"), {
      herdr: recordingHerdr([]).port,
      readMessages: none,
    });
    expect(r.ok && r.page.plainQuestionsOff).toBe(true);
  });
});

// ── the marked question's numbered options (362) ────────────────────────────────────────────────

describe("markedQuestionOptions and questionTextWithoutOptions (362)", () => {
  const Q = MANAGER_QUESTION_MARKER;
  it("parses the options of a question in the skill's format, with the reply each pick sends", () => {
    const text = `${Q}\nShip 12?\n1. Yes, merge it\n2. No, wait\nAnswer with a number or in your own words.`;
    expect(markedQuestionOptions(text)).toEqual([
      { number: 1, text: "Yes, merge it", reply: "1. Yes, merge it" },
      { number: 2, text: "No, wait", reply: "2. No, wait" },
    ]);
  });

  it("returns none for a question without a numbered list, and for a single option", () => {
    expect(markedQuestionOptions(`${Q}\nShould I ship 12? Answer yes or no.`)).toEqual([]);
    expect(markedQuestionOptions(`${Q}\nShip?\n1. Only one\nAnswer.`)).toEqual([]);
    expect(markedQuestionOptions("Ship 12?\n1. Yes\n2. No")).toEqual([]);
  });

  it("takes the last list of two or more options when the body has a numbered list before the options", () => {
    const text = `${Q}\nWhich file?\n1. the first body item\n2. the second body item\nNow pick:\n1. Ship\n2. Hold\nAnswer with a number.`;
    expect(markedQuestionOptions(text).map((o) => o.text)).toEqual(["Ship", "Hold"]);
  });

  it("joins a multi-line option's continuation lines with one space", () => {
    const text = `${Q}\nShip?\n1. Ship it now\n   and tell Bob\n2. Hold\n   until Friday\nAnswer below.`;
    expect(markedQuestionOptions(text)).toEqual([
      { number: 1, text: "Ship it now and tell Bob", reply: "1. Ship it now and tell Bob" },
      { number: 2, text: "Hold until Friday", reply: "2. Hold until Friday" },
    ]);
  });

  it("stops the run at a gap in the numbering, and never counts a run that does not start at 1", () => {
    expect(markedQuestionOptions(`${Q}\nQ?\n1. a\n3. c`)).toEqual([]);
    expect(markedQuestionOptions(`${Q}\nQ?\n1. a\n2. b\n4. d`).map((o) => o.number)).toEqual([1, 2]);
    expect(markedQuestionOptions(`${Q}\nQ?\n2. b\n3. c`)).toEqual([]);
  });

  it("ignores a numbered list inside a code fence, and a fence ends a run", () => {
    expect(
      markedQuestionOptions(`${Q}\nQ?\n\`\`\`\n1. not an option\n2. nope\n\`\`\`\n1. Yes\n2. No`).map((o) => o.text)
    ).toEqual(["Yes", "No"]);
    expect(markedQuestionOptions(`${Q}\nQ?\n1. a\n\`\`\`\n2. b\n\`\`\``)).toEqual([]);
  });

  it("reads CRLF line endings and trims the option text", () => {
    const text = `${Q}\r\nQ?\r\n1.   Yes  \r\n2. No\r\nAnswer.`;
    expect(markedQuestionOptions(text)).toEqual([
      { number: 1, text: "Yes", reply: "1. Yes" },
      { number: 2, text: "No", reply: "2. No" },
    ]);
  });

  it("rejects other numbering forms and empty option text", () => {
    expect(markedQuestionOptions(`${Q}\nQ?\n1) Yes\n2) No`)).toEqual([]);
    expect(markedQuestionOptions(`${Q}\nQ?\n1. Yes\n2.`)).toEqual([]);
    expect(markedQuestionOptions(`${Q}\nQ?\n1. Yes\n100. No`)).toEqual([]);
  });

  it("reads up to two-digit numbers in sequence", () => {
    const text = `${Q}\nQ?\n${Array.from({ length: 10 }, (_, i) => `${i + 1}. opt${i + 1}`).join("\n")}`;
    expect(markedQuestionOptions(text).map((o) => o.number)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  });

  it("strips the option lines and keeps the question, the body list and the invitation", () => {
    expect(
      questionTextWithoutOptions(
        `${Q}\nShip 12?\n1. Yes, merge it\n2. No, wait\nAnswer with a number or in your own words.`
      )
    ).toBe(`${Q}\nShip 12?\nAnswer with a number or in your own words.`);
    expect(questionTextWithoutOptions(`${Q}\nWhich?\n1. body a\n2. body b\nNow pick:\n1. Ship\n2. Hold\nAnswer.`)).toBe(
      `${Q}\nWhich?\n1. body a\n2. body b\nNow pick:\nAnswer.`
    );
  });

  it("removes a multi-line option's continuation lines and collapses the blank lines left behind", () => {
    const text = `${Q}\nQ?\n\n1. Ship it\n   now\n\n2. Hold\n\nAnswer.`;
    expect(questionTextWithoutOptions(text)).toBe(`${Q}\nQ?\n\nAnswer.`);
  });

  it("returns the trimmed text unchanged when no options are parsed", () => {
    expect(questionTextWithoutOptions(`  ${Q}\nShould I ship 12? Answer yes or no.  `)).toBe(
      `${Q}\nShould I ship 12? Answer yes or no.`
    );
    expect(questionTextWithoutOptions(`${Q}\nShip?\n1. Only one`)).toBe(`${Q}\nShip?\n1. Only one`);
  });

  it("drops CRLF option lines and keeps the question and invitation", () => {
    expect(questionTextWithoutOptions(`${Q}\r\nQ?\r\n1. Yes\r\n2. No\r\nAnswer.`)).toBe(`${Q}\nQ?\nAnswer.`);
  });
});

describe("the manager page pins the parsed options (362)", () => {
  it("carries the options and the display text of an open question with a numbered list", async () => {
    const root = project("alpha");
    epic(root, "billing", { name: "bill-mgr", sid: SID_A });
    const text = `${MANAGER_QUESTION_MARKER}\nShip 12?\n1. Yes, merge it\n2. No, wait\nAnswer with a number or in your own words.`;
    const t = transcripts({ [SID_A]: [asst("a1", text)] });
    const h = recordingHerdr([pane({ cwd: root, sessionId: SID_A })]);
    const r = await loadManagerPage(managerKey(root, "billing"), { herdr: h.port, readMessages: t.read });
    if (!r.ok) throw new Error(r.message);
    expect(r.page.pinnedQuestion).toEqual({
      id: "a1",
      text,
      options: [
        { number: 1, text: "Yes, merge it", reply: "1. Yes, merge it" },
        { number: 2, text: "No, wait", reply: "2. No, wait" },
      ],
      displayText: `${MANAGER_QUESTION_MARKER}\nShip 12?\nAnswer with a number or in your own words.`,
    });
  });

  it("carries no options and the full text for an open question without a list", async () => {
    const root = project("alpha");
    epic(root, "billing", { name: "bill-mgr", sid: SID_A });
    const t = transcripts({ [SID_A]: [question("a1", "Should I ship 12? Answer yes or no.")] });
    const h = recordingHerdr([pane({ cwd: root, sessionId: SID_A })]);
    const r = await loadManagerPage(managerKey(root, "billing"), { herdr: h.port, readMessages: t.read });
    if (!r.ok) throw new Error(r.message);
    expect(r.page.pinnedQuestion).toMatchObject({
      options: [],
      displayText: `${MANAGER_QUESTION_MARKER}\nShould I ship 12? Answer yes or no.`,
    });
  });
});
