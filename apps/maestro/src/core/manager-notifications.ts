// `448`: when the desktop app notifies that a manager needs the user. Pure decisions over the rail's snapshots, plus
// the two sidebar choices' file. main (src/main/notifications.ts) shows what `decide` returns with Electron.
//
// Rules:
// - The baseline is the first snapshot with herdr `ok`: nothing already present in it notifies. A snapshot with herdr
//   `unavailable` is ignored (it neither sets the baseline nor changes any state), and a manager or worker missing
//   from a snapshot keeps its last state.
// - An open question or a pending approval notifies once per id (the question's message id, the approval's tool call
//   id: `ManagerAvatar.questionId`, `approvalId`): an id already notified, seen in the baseline or seen while
//   notifications were held back never notifies again. An id that disappears for a read (an older transcript view)
//   and comes back is the same id.
// - `blocked`, for a manager or one of its workers (`ManagerAvatar.workers`), notifies when herdr reports it after
//   another status (or for one first seen after the baseline); it re-arms when herdr reports another status.
// - Nothing is shown while an app window has the focus, or with notifications off; what happened meanwhile is
//   consumed, never shown later. Sound off: shown silently.
// - Text names the manager, the project and the reason, never message text.

import fs from "node:fs";
import path from "node:path";

import type { ManagerAvatar, ManagersSnapshot, NotificationSettings } from "./contracts.js";

export type NotificationReason = "question" | "approval" | "blocked" | "worker-blocked";

/** One notification to show. `key` is the manager's: a click opens its page. */
export interface ManagerNotification {
  key: string;
  reason: NotificationReason;
  /** The worker's recorded name for `worker-blocked`, else null. */
  worker: string | null;
  title: string;
  body: string;
  /** True when the sound is off: the notification is shown without the system's sound. */
  silent: boolean;
}

export interface NotificationContext {
  /** An app window has the focus. */
  focused: boolean;
  settings: NotificationSettings;
}

/** The rectangle's name as the notification says it: the task number first when there is one. */
export function managerLabel(avatar: Pick<ManagerAvatar, "displayName" | "taskNumber">): string {
  return avatar.taskNumber ? `#${avatar.taskNumber} ${avatar.displayName}` : avatar.displayName;
}

const REASON_TEXT: Record<Exclude<NotificationReason, "worker-blocked">, string> = {
  question: "asks you a question",
  approval: "waits for your approval",
  blocked: "is blocked",
};

/** The title and body of one notification: the manager, the project and the reason. Never message text. */
export function notificationText(
  avatar: Pick<ManagerAvatar, "displayName" | "taskNumber" | "projectName">,
  reason: NotificationReason,
  worker: string | null
): { title: string; body: string } {
  const label = managerLabel(avatar);
  const why = reason === "worker-blocked" ? `its worker ${worker ?? "?"} is blocked` : REASON_TEXT[reason];
  return { title: `${label} needs you`, body: `${avatar.projectName}: ${label} ${why}.` };
}

interface ManagerMemory {
  state: ManagerAvatar["state"];
  /** Question and approval ids already notified, in the baseline, or consumed while held back. */
  ids: Set<string>;
  /** Worker name -> its last state. */
  workers: Map<string, ManagerAvatar["state"]>;
}

export interface NotificationDecider {
  /** The notifications one snapshot calls for (none while held back), updating the memory. */
  decide(snapshot: ManagersSnapshot, ctx: NotificationContext): ManagerNotification[];
}

/** One decider per app run: memory only, so a restart takes a new baseline. */
export function createNotificationDecider(): NotificationDecider {
  const managers = new Map<string, ManagerMemory>();
  let baselined = false;

  return {
    decide(snapshot, ctx) {
      if (snapshot.herdr !== "ok") return [];
      const found: Array<{ avatar: ManagerAvatar; reason: NotificationReason; worker: string | null }> = [];
      for (const avatar of snapshot.avatars) {
        const memory = managers.get(avatar.key);
        const ids = memory?.ids ?? new Set<string>();
        const workers = memory?.workers ?? new Map<string, ManagerAvatar["state"]>();
        if (avatar.questionId !== null && !ids.has(avatar.questionId)) {
          ids.add(avatar.questionId);
          found.push({ avatar, reason: "question", worker: null });
        }
        if (avatar.approvalId !== null && !ids.has(avatar.approvalId)) {
          ids.add(avatar.approvalId);
          found.push({ avatar, reason: "approval", worker: null });
        }
        if (avatar.state === "blocked" && memory?.state !== "blocked")
          found.push({ avatar, reason: "blocked", worker: null });
        for (const w of avatar.workers ?? []) {
          if (w.state === "blocked" && workers.get(w.name) !== "blocked")
            found.push({ avatar, reason: "worker-blocked", worker: w.name });
          workers.set(w.name, w.state);
        }
        managers.set(avatar.key, { state: avatar.state, ids, workers });
      }
      const first = !baselined;
      baselined = true;
      if (first || ctx.focused || !ctx.settings.notifications) return [];
      return found.map(({ avatar, reason, worker }) => ({
        key: avatar.key,
        reason,
        worker,
        ...notificationText(avatar, reason, worker),
        silent: !ctx.settings.sound,
      }));
    },
  };
}

// ── the two choices, kept in userData ───────────────────────────────────────────────────────────────

/** The file's name under the app's userData folder. */
export const NOTIFICATION_SETTINGS_FILE = "notification-settings.json";

export const DEFAULT_NOTIFICATION_SETTINGS: NotificationSettings = { notifications: true, sound: true };

/** The stored choices. Missing, unreadable or malformed reads as both on; a non-boolean field reads as on. */
export function readNotificationSettings(file: string): NotificationSettings {
  let doc: unknown;
  try {
    doc = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return { ...DEFAULT_NOTIFICATION_SETTINGS };
  }
  const d = doc && typeof doc === "object" && !Array.isArray(doc) ? (doc as Record<string, unknown>) : {};
  return {
    notifications: typeof d.notifications === "boolean" ? d.notifications : true,
    sound: typeof d.sound === "boolean" ? d.sound : true,
  };
}

/**
 * Stores a change of either choice (a field that is not a boolean is ignored) over the stored ones, atomically (temp
 * file, then rename). Returns what is stored now.
 */
export function writeNotificationSettings(file: string, change: unknown): NotificationSettings {
  const c = change && typeof change === "object" ? (change as Record<string, unknown>) : {};
  const current = readNotificationSettings(file);
  const next: NotificationSettings = {
    notifications: typeof c.notifications === "boolean" ? c.notifications : current.notifications,
    sound: typeof c.sound === "boolean" ? c.sound : current.sound,
  };
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(next, null, 2) + "\n");
  fs.renameSync(tmp, file);
  return next;
}
