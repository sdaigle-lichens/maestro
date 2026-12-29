// `436` Part A and A2: what closes a marked question, and the open-question memory shared by the badge and the page.
// Menu answers, the interruption line, the compaction summary and the channel entry are the captured samples
// (test/core/fixtures/436-samples.json, words aliased, structure real), turned into the shape the SDK's
// getSessionMessages returns. The older-view reads are modelled on the samples' replay rows (`replay` in
// .claude/maestro-tasks/notes/436-samples.json); their entries are ASSUMED (built here, not captured). The last
// block runs the real SDK reader on a temp transcript (the cause of the older view). Unit only.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { createEpic, setManager } from "../../src/core/epics.js";
import { MANAGER_QUESTION_MARKER } from "../../src/core/manager-question-gate.js";
import { createQuestionMemory } from "../../src/core/manager-question-memory.js";
import { loadManagerPage } from "../../src/core/manager-page.js";
import { readStoredMessages } from "../../src/core/agent-sdk.js";
import {
  closingIndexes,
  isTypedReply,
  isUserReply,
  managerKey,
  menuAnswerKind,
  openQuestionIndex,
  sessionManagerKey,
  snapshotManagers,
  type ManagerMessage,
  type ReadMessages,
} from "../../src/core/managers.js";
import type { HerdrPane, HerdrPort } from "../../src/core/herdr-client.js";
import { IDLE_WITH_A_NUMBERED_QUESTION, SAMPLES, asRead } from "./manager-screens-436.js";

const SID_A = "0b5e1d3a-9c2f-4a77-8d10-0123456789ab";
const SID_B = "1c6f2e4b-0d3a-4b88-9e21-123456789abc";
const Q = MANAGER_QUESTION_MARKER;

// ── fixtures ────────────────────────────────────────────────────────────────────────────────────

const T0 = Date.parse("2026-12-29T14:30:00.000Z");
const at = (s: number) => new Date(T0 + s * 1000).toISOString();

const question = (
  uuid: string,
  s: number | null,
  text = "Ship 12?\n1. Yes, merge it\n2. No, wait"
): ManagerMessage => ({
  type: "assistant",
  uuid,
  message: { content: [{ type: "text", text: `${Q}\n${text}` }] },
  ...(s === null ? {} : { timestamp: at(s) }),
});
const said = (uuid: string, s: number | null, text = "Working on it."): ManagerMessage => ({
  type: "assistant",
  uuid,
  message: { content: [{ type: "text", text }] },
  ...(s === null ? {} : { timestamp: at(s) }),
});
const typed = (uuid: string, s: number | null, text = "2"): ManagerMessage => ({
  type: "user",
  uuid,
  message: { content: text },
  ...(s === null ? {} : { timestamp: at(s) }),
});

const read = (entries: { uuid: string }[]) => entries.map((e) => asRead(e as never));
const FREE_TEXT = read(SAMPLES.menuAnsweredWithFreeText);
const OPTION = read(SAMPLES.menuAnsweredByOption);
const OPTION_NO_EPIC = read(SAMPLES.menuAnsweredByOptionNoEpic);
const DISMISSED = read(SAMPLES.menuDismissed);
const INTERRUPTION = read(SAMPLES.interruption);
const COMPACTION = read(SAMPLES.compactionSummary);
// The sample's text is clipped before its closing tag; a real channel entry ends with </channel>. (The reader
// drops this isMeta entry anyway; the test checks it would not close the question if it came through.)
const CHANNEL = read(SAMPLES.channelUserEntry).map((m) => {
  const content = (m.message as { content: string }).content;
  return { ...m, message: { ...(m.message as object), content: `${content}\n</channel>` } };
});

const blocks = (m: ManagerMessage) => (m.message as { content: Record<string, unknown>[] }).content;
const askInput = (m: ManagerMessage) => blocks(m)[0]!.input;
const resultBlock = (m: ManagerMessage) => blocks(m)[0]!;

// ── Part A: one read ────────────────────────────────────────────────────────────────────────────

