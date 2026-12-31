// @vitest-environment jsdom
// 459: a worker's tab renders its prompt card and its reply box side by side, each keyed per session. Two siblings with
// the same key make React log "Encountered two children with the same key" and leave their identity on a tab switch
// to unsupported behaviour: this test renders WorkerChat with a blocked worker's prompt, switches to another worker,
// and fails on any duplicate-key console error. window.maestro is a test double at the IPC boundary.

import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

import WorkerChat from "../../src/renderer/src/components/worker-chat";
import type { ManagerWorkerTab, SessionPrompt, WorkerConversation } from "../../src/shared/ipc";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const prompt = (screen: string): SessionPrompt =>
  ({
    status: "recognised",
    tool: "Bash",
    text: "git status",
    note: null,
    buttons: ["allow", "deny"],
    screen,
  }) as unknown as SessionPrompt;

const conversation = (name: string): WorkerConversation =>
  ({
    worker: name,
    readable: true,
    unreadableReason: null,
    canFocus: true,
    focusBlockedReason: null,
    canReply: false,
    replyBlockedReason: "Replies are off: it is blocked: answer its prompt in the card above, or in herdr.",
    replyFolds: false,
    prompt: prompt(`SCREEN-${name}`),
    entries: [],
    omittedEntries: 0,
    truncated: false,
  }) as unknown as WorkerConversation;

const tab = (name: string): ManagerWorkerTab => ({
  name,
  task: null,
  number: null,
  title: "",
  runtime: "host",
  state: "blocked",
});

let host: HTMLDivElement;
let root: Root;
let errors: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  errors = vi.spyOn(console, "error").mockImplementation(() => undefined);
  (window as unknown as { maestro: unknown }).maestro = {
    managers: {
      workerConversation: vi.fn(async (_key: string, name: string) => ({ ok: true, conversation: conversation(name) })),
      focusWorker: vi.fn(),
    },
    sessions: {
      completions: vi.fn(async () => ({ ok: false, reason: "unknown", message: "none" })),
      reply: vi.fn(),
      answer: vi.fn(),
    },
  };
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  errors.mockRestore();
});

const render = async (name: string) => {
  await act(async () => {
    root.render(
      createElement(WorkerChat, { managerKey: "m-1", worker: tab(name), reloadSignal: 0, onFinished: () => undefined })
    );
  });
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });
};

const duplicateKeyErrors = () =>
  errors.mock.calls.filter((call) => call.some((arg) => String(arg).includes("same key")));

describe("459 worker tab: prompt card and reply box keys", () => {
  it("renders the card above the reply box with no duplicate-key error, also after a tab switch", async () => {
    await render("w1");
    expect(host.querySelector('[data-testid="worker-prompt"]')).not.toBeNull();
    expect(host.querySelector('[data-testid="worker-chat"]')?.getAttribute("data-worker")).toBe("w1");
    await render("w2");
    expect(host.querySelector('[data-testid="worker-chat"]')?.getAttribute("data-worker")).toBe("w2");
    expect(host.querySelector('[data-testid="worker-prompt"]')).not.toBeNull();
    expect(duplicateKeyErrors()).toEqual([]);
  });
});
