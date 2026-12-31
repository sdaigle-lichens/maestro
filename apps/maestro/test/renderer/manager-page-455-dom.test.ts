// @vitest-environment jsdom
//
// `455`: a picked answer on a manager's page, rendered as the route renders it. The window bridge (`window.maestro`)
// is the test double at the boundary, and so are the router, the header (TopNav), the worker chat and the log panel,
// which need providers the page does not use here. Everything else is the real route, list, reply box and helpers.
// Covers: a slow send, a double pick, a click then Enter, a stale reload, a refusal, a failed call, a new question
// during a send, the answer shown once (sending, waiting, transcript, and with the question's message not loaded),
// the hidden list across a worker's tab and back, the question's option lines while hidden, and focus to the reply box.

import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  ManagerConversationEntry,
  ManagerPage,
  ManagerPinnedQuestion,
  ManagerWorkerTab,
} from "../../src/shared/ipc";

const KEY = "/repo#billing";

// One navigate and one context value for every render: a new one per render re-runs the page's effects forever.
const doubles = vi.hoisted(() => ({ navigate: () => {}, managers: { snapshot: null } }));
vi.mock("@tanstack/react-router", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-router")>()),
  createFileRoute: () => (opts: Record<string, unknown>) => ({ ...opts, useParams: () => ({ key: KEY }) }),
  useNavigate: () => doubles.navigate,
}));
vi.mock("../../src/renderer/src/utils/managers-context", () => ({ useManagers: () => doubles.managers }));
vi.mock("../../src/renderer/src/components/top-nav", () => ({ default: () => null }));
vi.mock("../../src/renderer/src/components/worker-chat", () => ({ default: () => null }));
vi.mock("../../src/renderer/src/components/session-log-panel", () => ({ default: () => null }));

import { Route } from "../../src/renderer/src/routes/manager.$key";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const Q1: ManagerPinnedQuestion = {
  id: "m-3",
  text: "[maestro-question] Which branch?\n1. main\n2. feature",
  options: [
    { number: 1, text: "main", reply: "1. main" },
    { number: 2, text: "feature", reply: "2. feature" },
  ],
  displayText: "[maestro-question] Which branch?",
};
const Q2: ManagerPinnedQuestion = {
  id: "m-9",
  text: "[maestro-question] Which package?\n1. core\n2. app",
  options: [
    { number: 1, text: "core", reply: "1. core" },
    { number: 2, text: "app", reply: "2. app" },
  ],
  displayText: "[maestro-question] Which package?",
};
const questionEntry = (q: ManagerPinnedQuestion): ManagerConversationEntry => ({
  kind: "manager",
  id: q.id,
  text: q.text,
  question: true,
});

function page(over: Partial<ManagerPage> = {}): ManagerPage {
  return {
    key: KEY,
    kind: "epic",
    slug: "billing",
    sessionName: null,
    tasks: [],
    projectName: "repo",
    projectRoot: "/repo",
    herdr: "ok",
    live: true,
    paneId: "w1:p1",
    state: "waiting",
    needsPerson: false,
    canReply: true,
    replyBlockedReason: null,
    canPickOption: true,
    pickBlockedReason: null,
    entries: [],
    omittedEntries: 0,
    pinnedQuestion: null,
    screen: null,
    plainQuestionsOff: false,
    ...over,
  } as ManagerPage;
}

const WORKER: ManagerWorkerTab = {
  name: "w-host",
  task: "10-x.md",
  number: "10",
  title: "Add the lint step",
  runtime: "host",
  state: "working",
};

function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((a, b) => {
    resolve = a;
    reject = b;
  });
  return { promise, resolve, reject };
}

type Pick = { ok: true; reply: string; sentAt: string } | { ok: false; reason: string; message: string };

let current: ManagerPage;
let pickImpl: () => Promise<Pick>;
let activity: ((keys: string[]) => void) | null;
let workers: ManagerWorkerTab[];
let pickCalls: { key: string; questionId: string; number: number }[];
let container: HTMLDivElement;
let root: Root | null = null;

