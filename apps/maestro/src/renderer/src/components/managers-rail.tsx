// `267`: the managers sidebar, the far-right column of the root layout beside the session pane.
//
// `448`: about 180 px wide, no collapse control. One rounded rectangle per live epic manager in herdr, across EVERY
// project (not only the open one), and `435` one per live non-epic manager session: its name (`displayName`; a
// lone-task manager's task number before it), cut with an ellipsis, and its state in words under it, on the manager's
// fixed colour. Badges: the big needs-you badge or the smaller unread dot, the re-run set-manager hint, and the
// blocked-worker count (`blockedWorkers`, from the snapshot). Below them, the OPEN project's "Not running" group, each
// with a "Copy start command" button. Without herdr the managers give way to one "herdr isn't running" state; the
// "Not running" group still shows under it, because it needs no herdr.
//
// Tooltips are drawn in a portal on `document.body` with `position: fixed` (`railTooltipPosition`): the sidebar
// scrolls vertically, which clips it horizontally too, so a tooltip inside it never showed. On hover and on focus.
//
// The app never launches a manager: the button only copies a line (main writes the clipboard).
// State comes from `useManagers()` (main-owned, survives a project switch).
//
// `443`: under them, "Other sessions": every other live Claude session (not a manager here, not a worker of a live
// manager), each opening its chat (`454`: with a reply box) and log (`/session/$id`), on its own colour (`color`, computed in core).
//
// `448`: the foot holds the two notification choices (notifications, their sound), outside the scrolling area, and
// the rail opens the manager page a notification click asked for.

import { useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  BellIcon,
  BellSlashIcon,
  CopyIcon,
  HandPalmIcon,
  PlugsIcon,
  SpeakerHighIcon,
  SpeakerSlashIcon,
  WarningIcon,
} from "@phosphor-icons/react";
import { toast } from "@repo/ui/toast";
import { useManagers } from "../utils/managers-context";
import { callMain } from "../utils/call-main";
import {
  avatarTooltipLines,
  managerStateWord,
  railTooltipPosition,
  readableTextOn,
  startLineToasts,
} from "../utils/managers";
import { otherSessionStateLine, otherSessionTooltipLines } from "../utils/other-sessions";
import type { ClosedManager, ManagerAvatar, NotificationSettings, OtherSession } from "../../../shared/ipc";

const STATE_DOT: Record<ManagerAvatar["state"], string> = {
  working: "bg-emerald-500",
  waiting: "bg-slate-400",
  blocked: "bg-red-500",
};

const OTHER_STATE_DOT: Record<OtherSession["state"], string> = { ...STATE_DOT, live: "bg-maestro-faint" };

/**
 * A sidebar entry with its tooltip. The tooltip is portalled to `document.body` and fixed in window coordinates, so
 * the sidebar's scroll clipping never hides it; it follows a scroll or resize while open. Escape closes it.
 */
function WithTooltip({
  lines,
  as: Tag = "li",
  className,
  style,
  children,
  ...data
}: {
  lines: string[];
  as?: "li" | "div";
  className?: string;
  style?: React.CSSProperties;
  children: React.ReactNode;
} & Record<`data-${string}`, string | boolean | undefined>) {
  const anchor = useRef<HTMLElement | null>(null);
  const tip = useRef<HTMLSpanElement | null>(null);
  const [hover, setHover] = useState(false);
  const [focus, setFocus] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const open = hover || focus;

  const place = useCallback(() => {
    const a = anchor.current;
    const t = tip.current;
    if (!a || !t) return;
    const r = a.getBoundingClientRect();
    setPos(
      railTooltipPosition(
        { top: r.top, left: r.left, bottom: r.bottom, right: r.right },
        { width: t.offsetWidth, height: t.offsetHeight },
        { width: window.innerWidth, height: window.innerHeight }
      )
    );
  }, []);

  useLayoutEffect(() => {
    if (!open) {
      setPos(null);
      return;
    }
    place();
    window.addEventListener("scroll", place, true);
    window.addEventListener("resize", place);
    return () => {
      window.removeEventListener("scroll", place, true);
      window.removeEventListener("resize", place);
    };
  }, [open, place, lines]);

  return (
    <Tag
      ref={(el: HTMLElement | null) => {
        anchor.current = el;
      }}
      className={className}
      style={style}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      onFocus={() => setFocus(true)}
      onBlur={(e: React.FocusEvent) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFocus(false);
      }}
      onKeyDown={(e: React.KeyboardEvent) => {
        if (e.key === "Escape") {
          setHover(false);
          setFocus(false);
        }
      }}
      {...data}
    >
      {children}
      {open
        ? createPortal(
            <span
              ref={tip}
              role="tooltip"
              data-testid="rail-tooltip"
              style={{
                position: "fixed",
                top: pos?.top ?? 0,
                left: pos?.left ?? 0,
                visibility: pos ? "visible" : "hidden",
              }}
              className="pointer-events-none z-50 flex w-max max-w-[280px] flex-col gap-0.5 rounded-lg border border-maestro bg-maestro-elevated px-2.5 py-1.5 text-left text-[11px] leading-snug break-words text-maestro shadow-(--shadow-1)"
            >
              {lines.map((line, i) => (
                <span key={i} className={i === 0 ? "font-semibold" : "text-maestro-muted"}>
                  {line}
                </span>
              ))}
            </span>,
            document.body
          )
        : null}
    </Tag>
  );
}

