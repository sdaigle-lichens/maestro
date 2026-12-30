// `267`: the managers rail, the far-right column of the root layout beside the session pane.
//
// One avatar per live epic manager in herdr, across EVERY project (not only the open one), and `435` one per live
// non-epic manager session (lone tasks, or none yet): initials (a session manager: its latest task's number) on the
// manager's fixed colour, a tooltip with the epic (or session name and tasks) and project, the state, the big needs-you badge or the
// smaller unread dot, and the re-run set-manager hint. Below them, the OPEN project's "Not running" group,
// each with a "Copy start command" button. Without herdr the avatars give way to one "herdr isn't running"
// state; the "Not running" group still shows under it, because it needs no herdr.
//
// The app never launches a manager: the button only copies a line (main writes the clipboard).
// State comes from `useManagers()` (main-owned, survives a project switch).
//
// `443`: under them, "Other sessions": every other live Claude session (not a manager here, not a worker of a live
// manager), each opening its read-only chat and log (`/session/$id`). It works with herdr unavailable too (fresh
// heartbeats). A session that ended is not listed.

import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { CopyIcon, PlugsIcon, WarningIcon } from "@phosphor-icons/react";
import { toast } from "@repo/ui/toast";
import { useManagers } from "../utils/managers-context";
import { avatarTooltipLines, readableTextOn, startLineToasts } from "../utils/managers";
import { otherSessionInitials, otherSessionTooltipLines } from "../utils/other-sessions";
import type { ClosedManager, ManagerAvatar, OtherSession } from "../../../shared/ipc";

const STATE_DOT: Record<ManagerAvatar["state"], string> = {
  working: "bg-emerald-500",
  waiting: "bg-slate-400",
  blocked: "bg-red-500",
};

const OTHER_STATE_DOT: Record<OtherSession["state"], string> = { ...STATE_DOT, live: "bg-maestro-faint" };

/** A hover/focus tooltip that opens to the LEFT, since the rail sits at the window's right edge. */
function RailTooltip({ lines }: { lines: string[] }) {
  return (
    <span
      role="tooltip"
      className="pointer-events-none absolute right-full top-1/2 z-50 mr-2 hidden w-max max-w-[260px] -translate-y-1/2 flex-col gap-0.5 rounded-lg border border-maestro bg-maestro-elevated px-2.5 py-1.5 text-left text-[11px] leading-snug text-maestro shadow-(--shadow-1) group-hover:flex group-focus-within:flex"
    >
      {lines.map((line, i) => (
        <span key={i} className={i === 0 ? "font-semibold" : "text-maestro-muted"}>
          {line}
        </span>
      ))}
    </span>
  );
}

function Avatar({ avatar, onOpen }: { avatar: ManagerAvatar; onOpen: (a: ManagerAvatar) => void }) {
  const lines = avatarTooltipLines(avatar);
  return (
    <li className="group relative flex justify-center">
      <button
        type="button"
        data-testid="manager-avatar"
        data-key={avatar.key}
        data-state={avatar.state}
        data-needs-you={avatar.needsYou}
        data-unread={avatar.unread}
        aria-label={lines.join(". ")}
        onClick={() => onOpen(avatar)}
        style={{ backgroundColor: avatar.color, color: readableTextOn(avatar.color) }}
        className={`relative flex h-10 w-10 cursor-pointer items-center justify-center rounded-full text-[13px] font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-maestro-primary ${
          avatar.rerunSetManager ? "ring-2 ring-amber-500 ring-offset-1 ring-offset-maestro-bg" : ""
        }`}
      >
        {avatar.initials}
        <span
          aria-hidden
          data-testid="manager-state"
          className={`absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-maestro-bg ${STATE_DOT[avatar.state]} ${
            avatar.state === "working" ? "animate-pulse" : ""
          }`}
        />
        {avatar.needsYou ? (
          <span
            aria-hidden
            data-testid="manager-needs-you"
            className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full border-2 border-maestro-bg bg-red-500 px-0.5 text-[10px] font-bold leading-none text-white"
          >
            !
          </span>
        ) : avatar.unread ? (
          <span
            aria-hidden
            data-testid="manager-unread"
            className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border-2 border-maestro-bg bg-maestro-primary"
          />
        ) : null}
        {avatar.rerunSetManager ? (
          <span
            aria-hidden
            data-testid="manager-rerun-hint"
            className="absolute -bottom-1 -left-1 flex h-4 w-4 items-center justify-center rounded-full border-2 border-maestro-bg bg-amber-500 text-white"
          >
            <WarningIcon size={9} weight="bold" />
          </span>
        ) : null}
      </button>
      <RailTooltip lines={lines} />
    </li>
  );
}

