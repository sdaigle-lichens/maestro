// `443`: a chat view's Log tab: one session's log, and only that one. Main resolves the session's log folder from
// `logRef` (a manager key, a worker's name, an other session's id; never a path) and tails it while this view is
// mounted: one tail per window, so only the open Log tab is tailed (a new open replaces it, unmount closes it). The
// pushes are folded by `reduceLogTail`; the panes adapt to the width the tab has (`logPaneLayout`).

import { useEffect, useReducer, useRef, useState } from "react";
import { ScrollIcon } from "@phosphor-icons/react";
import SessionLogPanes from "./session-log-panes";
import { callMain } from "../utils/call-main";
import {
  initialLogTail,
  logGoneMessage,
  logPaneLayout,
  reduceLogTail,
  sessionLogRefKey,
  type LogPaneLayout,
} from "../utils/session-log-tail";
import type { SessionLogRef } from "../../../shared/ipc";

interface SessionLogPanelProps {
  logRef: SessionLogRef;
  /** Root the log's paths are shown relative to. */
  cwd?: string;
  /** Main says the worker finished: the page closes its tab with `message`. */
  onFinished?: (message: string) => void;
}

/** A new ref is a new open with a fresh state: the view remounts per ref. */
export default function SessionLogPanel(props: SessionLogPanelProps) {
  return <SessionLogTail key={sessionLogRefKey(props.logRef)} {...props} />;
}

function SessionLogTail({ logRef, cwd = "", onFinished }: SessionLogPanelProps) {
  const refKey = sessionLogRefKey(logRef);
  const [state, dispatch] = useReducer(reduceLogTail, undefined, initialLogTail);
  const onFinishedRef = useRef(onFinished);
  onFinishedRef.current = onFinished;

  useEffect(() => {
    const ref = JSON.parse(refKey) as SessionLogRef;
    let live = true;
    let token: number | null = null;
    // Subscribe first: main may push the first `init` before `open` answers (`reduceLogTail` holds it).
    const off = window.maestro.sessionLog.subscribe({
      onInit: (payload) => dispatch({ type: "init", payload }),
      onEntries: (payload) => dispatch({ type: "entries", payload }),
      onGone: (payload) => dispatch({ type: "gone", payload }),
    });
    void callMain(() => window.maestro.sessionLog.open(ref)).then((res) => {
      if (!res.ok) {
        if (live) dispatch({ type: "refused", message: `Could not open the log: ${res.error}` });
        return;
      }
      const result = res.value;
      if (result.ok) {
        token = result.token;
        // Unmounted before `open` answered: stop the tail it started.
        if (!live) void callMain(() => window.maestro.sessionLog.close(result.token));
        else dispatch({ type: "opened", token: result.token });
        return;
      }
      if (!live) return;
      if (result.reason === "finished" && onFinishedRef.current) onFinishedRef.current(result.message);
      else dispatch({ type: "refused", message: result.message });
    });
    return () => {
      live = false;
      off();
      if (token !== null) {
        const t = token;
        void callMain(() => window.maestro.sessionLog.close(t));
      }
    };
  }, [refKey]);

  // The width the tab has, not the window's: the session pane and the rail take part of it.
  const box = useRef<HTMLDivElement>(null);
  const [layout, setLayout] = useState<LogPaneLayout>("three");
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = (): void => setLayout(logPaneLayout(el.getBoundingClientRect().width));
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const hasLog = state.status === "live" || (state.status === "gone" && state.entries.length > 0);

  return (
    <div
      ref={box}
      data-testid="session-log-panel"
      data-status={state.status}
      data-layout={layout}
      className="flex min-h-0 min-w-0 flex-1 flex-col border-t border-maestro"
    >
      {state.truncated && hasLog ? (
        <p data-testid="session-log-truncated" className="m-0 px-4 py-1 text-center text-xs text-maestro-muted">
          The log is very large: only its newest part is shown.
        </p>
      ) : null}
      {state.status === "gone" && state.gone && hasLog ? (
        <p
          data-testid="session-log-gone"
          role="status"
          className="m-0 px-4 py-1 text-center text-xs text-maestro-muted"
        >
          {logGoneMessage(state.gone)}
        </p>
      ) : null}
      {hasLog ? (
        state.entries.length === 0 ? (
          <Notice testId="session-log-empty" text="Nothing logged for this session yet." />
        ) : (
          <SessionLogPanes entries={state.entries} layout={layout} live={state.status === "live"} cwd={cwd} />
        )
      ) : state.status === "opening" ? (
        <Notice testId="session-log-opening" text="Opening the log…" />
      ) : state.status === "refused" ? (
        <Notice testId="session-log-refused" text={state.message ?? "Could not open the log."} danger />
      ) : (
        <Notice testId="session-log-unavailable" text={logGoneMessage(state.gone ?? "missing")} />
      )}
    </div>
  );
}

function Notice({ testId, text, danger = false }: { testId: string; text: string; danger?: boolean }) {
  return (
    <div
      data-testid={testId}
      role="status"
      className="flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center"
    >
      <div className="flex h-12 w-12 items-center justify-center rounded-full border border-maestro bg-maestro-elevated">
        <ScrollIcon size={20} className="text-maestro-muted" aria-hidden />
      </div>
      <p className={`m-0 max-w-md text-[13px] ${danger ? "text-maestro-danger" : "text-maestro-muted"}`}>{text}</p>
    </div>
  );
}
