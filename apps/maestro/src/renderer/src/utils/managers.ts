// `267`: pure helpers behind the managers rail. No React, no IPC: the rail and its provider call these.

import type { ManagerAvatar, ManagerStartLine, ManagerTaskRef } from "../../../shared/ipc";

/** `435`: what names a manager: its epic slug, or for a non-epic (session) manager its session name. */
export function managerTitle(m: { kind: "epic" | "session"; slug: string; sessionName: string | null }): string {
  return m.kind === "epic" ? m.slug : (m.sessionName ?? "Manager");
}

/**
 * `435`: a session manager's tasks as lines: the latest task's number and title, then the other tasks' numbers.
 * One "No task yet" line when it manages none.
 */
export function managerTaskLines(tasks: readonly ManagerTaskRef[]): string[] {
  const [latest, ...others] = tasks;
  if (!latest) return ["No task yet"];
  const lines = [`Task ${latest.number}: ${latest.title}`];
  if (others.length > 0) lines.push(`Other tasks: ${others.map((t) => t.number).join(", ")}`);
  return lines;
}

/**
 * A readable initials colour on an avatar's fixed `#rrggbb` background. The palette is plain hex, not a
 * theme token, so the contrast is decided here: dark text on a light colour, white on a dark one. An
 * unparsable colour reads as dark (white text).
 */
export function readableTextOn(hex: string): "#111827" | "#ffffff" {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return "#ffffff";
  const n = parseInt(m[1]!, 16);
  const channel = (v: number): number => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  const lum = 0.2126 * channel((n >> 16) & 255) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255);
  // Contrast against white vs against near-black; pick the larger.
  return 1.05 / (lum + 0.05) >= (lum + 0.05) / 0.06 ? "#ffffff" : "#111827";
}

const STATE_LABEL: Record<ManagerAvatar["state"], string> = {
  working: "Working",
  waiting: "Waiting",
  blocked: "Blocked",
};

/**
 * One line per fact the avatar's tooltip states: epic (`435`: or the session name and its tasks), project, state,
 * badge or dot, the set-manager hint.
 */
export function avatarTooltipLines(a: ManagerAvatar): string[] {
  const head = a.kind === "epic" ? [`Epic: ${a.slug}`] : [`Manager: ${managerTitle(a)}`, ...managerTaskLines(a.tasks)];
  const lines = [...head, `Project: ${a.projectName}`, `State: ${STATE_LABEL[a.state]}`];
  if (a.needsYou) lines.push(needsYouLine(a));
  else if (a.unread) lines.push("New messages since you last opened it");
  if (a.rerunSetManager) lines.push("Found by its pane title: re-run set-manager in this session");
  return lines;
}

/**
 * The tooltip's needs-you line. `445`: an approval under herdr's `idle` or `done` is known from the transcript
 * alone (`approvalPending`: the one pending call is a marked approval question); the rail reads no screen, so the
 * line names that source.
 */
function needsYouLine(a: ManagerAvatar): string {
  if (a.state === "blocked") return "Needs you: blocked";
  if (a.approvalPending) return "Needs you: an approval is waiting (from the transcript)";
  return "Needs you: a question is waiting for your answer";
}

export interface RailToast {
  message: string;
  variant: "success" | "error" | "warning";
}

/**
 * What the rail says after "Copy start command". `ok`: the copied line, then each notice main returned
 * (copied without the channel flag and why, the channel confirmation dialog, a blocked channel). `live`:
 * nothing was copied, the manager is already running. `error`: nothing was copied.
 */
export function startLineToasts(slug: string, result: ManagerStartLine): RailToast[] {
  if (result.ok) {
    return [
      { message: `Copied the start command for ${slug}: ${result.line}`, variant: "success" },
      ...result.notices.map((message) => ({ message, variant: "warning" as const })),
    ];
  }
  if (result.reason === "live") {
    return [
      {
        message: `Nothing copied: the manager of ${slug} is already running.${result.message ? ` ${result.message}` : ""}`,
        variant: "warning",
      },
    ];
  }
  return [{ message: `Nothing copied for ${slug}: ${result.message}`, variant: "error" }];
}