describe("how a menu was answered (436, samples)", () => {
  it("tells free text from a listed option, and a dismissed menu, from the tool result's text alone", () => {
    expect(menuAnswerKind(askInput(FREE_TEXT[0]!), resultBlock(FREE_TEXT[1]!))).toBe("free-text");
    expect(menuAnswerKind(askInput(OPTION[0]!), resultBlock(OPTION[1]!))).toBe("option");
    expect(menuAnswerKind(askInput(OPTION_NO_EPIC[0]!), resultBlock(OPTION_NO_EPIC[1]!))).toBe("option");
    expect(menuAnswerKind(askInput(DISMISSED[0]!), resultBlock(DISMISSED[1]!))).toBe("none");
  });

  it("an errored result is none; a multi-select answer and an input with no labels are unknown (assumed shapes)", () => {
    const input = askInput(OPTION[0]!) as { questions: Record<string, unknown>[] };
    const answer = resultBlock(OPTION[1]!);
    expect(menuAnswerKind(input, { ...answer, is_error: true })).toBe("none");
    const multi = { questions: [{ ...input.questions[0], multiSelect: true }] };
    expect(menuAnswerKind(multi, answer)).toBe("unknown");
    expect(menuAnswerKind({ questions: [{ ...input.questions[0], options: [] }] }, answer)).toBe("unknown");
    expect(menuAnswerKind({}, answer)).toBe("unknown");
  });

  it("a free-text answer that starts with a label is still free text", () => {
    const q = { question: "Go?", multiSelect: false, options: [{ label: "Approve" }, { label: "Reject" }] };
    expect(
      menuAnswerKind({ questions: [q] }, { content: 'The user answered: "Go?"="Approve, but rebase first".' })
    ).toBe("free-text");
    expect(menuAnswerKind({ questions: [q] }, { content: 'The user answered: "Go?"="Approve".' })).toBe("option");
    expect(menuAnswerKind({ questions: [q] }, { content: [{ type: "text", text: '"Go?"="Reject". ok' }] })).toBe(
      "option"
    );
  });
});

describe("what closes a marked question (436, samples)", () => {
  const asked = question("q1", 0);

  it("a typed reply and a free-text menu answer close it", () => {
    expect(openQuestionIndex([asked, typed("u1", 1)])).toBe(-1);
    expect(openQuestionIndex([asked, ...FREE_TEXT])).toBe(-1);
    expect(closingIndexes([asked, ...FREE_TEXT], 0)).toEqual([2]);
  });

  it("a listed option, a dismissed menu, an interruption, a compaction summary and a channel entry do not", () => {
    for (const after of [OPTION, OPTION_NO_EPIC, DISMISSED, INTERRUPTION, COMPACTION, CHANNEL])
      expect(openQuestionIndex([asked, ...after])).toBe(0);
  });

  it("the compaction summary and the interruption line are user replies to the pending-menu rule, not typed replies", () => {
    for (const m of [...COMPACTION, ...INTERRUPTION]) {
      expect(isUserReply(m)).toBe(true);
      expect(isTypedReply(m)).toBe(false);
    }
    expect(isTypedReply(typed("u", null, "yes"))).toBe(true);
  });

  it("a subagent's free-text answer (parent_tool_use_id set, assumed shape) does not close it", () => {
    const sub = FREE_TEXT.map((m) => ({ ...m, parent_tool_use_id: "toolu_sub" }));
    expect(openQuestionIndex([asked, ...sub])).toBe(0);
  });

  it("a free-text answer to a menu asked before the question closes it only when it comes after the question", () => {
    expect(openQuestionIndex([FREE_TEXT[0]!, asked, FREE_TEXT[1]!])).toBe(-1);
    expect(openQuestionIndex([...FREE_TEXT, asked])).toBe(2);
  });

  it("a newer marked question replaces an older one", () => {
    expect(openQuestionIndex([asked, typed("u1", 1), question("q2", 2)])).toBe(2);
  });
});

// ── A2: the memory over several reads ───────────────────────────────────────────────────────────