function installBridge() {
  activity = null;
  pickCalls = [];
  workers = [];
  const bridge = {
    managers: {
      snapshot: vi.fn(async () => ({ herdr: "ok", avatars: [], notRunning: [] })),
      onChanged: vi.fn(() => () => {}),
      onActivity: vi.fn((cb: (keys: string[]) => void) => {
        activity = cb;
        return () => {};
      }),
      onWorkerActivity: vi.fn(() => () => {}),
      page: vi.fn(async () => ({ ok: true, page: current })),
      completions: vi.fn(async () => ({ ok: false })),
      workers: vi.fn(async () => ({ ok: true, key: KEY, workers })),
      unwatchWorkers: vi.fn(async () => {}),
      pick: vi.fn(async (key: string, questionId: string, number: number) => {
        pickCalls.push({ key, questionId, number });
        return pickImpl();
      }),
      reply: vi.fn(async () => ({ ok: false, reason: "not-live", message: "no" })),
      markSeen: vi.fn(async () => ({})),
    },
    sessions: { other: vi.fn(async () => ({ herdr: "ok", sessions: [] })) },
    notifications: {
      settings: vi.fn(async () => ({ notifications: true, sound: false })),
      setSettings: vi.fn(async () => ({})),
      onOpenManager: vi.fn(() => () => {}),
      takePendingOpen: vi.fn(async () => null),
    },
  };
  Object.defineProperty(window, "maestro", { value: bridge, configurable: true, writable: true });
}

const flush = () => act(() => new Promise<void>((r) => setTimeout(r, 0)));
const q = <T extends Element = HTMLElement>(sel: string) => container.querySelector<T>(sel);
const qa = <T extends Element = HTMLElement>(sel: string) => Array.from(container.querySelectorAll<T>(sel));

async function mount(initial: ManagerPage): Promise<void> {
  current = initial;
  installBridge();
  root = createRoot(container);
  const Page = Route.component as () => JSX.Element;
  await act(async () => {
    root?.render(createElement(Page));
  });
  await flush();
  await flush();
}

async function reloadWith(next: ManagerPage): Promise<void> {
  current = next;
  await act(async () => {
    activity?.([KEY]);
  });
  await flush();
  await flush();
}

const list = () => q('[data-testid="manager-question-options"]');
const option = (n: number) => q<HTMLElement>(`[data-testid="manager-question-options"] [data-number="${n}"]`);
const sendingRows = () => qa('[data-kind="pending"][data-sending="true"]');
const pendingRows = () => qa('[data-kind="pending"]');
const textOf = (el: Element) => el.querySelector("p")?.textContent?.trim() ?? "";
const userRowsWith = (text: string) => qa('[data-kind="user"]').filter((el) => textOf(el) === text);
const replyBox = () => q<HTMLTextAreaElement>("textarea");

async function click(el: Element): Promise<void> {
  await act(async () => {
    el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  });
}
async function press(el: Element, key: string): Promise<void> {
  await act(async () => {
    el.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
  });
}

// The first render of this page takes about 15 s in jsdom (a one-time cost; later renders take milliseconds): warm it
// up once, so no test's own timeout pays for it.
beforeAll(async () => {
  installBridge();
  current = page({ pinnedQuestion: Q1, entries: [questionEntry(Q1)] });
  pickImpl = () => new Promise<Pick>(() => {});
  const host = document.createElement("div");
  document.body.appendChild(host);
  const warm = createRoot(host);
  await act(async () => warm.render(createElement(Route.component as () => JSX.Element)));
  await act(async () => warm.unmount());
  host.remove();
}, 180000);

beforeEach(() => {
  container = document.createElement("div");
  document.body.appendChild(container);
});

afterEach(async () => {
  if (root) await act(async () => root?.unmount());
  root = null;
  container.remove();
});