function StateDot({ state, className }: { state: OtherSession["state"]; className?: string }) {
  return (
    <span
      aria-hidden
      data-testid="manager-state"
      className={`h-2.5 w-2.5 shrink-0 rounded-full border-2 border-white/90 ${OTHER_STATE_DOT[state]} ${
        state === "working" ? "animate-pulse" : ""
      } ${className ?? ""}`}
    />
  );
}

function ManagerRect({ avatar, onOpen }: { avatar: ManagerAvatar; onOpen: (a: ManagerAvatar) => void }) {
  const lines = avatarTooltipLines(avatar);
  const text = readableTextOn(avatar.color);
  return (
    <WithTooltip lines={lines} className="relative">
      <button
        type="button"
        data-testid="manager-avatar"
        data-key={avatar.key}
        data-state={avatar.state}
        data-needs-you={avatar.needsYou}
        data-unread={avatar.unread}
        data-blocked-workers={avatar.blockedWorkers}
        aria-label={lines.join(". ")}
        onClick={() => onOpen(avatar)}
        style={{ backgroundColor: avatar.color, color: text }}
        className={`relative flex w-full min-w-0 cursor-pointer flex-col items-stretch gap-0.5 rounded-lg px-2.5 py-1.5 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-maestro-primary focus-visible:ring-offset-1 focus-visible:ring-offset-maestro-bg ${
          avatar.rerunSetManager ? "ring-2 ring-amber-500 ring-offset-1 ring-offset-maestro-bg" : ""
        }`}
      >
        <span
          data-testid="manager-name"
          className="flex min-w-0 items-baseline gap-1 pr-3 text-[12px] font-semibold leading-tight"
        >
          {avatar.taskNumber ? (
            <span data-testid="manager-task-number" className="shrink-0">
              #{avatar.taskNumber}
            </span>
          ) : null}
          <span className="min-w-0 truncate">{avatar.displayName}</span>
        </span>
        <span className="flex min-w-0 items-center gap-1.5 text-[11px] font-medium leading-tight">
          <StateDot state={avatar.state} />
          <span data-testid="manager-state-word" className="min-w-0 truncate">
            {managerStateWord(avatar.state)}
          </span>
          {avatar.blockedWorkers > 0 ? (
            <span
              aria-hidden
              data-testid="manager-blocked-workers"
              className="ml-auto flex shrink-0 items-center gap-0.5 rounded-full border border-red-500 bg-white px-1.5 text-[10px] font-bold leading-4 text-red-700"
            >
              <HandPalmIcon size={10} weight="fill" />
              {avatar.blockedWorkers}
            </span>
          ) : null}
        </span>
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
    </WithTooltip>
  );
}

