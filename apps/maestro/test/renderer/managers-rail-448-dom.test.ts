// @vitest-environment jsdom
//
// `448` acceptance criterion 1 and the rail's renderer behaviour, with the rail mounted as React renders it. Opt-in
// per file (the default environment stays "node"). jsdom has no layout engine: each anchor's rect comes from a stub
// that follows the sidebar's scrollTop, and the tooltip's size is fixed. That checks the placement logic and the DOM
// structure (what is inside `managers-rail-scroll`), not real pixels.
//
// The IPC bridge (`window.maestro`) is a test double at the boundary; `useNavigate` is replaced so navigation is
// observable. Everything else (the rail, the provider, the tooltip, the helpers) is the real code.

import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  ClosedManager,
  ManagerAvatar,
  ManagersSnapshot,
  NotificationSettings,
  OtherSession,
} from "../../src/core/contracts";

const nav = vi.hoisted(() => ({ navigate: vi.fn() }));
vi.mock("@tanstack/react-router", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-router")>()),
  useNavigate: () => nav.navigate,
}));

import ManagersRail from "../../src/renderer/src/components/managers-rail";
import { ManagersProvider } from "../../src/renderer/src/utils/managers-context";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const TIP_W = 100;
const TIP_H = 40;
const ANCHOR_TOP = 300; // the anchor's top in document coordinates, before any scroll

function avatar(over: Partial<ManagerAvatar> = {}): ManagerAvatar {
  return {
    key: "/repo#billing",
    kind: "epic",
    slug: "billing",
    sessionName: null,
    tasks: [],
    projectName: "repo",
    projectRoot: "/repo",
    paneId: "w1:p1",
    initials: "BI",
    color: "#2563eb",
    state: "working",
    needsYou: false,
    approvalPending: false,
    unread: false,
    questionId: null,
    approvalId: null,
    displayName: "billing",
    taskNumber: null,
    workers: [],
    blockedWorkers: 0,
    rerunSetManager: false,
    ...over,
  };
}

function closed(over: Partial<ClosedManager> = {}): ClosedManager {
  return {
    key: "/repo#ship",
    slug: "ship",
    projectName: "repo",
    projectRoot: "/repo",
    initials: "SH",
    color: "#dc2626",
    manager: null,
    openTasks: 1,
    ...over,
  };
}

function other(over: Partial<OtherSession> = {}): OtherSession {
  return {
    id: "s-1",
    sessionId: "sess-1",
    name: "Scratch chat",
    projectRoot: "/repo",
    projectName: "repo",
    worktree: null,
    paneId: null,
    state: "live",
    color: "#2563eb",
    ...over,
  };
}

interface Fixture {
  avatars?: ManagerAvatar[];
  notRunning?: ClosedManager[];
  sessions?: OtherSession[];
  settings?: NotificationSettings;
  pendingOpen?: string | null;
}

type Bridge = ReturnType<typeof installBridge>;
let openCb: ((key: string) => void) | null = null;
let offOpen = vi.fn();

function installBridge(f: Fixture) {
  const snapshot: ManagersSnapshot = { herdr: "ok", avatars: f.avatars ?? [], notRunning: f.notRunning ?? [] };
  let settings: NotificationSettings = f.settings ?? { notifications: true, sound: false };
  offOpen = vi.fn();
  const bridge = {
    managers: {
      snapshot: vi.fn(async () => snapshot),
      onChanged: vi.fn(() => () => {}),
      markSeen: vi.fn(async () => snapshot),
      copyStartLine: vi.fn(async () => ({ ok: true, value: { ok: true } })),
    },
    sessions: { other: vi.fn(async () => ({ herdr: "ok", sessions: f.sessions ?? [] })) },
    notifications: {
      settings: vi.fn(async () => settings),
      setSettings: vi.fn(async (next: Partial<NotificationSettings>) => {
        settings = { ...settings, ...next };
        return settings;
      }),
      onOpenManager: vi.fn((cb: (key: string) => void) => {
        openCb = cb;
        return offOpen;
      }),
      takePendingOpen: vi.fn(async () => f.pendingOpen ?? null),
    },
  };
  Object.defineProperty(window, "maestro", { value: bridge, configurable: true, writable: true });
  return bridge;
}

