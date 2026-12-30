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
 * A readable text colour on a rectangle's fixed `#rrggbb` background. The palette is plain hex, not a
 * theme token, so the contrast is decided here: dark text on a light colour, white on a dark one. An
 * unparsable colour reads as dark (white text).
 */
export function readableTextOn(hex: string): "#000000" | "#ffffff" {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return "#ffffff";
  const n = parseInt(m[1]!, 16);
  const channel = (v: number): number => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  const lum = 0.2126 * channel((n >> 16) & 255) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255);
  // `448`: contrast against white vs against black; pick the larger. Black (not a near-black) keeps every
  // `MANAGER_PALETTE` colour at 4.5:1 or more with one of the two, so the rectangles' small text stays readable.
  return 1.05 / (lum + 0.05) >= (lum + 0.05) / 0.05 ? "#ffffff" : "#000000";
}

const STATE_LABEL: Record<ManagerAvatar["state"], string> = {
  working: "Working",
  waiting: "Waiting",
  blocked: "Blocked",
};

/** `448`: the state in words, the rectangle's second line. */
export function managerStateWord(state: ManagerAvatar["state"]): string {
  return STATE_LABEL[state];
}

/**
 * `448`: the full name the rectangle shows, cut there with an ellipsis: `#<task> <name>` for a lone-task manager,
 * else the name. The same form main's notification title uses (`managerLabel` in core, which the renderer cannot import).
 */
export function managerRectLabel(a: Pick<ManagerAvatar, "displayName" | "taskNumber">): string {
  return a.taskNumber ? `#${a.taskNumber} ${a.displayName}` : a.displayName;
}

/** `448`: the blocked-worker badge's tooltip line, or null with no blocked worker. */
export function blockedWorkersLine(a: Pick<ManagerAvatar, "blockedWorkers" | "workers">): string | null {
  if (!a.blockedWorkers) return null;
  const names = (a.workers ?? []).filter((w) => w.state === "blocked").map((w) => w.name);
  const n = a.blockedWorkers;
  return `${n} blocked worker${n === 1 ? "" : "s"}${names.length > 0 ? `: ${names.join(", ")}` : ""}`;
}

export interface TooltipRect {
  top: number;
  left: number;
  bottom: number;
  right: number;
}

/**
 * `448`: where a sidebar tooltip is drawn, in window coordinates (`position: fixed`, outside the sidebar's scrolling
 * area, which clips both axes). To the left of its entry (the sidebar sits at the window's right edge), centred on
 * it, and clamped inside the window with `margin` to spare; when the left has no room it goes to the right instead.
 */
export function railTooltipPosition(
  anchor: TooltipRect,
  size: { width: number; height: number },
  viewport: { width: number; height: number },
  gap = 8,
  margin = 8
): { top: number; left: number } {
  const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(v, Math.max(lo, hi)));
  let left = anchor.left - gap - size.width;
  if (left < margin) left = anchor.right + gap;
  left = clamp(left, margin, viewport.width - margin - size.width);
  const centre = (anchor.top + anchor.bottom) / 2;
  const top = clamp(centre - size.height / 2, margin, viewport.height - margin - size.height);
  return { top, left };
}

/**
 * One line per fact the avatar's tooltip states: epic (`435`: or the session name and its tasks), project, state,
 * `448` the blocked workers, badge or dot, the set-manager hint.
 */
export function avatarTooltipLines(a: ManagerAvatar): string[] {
  const head = a.kind === "epic" ? [`Epic: ${a.slug}`] : [`Manager: ${managerTitle(a)}`, ...managerTaskLines(a.tasks)];
  const lines = [...head, `Project: ${a.projectName}`, `State: ${STATE_LABEL[a.state]}`];
  const blocked = blockedWorkersLine(a);
  if (blocked) lines.push(blocked);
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