function NotRunningEntry({ entry }: { entry: ClosedManager }) {
  const { copyStartLine } = useManagers();
  const [busy, setBusy] = useState(false);
  const tasks = `${entry.openTasks} open task${entry.openTasks === 1 ? "" : "s"}`;
  const lines = [
    `Epic: ${entry.slug}`,
    `Project: ${entry.projectName}`,
    `Not running: ${tasks}`,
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
    <WithTooltip
      lines={lines}
      data-testid="manager-not-running"
      data-key={entry.key}
      style={{ borderColor: entry.color }}
      className="relative flex min-w-0 flex-col gap-1 rounded-lg border-2 border-dashed bg-maestro px-2.5 py-1.5"
    >
      {/* The colour marks the dashed border only: palette text on the theme background is not readable on every colour. */}
      <span className="flex min-w-0 flex-col gap-0.5">
        <span
          data-testid="manager-name"
          className="min-w-0 truncate text-[12px] font-semibold leading-tight text-maestro"
        >
          {entry.slug}
        </span>
        <span className="min-w-0 truncate text-[11px] leading-tight text-maestro-muted">Not running · {tasks}</span>
      </span>
      <button
        type="button"
        data-testid="manager-copy-start"
        aria-label={`Copy start command for ${entry.slug}`}
        disabled={busy}
        onClick={() => void copy()}
        className="flex h-6 w-full cursor-pointer items-center justify-center gap-1 rounded-md border border-maestro bg-maestro-elevated text-[11px] font-medium text-maestro-muted hover:bg-maestro-faint hover:text-maestro focus:outline-none focus-visible:ring-2 focus-visible:ring-maestro-primary disabled:cursor-wait disabled:opacity-60"
      >
        <CopyIcon size={11} aria-hidden />
        Copy start command
      </button>
    </WithTooltip>
  );
}

function OtherSessionEntry({ session, onOpen }: { session: OtherSession; onOpen: (s: OtherSession) => void }) {
  const lines = otherSessionTooltipLines(session);
  return (
    <WithTooltip lines={lines} className="relative">
      <button
        type="button"
        data-testid="other-session"
        data-id={session.id}
        data-state={session.state}
        aria-label={`Open the chat and log of ${lines.join(". ")}`}
        onClick={() => onOpen(session)}
        style={{ backgroundColor: session.color, color: readableTextOn(session.color) }}
        className="relative flex w-full min-w-0 cursor-pointer flex-col items-stretch gap-0.5 rounded-lg px-2.5 py-1.5 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-maestro-primary focus-visible:ring-offset-1 focus-visible:ring-offset-maestro-bg"
      >
        <span data-testid="other-session-name" className="min-w-0 truncate text-[12px] font-semibold leading-tight">
          {session.name}
        </span>
        <span className="flex min-w-0 items-center gap-1.5 text-[11px] font-medium leading-tight">
          <StateDot state={session.state} />
          <span className="min-w-0 truncate">{otherSessionStateLine(session)}</span>
        </span>
      </button>
    </WithTooltip>
  );
}