// Layout stub: an anchor placed at ANCHOR_TOP in the document moves up with the sidebar's scroll.
const docTop = new WeakMap<Element, number>();
const realRect = Element.prototype.getBoundingClientRect;
const realOffsetWidth = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "offsetWidth");
const realOffsetHeight = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "offsetHeight");

beforeAll(() => {
  Element.prototype.getBoundingClientRect = function (this: Element): DOMRect {
    const t = docTop.get(this);
    if (t === undefined) return realRect.call(this);
    const sc = this.closest<HTMLElement>('[data-testid="managers-rail-scroll"]');
    const top = t - (sc?.scrollTop ?? 0);
    return {
      x: 20,
      y: top,
      top,
      bottom: top + 40,
      left: 20,
      right: 160,
      width: 140,
      height: 40,
      toJSON() {},
    } as DOMRect;
  };
  Object.defineProperty(HTMLElement.prototype, "offsetWidth", { configurable: true, get: () => TIP_W });
  Object.defineProperty(HTMLElement.prototype, "offsetHeight", { configurable: true, get: () => TIP_H });
});

afterAll(() => {
  Element.prototype.getBoundingClientRect = realRect;
  if (realOffsetWidth) Object.defineProperty(HTMLElement.prototype, "offsetWidth", realOffsetWidth);
  if (realOffsetHeight) Object.defineProperty(HTMLElement.prototype, "offsetHeight", realOffsetHeight);
});

let container: HTMLDivElement;
let root: Root | null = null;

beforeEach(() => {
  nav.navigate.mockReset();
  openCb = null;
  container = document.createElement("div");
  document.body.appendChild(container);
});

afterEach(async () => {
  if (root) await act(async () => root?.unmount());
  root = null;
  container.remove();
  document.querySelectorAll('[role="tooltip"]').forEach((t) => t.remove());
});

const flush = () => act(() => new Promise<void>((r) => setTimeout(r, 0)));

async function mount(f: Fixture): Promise<Bridge> {
  const bridge = installBridge(f);
  root = createRoot(container);
  await act(async () => {
    root?.render(createElement(ManagersProvider, null, createElement(ManagersRail)));
  });
  await flush();
  await flush();
  return bridge;
}

const q = <T extends Element = HTMLElement>(sel: string): T | null => container.querySelector<T>(sel);
const scrollEl = (): HTMLElement => {
  const el = q<HTMLElement>('[data-testid="managers-rail-scroll"]');
  if (!el) throw new Error("managers-rail-scroll is not rendered");
  return el;
};

/** The sidebar scrolls to `top`: the scrollTop an overflow:auto element reports, plus the scroll event a browser fires. */
async function scrollSidebar(top: number): Promise<void> {
  const sc = scrollEl();
  Object.defineProperty(sc, "scrollTop", { value: top, writable: true, configurable: true });
  await act(async () => {
    sc.dispatchEvent(new Event("scroll"));
  });
}

async function hoverAnchor(anchor: HTMLElement): Promise<void> {
  await act(async () => {
    anchor.dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
  });
}

async function focusInside(anchor: HTMLElement): Promise<void> {
  const target = anchor.querySelector<HTMLElement>("button, [tabindex]");
  if (!target) throw new Error("the entry has no focusable element");
  await act(async () => {
    target.focus();
  });
}

function tooltipRect(tip: HTMLElement) {
  return { top: parseFloat(tip.style.top), left: parseFloat(tip.style.left), width: TIP_W, height: TIP_H };
}