describe("the open-question memory (436 A2, replay-modelled reads, entries assumed)", () => {
  const K = "/p::billing";

  it("keeps the question open when an older view leaves it out, and says the view was older", () => {
    const views: boolean[] = [];
    const mem = createQuestionMemory({ onView: (_k, older) => views.push(older) });
    // replay 14:41:06 "after marked question: OPEN", then 14:46:41 "after channel event: no marked question".
    expect(mem.observe(K, SID_A, [said("a0", 0), question("q1", 10)]).question?.id).toBe("q1");
    const older = mem.observe(K, SID_A, [said("a0", 0)]);
    expect(older).toMatchObject({ question: { id: "q1" }, inView: -1, olderView: true });
    expect(mem.open(K, SID_A)?.id).toBe("q1");
    // 14:46:44 "after api-request entry: OPEN" again: the read recovers.
    expect(mem.observe(K, SID_A, [said("a0", 0), question("q1", 10), said("a1", 20)])).toMatchObject({
      question: { id: "q1" },
      inView: 1,
      olderView: false,
    });
    expect(views).toEqual([false, true, false]);
  });

  it("an earlier typed reply looking newest in an older view does not close it", () => {
    // replay 15:15:26 "after channel event: none open, closed by typed text" while 15:15:02's question was open.
    const mem = createQuestionMemory();
    mem.observe(K, SID_A, [question("q0", 0), typed("u0", 5), question("q1", 10)]);
    expect(mem.observe(K, SID_A, [question("q0", 0), typed("u0", 5)])).toMatchObject({
      question: { id: "q1" },
      olderView: true,
    });
  });

  it("a view ending at a previous question never brings it back", () => {
    // replay 15:28:51 "after channel event: OPEN, question asked 15:24:44" while 15:25:13's question was the newest.
    const mem = createQuestionMemory();
    mem.observe(K, SID_A, [question("q0", 0), typed("u0", 5), question("q1", 10)]);
    expect(mem.observe(K, SID_A, [question("q0", 0)]).question?.id).toBe("q1");
    mem.observe(K, SID_A, [question("q0", 0), typed("u0", 5), question("q1", 10), typed("u1", 15)]);
    expect(mem.open(K, SID_A)).toBeNull();
    expect(mem.observe(K, SID_A, [question("q0", 0)]).question).toBeNull();
  });

  it("an answered question never reopens, even in a view that lost the answer", () => {
    const mem = createQuestionMemory();
    mem.observe(K, SID_A, [question("q1", 0), typed("u1", 5)]);
    expect(mem.observe(K, SID_A, [question("q1", 0)]).question).toBeNull();
    mem.observe(K, SID_A, [question("q1", 0), ...FREE_TEXT.map((m) => ({ ...m, timestamp: at(9) }))]);
    expect(mem.open(K, SID_A)).toBeNull();
  });

  it("closes on a reply timed after the question even when the read leaves the question out", () => {
    const mem = createQuestionMemory();
    mem.observe(K, SID_A, [question("q1", 10)]);
    expect(mem.observe(K, SID_A, [typed("u0", 5)]).question?.id).toBe("q1");
    expect(mem.observe(K, SID_A, [typed("u2", 20)]).question).toBeNull();
  });

  it("a newer question replaces the remembered one; without timestamps a read that is not older decides", () => {
    const mem = createQuestionMemory();
    mem.observe(K, SID_A, [question("q1", 0)]);
    expect(mem.observe(K, SID_A, [question("q1", 0), question("q2", 5)]).question?.id).toBe("q2");
    const bare = createQuestionMemory();
    bare.observe(K, SID_A, [question("q1", null)]);
    expect(bare.observe(K, SID_A, [question("q2", null)]).question?.id).toBe("q2");
  });

  it("a new session id starts empty, and keys are separate", () => {
    const mem = createQuestionMemory();
    mem.observe(K, SID_A, [question("q1", 0)]);
    expect(mem.open(K, SID_B)).toBeNull();
    expect(mem.open("/p::other", SID_A)).toBeNull();
    expect(mem.observe(K, SID_B, [said("a", 0)])).toMatchObject({ question: null, olderView: false });
    expect(mem.open(K, SID_A)).toBeNull();
  });

  it("the replay's compaction: a question asked before it stays open while the app stays open", () => {
    // replay 15:15:29 "after COMPACTION boundary: OPEN, question asked 15:15:02" (reader returns 52).
    const mem = createQuestionMemory();
    mem.observe(K, SID_A, [said("a0", 0), question("q1", 10)]);
    expect(
      mem.observe(K, SID_A, [...COMPACTION.map((m) => ({ ...m, timestamp: at(30) })), said("a2", 31)]).question?.id
    ).toBe("q1");
  });
});