/** `448`: the two notification choices. Both read once on mount; a failed write keeps what is shown. */
function NotificationToggles() {
  const [settings, setSettings] = useState<NotificationSettings | null>(null);
  useEffect(() => {
    let cancelled = false;
    void callMain(() => window.maestro.notifications.settings()).then((res) => {
      if (!cancelled && res.ok) setSettings(res.value);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const change = async (next: Partial<NotificationSettings>): Promise<void> => {
    const res = await callMain(() => window.maestro.notifications.setSettings(next));
    if (res.ok) setSettings(res.value);
    else toast(`The notification setting was not saved: ${res.error}`, { variant: "error", duration: 9000 });
  };

  const on = settings?.notifications ?? false;
  const sound = settings?.sound ?? false;
  const button =
    "flex h-7 flex-1 cursor-pointer items-center justify-center gap-1 rounded-md border border-maestro text-[11px] font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-maestro-primary disabled:cursor-default disabled:opacity-50";
  const pressed = (p: boolean): string =>
    p ? "bg-maestro-elevated text-maestro" : "bg-maestro text-maestro-muted hover:bg-maestro-faint";

  return (
    <div data-testid="notification-toggles" className="flex shrink-0 gap-1.5 border-t border-maestro px-2 py-2">
      <WithTooltip
        as="div"
        className="flex flex-1"
        lines={[
          on ? "Notifications on" : "Notifications off",
          "A desktop notification when a manager needs you or one of its workers is blocked, while no app window has the focus.",
        ]}
      >
        <button
          type="button"
          data-testid="notifications-toggle"
          aria-pressed={on}
          aria-label={on ? "Notifications on: turn off" : "Notifications off: turn on"}
          disabled={settings === null}
          onClick={() => void change({ notifications: !on })}
          className={`${button} ${pressed(on)}`}
        >
          {on ? <BellIcon size={13} aria-hidden /> : <BellSlashIcon size={13} aria-hidden />}
          Alerts
        </button>
      </WithTooltip>
      <WithTooltip
        as="div"
        className="flex flex-1"
        lines={[
          sound ? "Sound on" : "Sound off",
          on ? "The system's notification sound plays with each notification." : "Applies when notifications are on.",
        ]}
      >
        <button
          type="button"
          data-testid="notifications-sound-toggle"
          aria-pressed={sound}
          aria-label={sound ? "Notification sound on: turn off" : "Notification sound off: turn on"}
          disabled={settings === null || !on}
          onClick={() => void change({ sound: !sound })}
          className={`${button} ${pressed(sound && on)}`}
        >
          {sound ? <SpeakerHighIcon size={13} aria-hidden /> : <SpeakerSlashIcon size={13} aria-hidden />}
          Sound
        </button>
      </WithTooltip>
    </div>
  );
}

export default function ManagersRail() {
  const { snapshot, others, markSeen } = useManagers();
  const navigate = useNavigate();

  const openKey = useCallback(
    (key: string): void => {
      // Opening a manager = clicking its rectangle: mark it seen (clears the dot), then go to its page.
      void markSeen(key);
      void navigate({ to: "/manager/$key", params: { key } });
    },
    [markSeen, navigate]
  );
  const open = (a: ManagerAvatar): void => openKey(a.key);

  // `448`: a notification click. A window the click opened takes the key once; a loaded one gets the event.
  useEffect(() => {
    let cancelled = false;
    const off = window.maestro.notifications.onOpenManager((key) => {
      if (!cancelled) openKey(key);
    });
    void callMain(() => window.maestro.notifications.takePendingOpen()).then((res) => {
      if (!cancelled && res.ok && res.value) openKey(res.value);
    });
    return () => {
      cancelled = true;
      off();
    };
  }, [openKey]);

  const openOther = (s: OtherSession): void => {
    void navigate({ to: "/session/$id", params: { id: s.id } });
  };

  return (
    <aside
      data-testid="managers-rail"
      aria-label="Managers"
      className="flex h-screen w-[180px] shrink-0 flex-col border-l border-maestro bg-maestro"
    >
      <div
        data-testid="managers-rail-scroll"
        className="flex min-h-0 flex-1 flex-col items-stretch gap-3 overflow-y-auto px-2 py-3"
      >
        {snapshot === null ? null : snapshot.herdr === "unavailable" ? (
          <div
            data-testid="managers-herdr-unavailable"
            title="The managers sidebar reads live managers from herdr. Start herdr to see them here."
            className="flex flex-col items-center gap-1 px-0.5 text-center text-[11px] leading-tight text-maestro-muted"
          >
            <PlugsIcon size={18} aria-hidden />
            <span>herdr isn't running</span>
          </div>
        ) : snapshot.avatars.length === 0 ? (
          <p data-testid="managers-none-live" className="m-0 text-center text-[11px] leading-tight text-maestro-muted">
            No live managers
          </p>
        ) : (
          <ul data-testid="managers-live" className="m-0 flex list-none flex-col gap-2 p-0">
            {snapshot.avatars.map((a) => (
              <ManagerRect key={a.key} avatar={a} onOpen={open} />
            ))}
          </ul>
        )}

        {snapshot && snapshot.notRunning.length > 0 ? (
          <section
            data-testid="managers-not-running-group"
            className="flex flex-col gap-2 border-t border-maestro pt-3"
          >
            <h2 className="m-0 text-[10px] font-semibold uppercase tracking-wide text-maestro-muted">Not running</h2>
            <ul className="m-0 flex list-none flex-col gap-2 p-0">
              {snapshot.notRunning.map((entry) => (
                <NotRunningEntry key={entry.key} entry={entry} />
              ))}
            </ul>
          </section>
        ) : null}

        {others && others.sessions.length > 0 ? (
          <section data-testid="other-sessions-group" className="flex flex-col gap-2 border-t border-maestro pt-3">
            <h2 className="m-0 text-[10px] font-semibold uppercase tracking-wide text-maestro-muted">Other sessions</h2>
            <ul className="m-0 flex list-none flex-col gap-2 p-0">
              {others.sessions.map((s) => (
                <OtherSessionEntry key={s.id} session={s} onOpen={openOther} />
              ))}
            </ul>
          </section>
        ) : null}
      </div>
      <NotificationToggles />
    </aside>
  );
}