const cases: { name: string; fixture: Fixture; anchor: string; text: string }[] = [
  {
    name: "manager",
    fixture: { avatars: [avatar()] },
    anchor: '[data-testid="managers-live"] > li',
    text: "Epic: billing",
  },
  {
    name: "not-running manager",
    fixture: { notRunning: [closed()] },
    anchor: '[data-testid="manager-not-running"]',
    text: "Epic: ship",
  },
  {
    name: "other session",
    fixture: { sessions: [other()] },
    anchor: '[data-testid="other-session"]',
    text: "Scratch chat",
  },
];

describe("AC1: the tooltip is drawn outside the clipped scroll area and follows the trigger", () => {
  for (const c of cases) {
    for (const trigger of ["hover", "keyboard focus"] as const) {
      describe(`${c.name}, on ${trigger}`, () => {
        async function openTooltip(): Promise<{ anchor: HTMLElement; tip: HTMLElement }> {
          await mount(c.fixture);
          const anchor = q(c.anchor)?.closest<HTMLElement>("li");
          if (!anchor) throw new Error(`no anchor for ${c.anchor}`);
          docTop.set(anchor, ANCHOR_TOP);
          if (trigger === "hover") await hoverAnchor(anchor);
          else await focusInside(anchor);
          const tip = document.querySelector<HTMLElement>('[data-testid="rail-tooltip"]');
          if (!tip) throw new Error("no rail-tooltip after " + trigger);
          return { anchor, tip };
        }

        it("the tooltip is not a descendant of the scrolling sidebar", async () => {
          const { tip } = await openTooltip();
          expect(tip.getAttribute("role")).toBe("tooltip");
          expect(scrollEl().contains(tip)).toBe(false);
          expect(tip.parentElement).toBe(document.body);
          expect(tip.textContent).toContain(c.text);
        });

        it("is position: fixed and inside the window", async () => {
          const { tip } = await openTooltip();
          expect(tip.style.position).toBe("fixed");
          const r = tooltipRect(tip);
          expect(r.left).toBeGreaterThanOrEqual(0);
          expect(r.top).toBeGreaterThanOrEqual(0);
          expect(r.left + r.width).toBeLessThanOrEqual(window.innerWidth);
          expect(r.top + r.height).toBeLessThanOrEqual(window.innerHeight);
        });

        it("follows the trigger when the sidebar is scrolled", async () => {
          const { anchor, tip } = await openTooltip();
          const before = tooltipRect(tip);
          const beforeAnchorTop = anchor.getBoundingClientRect().top;

          await scrollSidebar(120);

          const after = tooltipRect(tip);
          const afterAnchorTop = anchor.getBoundingClientRect().top;
          expect(afterAnchorTop).toBe(beforeAnchorTop - 120);
          // The tooltip's centre stays on the trigger's centre (no edge clamp at this position): it moves with it.
          expect(after.top - before.top).toBe(-120);
          expect(after.top + after.height / 2).toBe(afterAnchorTop + 20);
          expect(after.top).toBeGreaterThanOrEqual(0);
          expect(after.top + after.height).toBeLessThanOrEqual(window.innerHeight);
          expect(scrollEl().contains(tip)).toBe(false);
        });
      });
    }
  }
});

describe("the managers' blocked-worker badge", () => {
  it("shows the count from the snapshot, with no page opened", async () => {
    const bridge = await mount({ avatars: [avatar({ blockedWorkers: 2 })] });
    const badge = q('[data-testid="manager-blocked-workers"]');
    expect(badge?.textContent).toBe("2");
    expect(nav.navigate).not.toHaveBeenCalled();
    expect(bridge.managers.snapshot).toHaveBeenCalledTimes(1);
  });

  it("is absent when no worker is blocked", async () => {
    await mount({ avatars: [avatar({ blockedWorkers: 0 })] });
    expect(q('[data-testid="manager-blocked-workers"]')).toBeNull();
  });
});