describe("a pick hides the list at once (455)", () => {
  it("the click removes the list before main answers, and a Sending row shows the option's reply", async () => {
    const slow = deferred<Pick>();
    pickImpl = () => slow.promise;
    await mount(page({ pinnedQuestion: Q1, entries: [questionEntry(Q1)] }));
    expect(list()).not.toBeNull();
    await click(option(1)!);
    expect(list()).toBeNull();
    expect(q('[data-testid="manager-question-options-keys"]')).toBeNull();
    expect(sendingRows().map(textOf)).toEqual(["1. main"]);
    expect(q('[data-testid="manager-pending-label"]')?.textContent).toBe("Sending…");
    expect(pickCalls).toEqual([{ key: KEY, questionId: "m-3", number: 1 }]);
    slow.resolve({ ok: true, reply: "1. main", sentAt: "2026-12-31T10:00:01.000Z" });
    await flush();
  });

  it("a double click calls the pick channel once", async () => {
    pickImpl = () => new Promise<Pick>(() => {});
    await mount(page({ pinnedQuestion: Q1, entries: [questionEntry(Q1)] }));
    const first = option(1)!;
    await click(first);
    await click(first);
    expect(pickCalls.length).toBe(1);
    expect(sendingRows().length).toBe(1);
  });

  it("a click followed by Enter on the list calls the pick channel once", async () => {
    pickImpl = () => new Promise<Pick>(() => {});
    await mount(page({ pinnedQuestion: Q1, entries: [questionEntry(Q1)] }));
    const ul = list()!;
    ul.focus();
    await click(option(2)!);
    await press(ul, "Enter");
    expect(pickCalls.length).toBe(1);
    expect(pickCalls[0].number).toBe(2);
  });
});

describe("the hidden list survives reloads and a worker's tab (455)", () => {
  it("a reload that still reports the question open and pickable keeps the list hidden", async () => {
    pickImpl = async () => ({ ok: true, reply: "1. main", sentAt: "2026-12-31T10:00:01.000Z" });
    await mount(page({ pinnedQuestion: Q1, entries: [questionEntry(Q1)] }));
    await click(option(1)!);
    await reloadWith(page({ pinnedQuestion: Q1, entries: [questionEntry(Q1)], canPickOption: true }));
    expect(list()).toBeNull();
    expect(q('[data-testid="manager-pinned-question"]')).toBeNull();
  });

  it("switching to a worker's tab and back keeps the list hidden", async () => {
    pickImpl = () => new Promise<Pick>(() => {});
    workers = [WORKER];
    await mount(page({ pinnedQuestion: Q1, entries: [questionEntry(Q1)] }));
    await click(option(1)!);
    const tabs = qa('[role="tab"]');
    await click(tabs[1]);
    await click(qa('[role="tab"]')[0]);
    await flush();
    expect(list()).toBeNull();
    expect(sendingRows().length).toBe(1);
  });

  it("a new question shows its own options while an earlier pick is still sending, and the late answer does not change it", async () => {
    const slow = deferred<Pick>();
    pickImpl = () => slow.promise;
    await mount(page({ pinnedQuestion: Q1, entries: [questionEntry(Q1)] }));
    await click(option(1)!);
    await reloadWith(page({ pinnedQuestion: Q2, entries: [questionEntry(Q2)] }));
    expect(list()).not.toBeNull();
    expect(option(1)?.textContent).toContain("core");
    slow.resolve({ ok: false, reason: "changed", message: "The manager's pane changed while the reply was checked." });
    await flush();
    await flush();
    expect(list()).not.toBeNull();
    expect(option(1)?.textContent).toContain("core");
    expect(q('[data-testid="manager-question-options"]')?.textContent).not.toContain("main");
  });
});

