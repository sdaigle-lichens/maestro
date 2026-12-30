// `448`: the desktop notification's main side (src/main/notifications.ts) and its IPC handlers, through the REAL
// registerIpc() and the real decider. Only the electron module is replaced (a Notification recorder, windows and the
// app's userData folder). Covers the shown text, the OS refusal logged, a click with and without a window, the focus
// rule of notifyFromSnapshot, and the settings channels.

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const st = vi.hoisted(() => ({
  supported: true,
  created: [] as Array<{
    opts: Record<string, unknown>;
    listeners: Map<string, (...a: unknown[]) => void>;
    shown: number;
  }>,
  handlers: new Map<string, (...args: unknown[]) => unknown>(),
  windows: [] as Array<Record<string, unknown>>,
  focused: null as unknown,
  userData: "",
}));

vi.mock("electron", () => {
  const noop = () => undefined;
  class Notification {
    static isSupported() {
      return st.supported;
    }
    private rec: (typeof st.created)[number];
    constructor(opts: Record<string, unknown>) {
      this.rec = { opts, listeners: new Map(), shown: 0 };
      st.created.push(this.rec);
    }
    on(ev: string, fn: (...a: unknown[]) => void) {
      this.rec.listeners.set(ev, fn);
      return this;
    }
    show() {
      this.rec.shown += 1;
    }
  }
  return {
    Notification,
    ipcMain: {
      handle: (ch: string, fn: (...a: unknown[]) => unknown) => st.handlers.set(ch, fn),
      on: noop,
      removeHandler: noop,
      removeAllListeners: noop,
    },
    BrowserWindow: {
      getAllWindows: () => st.windows,
      getFocusedWindow: () => st.focused,
      fromWebContents: () => null,
    },
    dialog: {},
    shell: {},
    app: {
      getPath: () => st.userData,
      getVersion: () => "0.0.0",
      on: noop,
      quit: noop,
      isPackaged: false,
      focus: noop,
    },
  };
});

import { registerIpc } from "../../src/main/ipc.js";
import {
  openManagerPage,
  setWindowFactory,
  showManagerNotification,
  takePendingOpen,
  notifyFromSnapshot,
} from "../../src/main/notifications.js";
import { IPC, IPC_EVENTS } from "../../src/shared/ipc.js";
import type { ManagerNotification } from "../../src/core/manager-notifications.js";

const N: ManagerNotification = {
  key: "/r#billing",
  reason: "question",
  worker: null,
  title: "billing needs you",
  body: "alpha: billing asks you a question.",
  silent: false,
};

function win(over: Record<string, unknown> = {}) {
  const sent: unknown[][] = [];
  const w = {
    isDestroyed: () => false,
    isMinimized: () => false,
    restore: vi.fn(),
    show: vi.fn(),
    focus: vi.fn(),
    webContents: {
      isDestroyed: () => false,
      isLoading: () => false,
      send: (...args: unknown[]) => sent.push(args),
    },
    sent,
    ...over,
  };
  return w as typeof w & { sent: unknown[][] };
}

let dir: string;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "notif-main-448-"));
  st.userData = dir;
  st.supported = true;
  st.created.length = 0;
  st.windows = [];
  st.focused = null;
  while (takePendingOpen() !== null) {
    /* drain a pending key left by an earlier case */
  }
  registerIpc();
});
afterEach(() => {
  setWindowFactory(() => {
    throw new Error("unset");
  });
  fs.rmSync(dir, { recursive: true, force: true });
  vi.restoreAllMocks();
});

describe("showing a notification", () => {
  it("creates an Electron Notification with the title, body and the silent flag, and shows it", () => {
    showManagerNotification({ ...N, silent: true });
    expect(st.created).toHaveLength(1);
    expect(st.created[0].opts).toEqual({
      title: "billing needs you",
      body: "alpha: billing asks you a question.",
      silent: true,
    });
    expect(st.created[0].shown).toBe(1);
  });

  it("the OS refusal (the failed event) is logged with the reason, and nothing else happens", () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => undefined);
    showManagerNotification(N);
    st.created[0].listeners.get("failed")!({}, "denied by macOS");
    expect(err).toHaveBeenCalledWith(
      "[notifications] the system refused the notification:",
      "question",
      "/r#billing",
      "denied by macOS"
    );
  });

  it("a platform where notifications are not supported is logged and nothing is constructed", () => {
    st.supported = false;
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    showManagerNotification(N);
    expect(st.created).toHaveLength(0);
    expect(warn).toHaveBeenCalled();
  });
});