// ── the badge and the page agree ────────────────────────────────────────────────────────────────

let tmp: string;
beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "maestro-436-"));
});
afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

function project(): string {
  const root = path.join(tmp, "alpha");
  fs.mkdirSync(path.join(root, ".git"), { recursive: true });
  return root;
}

function loneScope(root: string, num: string, sid: string) {
  const dir = path.join(root, ".claude", "managed-tasks", num);
  fs.mkdirSync(dir, { recursive: true });
  const atIso = "2026-12-01T10:00:00.000Z";
  fs.writeFileSync(
    path.join(dir, "state.json"),
    JSON.stringify({
      slug: `task:${num}`,
      created_at: atIso,
      manager: { name: "mgr", set_at: atIso, session_id: sid },
      workers: [],
      log: [],
      task: `${num}-task-${num}.md`,
    })
  );
}

function herdr(panes: HerdrPane[]): HerdrPort {
  const refuse = async () => ({ ok: false as const, error: "unused" });
  return {
    listPanes: async () => panes,
    readPane: async () => IDLE_WITH_A_NUMBERED_QUESTION,
    promptAgent: refuse,
    sendKeys: refuse,
    focusPane: refuse,
  };
}

describe("the badge and the page show the same open question (436 A2)", () => {
  const cases = [
    {
      name: "an epic manager",
      setup: (root: string) => {
        createEpic(root, "billing", { goal: "g" });
        setManager(root, "billing", "bill-mgr", SID_A);
        return managerKey(root, "billing");
      },
    },
    {
      name: "a manager with no epic",
      setup: (root: string) => {
        loneScope(root, "101", SID_A);
        return sessionManagerKey(root, SID_A);
      },
    },
  ];

  it.each(cases)(
    "$name: an older view keeps both on the question, and a typed reply clears both",
    async ({ setup }) => {
      const root = project();
      const key = setup(root);
      const port = herdr([{ paneId: "w1:p1", agentStatus: "idle", title: "mgr", sessionId: SID_A, cwd: root }]);
      const questions = createQuestionMemory();
      let view: ManagerMessage[] = [said("a0", 0), question("q1", 10)];
      const readMessages: ReadMessages = async (sid) => (sid === SID_A ? view : []);
      const both = async () => {
        const s = await snapshotManagers({
          herdr: port,
          openProjectRoot: root,
          readMessages,
          seen: {},
          now: Date.now(),
          questions,
        });
        const page = await loadManagerPage(key, { herdr: port, readMessages, questions });
        return {
          badge: s.avatars[0]?.needsYou,
          pinned: page.ok ? (page.page.pinnedQuestion?.id ?? null) : "page failed",
        };
      };

      expect(await both()).toEqual({ badge: true, pinned: "q1" });
      view = [said("a0", 0)];
      expect(await both()).toEqual({ badge: true, pinned: "q1" });
      view = [said("a0", 0), question("q1", 10), typed("u1", 20)];
      expect(await both()).toEqual({ badge: false, pinned: null });
      view = [said("a0", 0), question("q1", 10)];
      expect(await both()).toEqual({ badge: false, pinned: null });
    }
  );

  it("a new question with no options never shows the earlier question's options", async () => {
    const root = project();
    createEpic(root, "billing", { goal: "g" });
    setManager(root, "billing", "bill-mgr", SID_A);
    const port = herdr([{ paneId: "w1:p1", agentStatus: "idle", title: "", sessionId: SID_A, cwd: root }]);
    const questions = createQuestionMemory();
    let view: ManagerMessage[] = [question("q1", 0)];
    const readMessages: ReadMessages = async () => view;
    const key = managerKey(root, "billing");
    const first = await loadManagerPage(key, { herdr: port, readMessages, questions });
    expect(first.ok && first.page.pinnedQuestion?.options.length).toBe(2);
    view = [question("q1", 0), typed("u1", 5), question("q2", 10, "Which branch should I use?")];
    const next = await loadManagerPage(key, { herdr: port, readMessages, questions });
    expect(next.ok && next.page.pinnedQuestion).toMatchObject({ id: "q2", options: [] });
  });
});