function NotRunningEntry({ entry }: { entry: ClosedManager }) {
  const { copyStartLine } = useManagers();
  const [busy, setBusy] = useState(false);
  const lines = [
    `Epic: ${entry.slug}`,
    `Project: ${entry.projectName}`,
    `Not running: ${entry.openTasks} open task${entry.openTasks === 1 ? "" : "s"}`,
    "Copy start command: copies one line to run in any terminal. The app does not start the manager.",
  ];

  const copy = async (): Promise<void> => {
    setBusy(true);
    try {
      const result = await copyStartLine(entry.key);
      for (const t of startLineToasts(entry.slug, result)) {
        toast(t.message, { variant: t.variant, duration: t.variant === "success" ? 4000 : 9000 });
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <li
      data-testid="manager-not-running"
      data-key={entry.key}
      className="group relative flex flex-col items-center gap-1"
    >
      <span
        aria-hidden
        style={{ borderColor: entry.color, color: entry.color }}
        className="flex h-9 w-9 items-center justify-center rounded-full border-2 border-dashed bg-maestro text-[12px] font-semibold opacity-80"
      >
        {entry.initials}
      </span>
      <button
        type="button"
        data-testid="manager-copy-start"
        aria-label={`Copy start command for ${entry.slug}`}
        disabled={busy}
        onClick={() => void copy()}
        className="flex h-6 w-full cursor-pointer items-center justify-center gap-1 rounded-md border border-maestro bg-maestro-elevated text-[10px] font-medium text-maestro-muted hover:bg-maestro-faint hover:text-maestro disabled:cursor-wait disabled:opacity-60"
      >
        <CopyIcon size={11} aria-hidden />
        Copy
      </button>
      <RailTooltip lines={lines} />
    </li>
  );
}

function OtherSessionEntry({ session, onOpen }: { session: OtherSession; onOpen: (s: OtherSession) => void }) {
  const lines = otherSessionTooltipLines(session);
  return (
    <li className="group relative flex justify-center">
      <button
        type="button"
        data-testid="other-session"
        data-id={session.id}
        data-state={session.state}
        aria-label={`Open the chat and log of ${lines.join(". ")}`}
        onClick={() => onOpen(session)}
        className="relative flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-maestro-strong bg-maestro-elevated text-[12px] font-semibold text-maestro focus:outline-none focus-visible:ring-2 focus-visible:ring-maestro-primary"
      >
        {otherSessionInitials(session.name)}
        <span
          aria-hidden
          className={`absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-maestro-bg ${OTHER_STATE_DOT[session.state]} ${
            session.state === "working" ? "animate-pulse" : ""
          }`}
        />
      </button>
      <RailTooltip lines={lines} />
    </li>
  );
}

export default function ManagersRail() {
  const { snapshot, others, markSeen } = useManagers();
  const navigate = useNavigate();

  const open = (a: ManagerAvatar): void => {
    // Opening a manager = clicking its avatar: mark it seen (clears the dot), then go to its page.
    void markSeen(a.key);
    void navigate({ to: "/manager/$key", params: { key: a.key } });
  };

  const openOther = (s: OtherSession): void => {
    void navigate({ to: "/session/$id", params: { id: s.id } });
  };

  return (
    <aside
      data-testid="managers-rail"
      aria-label="Managers"
      className="flex h-screen w-[68px] shrink-0 flex-col items-stretch gap-3 overflow-y-auto overflow-x-visible border-l border-maestro bg-maestro px-1.5 py-3"
    >
      {snapshot === null ? null : snapshot.herdr === "unavailable" ? (
        <div
          data-testid="managers-herdr-unavailable"
          title="The managers rail reads live managers from herdr. Start herdr to see them here."
          className="flex flex-col items-center gap-1 px-0.5 text-center text-[10px] leading-tight text-maestro-muted"
        >
          <PlugsIcon size={18} aria-hidden />
          <span>herdr isn't running</span>
        </div>
      ) : snapshot.avatars.length === 0 ? (
        <p data-testid="managers-none-live" className="m-0 text-center text-[10px] leading-tight text-maestro-muted">
          No live managers
        </p>
      ) : (
        <ul data-testid="managers-live" className="m-0 flex list-none flex-col gap-3 p-0">
          {snapshot.avatars.map((a) => (
            <Avatar key={a.key} avatar={a} onOpen={open} />
          ))}
        </ul>
      )}

      {snapshot && snapshot.notRunning.length > 0 ? (
        <section data-testid="managers-not-running-group" className="flex flex-col gap-2 border-t border-maestro pt-3">
          <h2 className="m-0 text-center text-[9px] font-semibold uppercase tracking-wide text-maestro-muted">
            Not running
          </h2>
          <ul className="m-0 flex list-none flex-col gap-3 p-0">
            {snapshot.notRunning.map((entry) => (
              <NotRunningEntry key={entry.key} entry={entry} />
            ))}
          </ul>
        </section>
      ) : null}

      {others && others.sessions.length > 0 ? (
        <section data-testid="other-sessions-group" className="flex flex-col gap-2 border-t border-maestro pt-3">
          <h2 className="m-0 text-center text-[9px] font-semibold uppercase tracking-wide text-maestro-muted">
            Other sessions
          </h2>
          <ul className="m-0 flex list-none flex-col gap-3 p-0">
            {others.sessions.map((s) => (
              <OtherSessionEntry key={s.id} session={s} onOpen={openOther} />
            ))}
          </ul>
        </section>
      ) : null}
    </aside>
  );
}