describe("a click opens that manager's page", () => {
  it("with no window open: the window factory runs and the key is handed to the new window once", () => {
    const factory = vi.fn(() => win() as never);
    setWindowFactory(factory as never);
    showManagerNotification(N);
    st.created[0].listeners.get("click")!();
    expect(factory).toHaveBeenCalledTimes(1);
    expect(takePendingOpen()).toBe("/r#billing");
    expect(takePendingOpen()).toBeNull();
  });

  it("with a loaded window: it is shown and focused, the page is sent, and nothing stays pending", () => {
    const w = win();
    st.windows = [w];
    openManagerPage("/r#billing");
    expect(w.show).toHaveBeenCalled();
    expect(w.focus).toHaveBeenCalled();
    expect(w.sent).toEqual([[IPC_EVENTS.notificationsOpenManager, "/r#billing"]]);
    expect(takePendingOpen()).toBeNull();
  });

  it("with a window still loading: the key is kept for takePendingOpen and nothing is sent yet", () => {
    const w = win({ webContents: { isDestroyed: () => false, isLoading: () => true, send: vi.fn() } });
    st.windows = [w];
    openManagerPage("/r#billing");
    expect(
      (w as unknown as { webContents: { send: ReturnType<typeof vi.fn> } }).webContents.send
    ).not.toHaveBeenCalled();
    expect(takePendingOpen()).toBe("/r#billing");
  });

  it("a minimised window is restored before it is shown", () => {
    const w = win({ isMinimized: () => true });
    st.windows = [w];
    openManagerPage("/r#billing");
    expect(w.restore).toHaveBeenCalled();
  });
});

describe("notifyFromSnapshot: the focus rule and the settings", () => {
  const ok = (questionId: string | null) =>
    ({
      herdr: "ok",
      avatars: [
        {
          key: "/r#billing",
          displayName: "billing",
          taskNumber: null,
          projectName: "alpha",
          state: "working",
          questionId,
          approvalId: null,
          workers: [],
        },
      ],
    }) as never;

  it("the first ok snapshot is the baseline and shows nothing; a later question shows one notification", () => {
    notifyFromSnapshot(ok(null));
    expect(st.created).toHaveLength(0);
    notifyFromSnapshot(ok("q1"));
    expect(st.created).toHaveLength(1);
    expect(st.created[0].opts.silent).toBe(false);
  });

  it("with a window focused (getFocusedWindow is not null) the question is dropped, not shown later", () => {
    notifyFromSnapshot(ok(null));
    st.focused = win();
    notifyFromSnapshot(ok("q2"));
    expect(st.created).toHaveLength(0);
    st.focused = null;
    notifyFromSnapshot(ok("q2"));
    expect(st.created).toHaveLength(0);
  });

  it("with the sound off in the stored choices the notification is shown silent", () => {
    fs.writeFileSync(path.join(dir, "notification-settings.json"), JSON.stringify({ sound: false }));
    notifyFromSnapshot(ok(null));
    notifyFromSnapshot(ok("q3"));
    expect(st.created).toHaveLength(1);
    expect(st.created[0].opts.silent).toBe(true);
  });
});

describe("the settings channels through registerIpc", () => {
  it("notifications:settings reads both on when the file is missing", async () => {
    expect(await st.handlers.get(IPC.notificationsSettings)!()).toEqual({ notifications: true, sound: true });
  });

  it("setSettings stores one choice, the other stays, and a re-read (a restart) returns them", async () => {
    const set = st.handlers.get(IPC.notificationsSetSettings)!;
    expect(await set({}, { notifications: false })).toEqual({ notifications: false, sound: true });
    expect(await set({}, { sound: false })).toEqual({ notifications: false, sound: false });
    expect(await st.handlers.get(IPC.notificationsSettings)!()).toEqual({ notifications: false, sound: false });
  });

  it("setSettings with a non-object changes nothing", async () => {
    const set = st.handlers.get(IPC.notificationsSetSettings)!;
    expect(await set({}, "x")).toEqual({ notifications: true, sound: true });
    expect(await set({}, [1, 2])).toEqual({ notifications: true, sound: true });
  });

  it("an unreadable settings file reads as both on", async () => {
    fs.writeFileSync(path.join(dir, "notification-settings.json"), "{{{");
    expect(await st.handlers.get(IPC.notificationsSettings)!()).toEqual({ notifications: true, sound: true });
  });
});