// ── the cause: the SDK's reader on a real transcript file ───────────────────────────────────────

describe("getSessionMessages returns an older view right after a channel event (436 A2, real SDK)", () => {
  let saved: string | undefined;
  beforeEach(() => {
    saved = process.env.CLAUDE_CONFIG_DIR;
  });
  afterEach(() => {
    if (saved === undefined) delete process.env.CLAUDE_CONFIG_DIR;
    else process.env.CLAUDE_CONFIG_DIR = saved;
  });

  it("drops the question after an isMeta channel entry and recovers after the next entry; the memory keeps it", async () => {
    const cfg = path.join(tmp, "cfg");
    process.env.CLAUDE_CONFIG_DIR = cfg;
    const proj = project();
    const dir = path.join(cfg, "projects", fs.realpathSync(proj).replace(/[^a-zA-Z0-9]/g, "-"));
    fs.mkdirSync(dir, { recursive: true });
    const sid = "11111111-2222-4333-8444-555555555555";
    let s = 0;
    const base = () => ({ isSidechain: false, sessionId: sid, userType: "external", timestamp: at((s += 1)) });
    const entries: Record<string, unknown>[] = [
      { ...base(), parentUuid: null, type: "user", uuid: "u1", message: { role: "user", content: "start" } },
      { ...base(), parentUuid: "u1", type: "attachment", uuid: "att1", attachment: { type: "x" } },
      {
        ...base(),
        parentUuid: "u1",
        type: "assistant",
        uuid: "a1",
        message: { id: "m1", role: "assistant", content: [{ type: "text", text: "hello" }] },
      },
      {
        ...base(),
        parentUuid: "a1",
        type: "assistant",
        uuid: "q1",
        message: { id: "m2", role: "assistant", content: [{ type: "text", text: `${Q}\nShip?` }] },
      },
    ];
    const file = path.join(dir, `${sid}.jsonl`);
    const mem = createQuestionMemory();
    const readNow = async () => {
      fs.writeFileSync(file, entries.map((e) => JSON.stringify(e)).join("\n") + "\n");
      const messages = (await readStoredMessages(sid, proj)) as unknown as ManagerMessage[];
      return { uuids: messages.map((m) => m.uuid), seen: mem.observe("k", sid, messages) };
    };

    const before = await readNow();
    expect(before.uuids).toEqual(["u1", "a1", "q1"]);
    expect(before.seen.question?.id).toBe("q1");

    entries.push({
      ...base(),
      parentUuid: "q1",
      type: "user",
      uuid: "ch1",
      isMeta: true,
      origin: { kind: "channel" },
      message: { role: "user", content: '<channel source="x">r</channel>' },
    });
    const after = await readNow();
    expect(after.uuids).toEqual(["u1"]);
    expect(after.seen).toMatchObject({ question: { id: "q1" }, inView: -1, olderView: true });

    entries.push({
      ...base(),
      parentUuid: "ch1",
      type: "assistant",
      uuid: "a2",
      message: { id: "m3", role: "assistant", content: [{ type: "text", text: "ok" }] },
    });
    const recovered = await readNow();
    expect(recovered.uuids).toEqual(["u1", "a1", "q1", "a2"]);
    expect(recovered.seen).toMatchObject({ question: { id: "q1" }, olderView: false });
  });
});