describe("a refused or failed pick brings the list back (455)", () => {
  it("a refusal removes the Sending row, shows its reason and restores the usable list", async () => {
    pickImpl = async () => ({
      ok: false,
      reason: "changed",
      message: "The manager's pane changed while the reply was checked.",
    });
    await mount(page({ pinnedQuestion: Q1, entries: [questionEntry(Q1)] }));
    await click(option(1)!);
    await flush();
    await flush();
    expect(sendingRows().length).toBe(0);
    expect(container.textContent).toContain("The manager's pane changed while the reply was checked.");
    expect(list()).not.toBeNull();
    expect(option(1)?.getAttribute("aria-disabled")).toBe("false");
  });

  it("a failed call removes the Sending row, shows the error and restores the list", async () => {
    pickImpl = async () => {
      throw new Error("Error invoking remote method 'managers:pick': Error: herdr went away");
    };
    await mount(page({ pinnedQuestion: Q1, entries: [questionEntry(Q1)] }));
    await click(option(2)!);
    await flush();
    await flush();
    expect(sendingRows().length).toBe(0);
    expect(container.textContent).toContain("Nothing was sent: herdr went away");
    expect(list()).not.toBeNull();
  });

  it("a second pick after a refusal is sent again", async () => {
    pickImpl = async () => ({ ok: false, reason: "changed", message: "Changed." });
    await mount(page({ pinnedQuestion: Q1, entries: [questionEntry(Q1)] }));
    await click(option(1)!);
    await flush();
    await click(option(1)!);
    await flush();
    expect(pickCalls.length).toBe(2);
  });
});

describe("the answer shows exactly once (455)", () => {
  it("the transcript row arriving before main's answer shows the text once", async () => {
    const slow = deferred<Pick>();
    pickImpl = () => slow.promise;
    await mount(page({ pinnedQuestion: Q1, entries: [questionEntry(Q1)] }));
    await click(option(1)!);
    await reloadWith(
      page({
        pinnedQuestion: Q1,
        entries: [
          questionEntry(Q1),
          { kind: "user", id: "u1", text: "1. main", at: new Date(Date.now() + 60000).toISOString() },
        ],
      })
    );
    expect(sendingRows().length).toBe(0);
    expect(userRowsWith("1. main").length).toBe(1);
    slow.resolve({ ok: true, reply: "1. main", sentAt: new Date().toISOString() });
    await flush();
    await flush();
    expect(pendingRows().length).toBe(0);
    expect(userRowsWith("1. main").length).toBe(1);
  });

  it("when the question's message is not loaded, a matching row timed no earlier than the click hides the Sending row", async () => {
    const slow = deferred<Pick>();
    pickImpl = () => slow.promise;
    await mount(page({ pinnedQuestion: Q1, entries: [] }));
    await click(option(1)!);
    expect(sendingRows().length).toBe(1);
    await reloadWith(
      page({
        pinnedQuestion: Q1,
        entries: [{ kind: "user", id: "u1", text: "1. main", at: new Date(Date.now() + 60000).toISOString() }],
      })
    );
    expect(sendingRows().length).toBe(0);
    expect(userRowsWith("1. main").length).toBe(1);
    slow.resolve({ ok: true, reply: "1. main", sentAt: new Date().toISOString() });
    await flush();
  });

  it("the waiting row after main's answer shows the text once until the transcript matches it", async () => {
    pickImpl = async () => ({ ok: true, reply: "1. main", sentAt: new Date().toISOString() });
    await mount(page({ pinnedQuestion: Q1, entries: [questionEntry(Q1)] }));
    await click(option(1)!);
    await flush();
    await flush();
    expect(pendingRows().length).toBe(1);
    expect(sendingRows().length).toBe(0);
    expect(q('[data-testid="manager-pending-label"]')?.textContent).not.toBe("Sending…");
    expect(pendingRows()[0].textContent).toContain("1. main");
  });
});

describe("focus and the question's message while hidden (455)", () => {
  it("focus that was in the list moves to the reply box when the list goes", async () => {
    pickImpl = () => new Promise<Pick>(() => {});
    await mount(page({ pinnedQuestion: Q1, entries: [questionEntry(Q1)] }));
    list()!.focus();
    expect(document.activeElement).toBe(list());
    await click(option(1)!);
    expect(document.activeElement).toBe(replyBox());
  });

  it("the question's message shows its option lines while the list is hidden", async () => {
    pickImpl = () => new Promise<Pick>(() => {});
    await mount(page({ pinnedQuestion: Q1, entries: [questionEntry(Q1)] }));
    const messageText = () => q('[data-testid="manager-entry"][data-pinned="true"]')?.textContent ?? "";
    expect(messageText()).not.toContain("feature");
    await click(option(1)!);
    expect(messageText()).toContain("Which branch?");
    expect(messageText()).toContain("main");
    expect(messageText()).toContain("feature");
  });
});
