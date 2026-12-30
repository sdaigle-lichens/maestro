// `448`: the desktop notification that a manager needs the user. core/manager-notifications.ts decides; this file
// shows Electron notifications, opens the manager's page on a click (a window is opened when none is), logs a
// refusal by the OS (Electron's `failed` event), and keeps the two sidebar choices in userData.

import { app, BrowserWindow, Notification } from "electron";
import path from "node:path";

import type { ManagersSnapshot, NotificationSettings } from "../core/contracts.js";
import {
  NOTIFICATION_SETTINGS_FILE,
  createNotificationDecider,
  readNotificationSettings,
  writeNotificationSettings,
  type ManagerNotification,
} from "../core/manager-notifications.js";
import { IPC_EVENTS } from "../shared/ipc.js";

const decider = createNotificationDecider();
/** Shown notifications, kept referenced until closed: one collected by the GC loses its click. */
const shown = new Set<Notification>();
/** The manager page a click asked for, until a window's renderer takes it (`notifications:takePendingOpen`). */
let pendingOpen: string | null = null;
let windowFactory: (() => BrowserWindow) | null = null;

/** index.ts hands over its window factory, so a click with no window open can open one. */
export function setWindowFactory(create: () => BrowserWindow): void {
  windowFactory = create;
}

function settingsFile(): string {
  return path.join(app.getPath("userData"), NOTIFICATION_SETTINGS_FILE);
}

/** `notifications:settings`: the stored choices (both on when the file is missing or unreadable). */
export function notificationSettings(): NotificationSettings {
  return readNotificationSettings(settingsFile());
}

/** `notifications:setSettings`: stores a change of either choice; returns what is stored now. */
export function setNotificationSettings(change: unknown): NotificationSettings {
  return writeNotificationSettings(settingsFile(), change);
}

/** `notifications:takePendingOpen`: the manager key a click asked for, once (a window opened by the click reads it). */
export function takePendingOpen(): string | null {
  const key = pendingOpen;
  pendingOpen = null;
  return key;
}

function liveWindows(): BrowserWindow[] {
  return BrowserWindow.getAllWindows().filter((w) => !w.isDestroyed());
}

/**
 * A click: brings the app forward on that manager's page. With no window open, one is opened and its renderer takes
 * the key at start (`takePendingOpen`); a loaded window gets `notifications:openManager`.
 */
export function openManagerPage(key: string): void {
  pendingOpen = key;
  const [win] = liveWindows();
  if (!win) {
    windowFactory?.();
    app.focus({ steal: true });
    return;
  }
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
  app.focus({ steal: true });
  if (!win.webContents.isDestroyed() && !win.webContents.isLoading()) {
    win.webContents.send(IPC_EVENTS.notificationsOpenManager, key);
    pendingOpen = null;
  }
}

/** Shows one notification. Not supported, a throw, or the OS's refusal (`failed`): logged, nothing else. */
export function showManagerNotification(n: ManagerNotification): void {
  try {
    if (!Notification.isSupported()) {
      console.warn("[notifications] not supported here; not shown:", n.reason, n.key);
      return;
    }
    const note = new Notification({ title: n.title, body: n.body, silent: n.silent });
    const drop = () => shown.delete(note);
    note.on("click", () => {
      drop();
      openManagerPage(n.key);
    });
    note.on("close", drop);
    note.on("failed", (_e, error) => {
      drop();
      console.error("[notifications] the system refused the notification:", n.reason, n.key, error);
    });
    shown.add(note);
    note.show();
  } catch (e) {
    console.error("[notifications] could not show the notification:", n.reason, n.key, e);
  }
}

/** After each rail refresh: shows what the decision calls for (none while a window has the focus). Never throws. */
export function notifyFromSnapshot(snapshot: ManagersSnapshot): void {
  try {
    const list = decider.decide(snapshot, {
      focused: BrowserWindow.getFocusedWindow() !== null,
      settings: notificationSettings(),
    });
    for (const n of list) showManagerNotification(n);
  } catch (e) {
    console.error("[notifications] decision failed:", e);
  }
}