describe("the notification switches", () => {
  it("read the saved choices on mount", async () => {
    await mount({ settings: { notifications: true, sound: false } });
    expect(q('[data-testid="notifications-toggle"]')?.getAttribute("aria-pressed")).toBe("true");
    expect(q('[data-testid="notifications-sound-toggle"]')?.getAttribute("aria-pressed")).toBe("false");
  });

  it("the alerts switch writes notifications through notifications:setSettings", async () => {
    const bridge = await mount({ settings: { notifications: true, sound: true } });
    const btn = q<HTMLButtonElement>('[data-testid="notifications-toggle"]');
    await act(async () => btn?.click());
    await flush();
    expect(bridge.notifications.setSettings).toHaveBeenCalledWith({ notifications: false });
    expect(q('[data-testid="notifications-toggle"]')?.getAttribute("aria-pressed")).toBe("false");
  });

  it("the sound switch writes sound and is disabled while alerts are off", async () => {
    const bridge = await mount({ settings: { notifications: true, sound: false } });
    await act(async () => q<HTMLButtonElement>('[data-testid="notifications-sound-toggle"]')?.click());
    await flush();
    expect(bridge.notifications.setSettings).toHaveBeenCalledWith({ sound: true });

    await act(async () => q<HTMLButtonElement>('[data-testid="notifications-toggle"]')?.click());
    await flush();
    const sound = q<HTMLButtonElement>('[data-testid="notifications-sound-toggle"]');
    expect(sound?.disabled).toBe(true);
    bridge.notifications.setSettings.mockClear();
    await act(async () => sound?.click());
    expect(bridge.notifications.setSettings).not.toHaveBeenCalled();
  });
});

describe("click navigation", () => {
  it("a manager's rectangle marks it seen and opens its page", async () => {
    const bridge = await mount({ avatars: [avatar()] });
    await act(async () => q<HTMLButtonElement>('[data-testid="managers-live"] > li button')?.click());
    await flush();
    expect(bridge.managers.markSeen).toHaveBeenCalledWith("/repo#billing");
    expect(nav.navigate).toHaveBeenCalledWith({ to: "/manager/$key", params: { key: "/repo#billing" } });
  });

  it("a notification click (onOpenManager) navigates to that manager's page", async () => {
    const bridge = await mount({ avatars: [avatar()] });
    expect(bridge.notifications.onOpenManager).toHaveBeenCalledTimes(1);
    await act(async () => openCb?.("/repo#billing"));
    expect(nav.navigate).toHaveBeenCalledWith({ to: "/manager/$key", params: { key: "/repo#billing" } });
  });

  it("a window opened by a notification takes the pending key once on mount", async () => {
    const bridge = await mount({ avatars: [avatar()], pendingOpen: "/repo#billing" });
    expect(bridge.notifications.takePendingOpen).toHaveBeenCalledTimes(1);
    expect(nav.navigate).toHaveBeenCalledTimes(1);
    expect(nav.navigate).toHaveBeenCalledWith({ to: "/manager/$key", params: { key: "/repo#billing" } });
  });

  it("no pending key means no navigation on mount", async () => {
    await mount({ avatars: [avatar()], pendingOpen: null });
    expect(nav.navigate).not.toHaveBeenCalled();
  });

  it("an other session's entry opens its session page", async () => {
    await mount({ sessions: [other({ id: "s-9" })] });
    await act(async () => q<HTMLButtonElement>('[data-testid="other-session"]')?.click());
    await flush();
    expect(nav.navigate).toHaveBeenCalledWith({ to: "/session/$id", params: { id: "s-9" } });
  });

  it("unmounting unsubscribes from notification clicks", async () => {
    await mount({ avatars: [avatar()] });
    await act(async () => root?.unmount());
    root = null;
    expect(offOpen).toHaveBeenCalledTimes(1);
  });
});
