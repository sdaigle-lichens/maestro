// `443`: a chat view's Log tab, the pure part. The renderer subscribes to `sessionLog:*` before it calls
// `sessionLog.open` (main may push the first `init` before `open` answers), so events with a token are held until
// `open` names this view's token, then replayed; anything with another token is a previous open's and is dropped.
// Also the panes' layout for the width the Log tab has (`logPaneLayout`).

import type {
  SessionLogEntriesEvent,
  SessionLogEntry,
  SessionLogGoneEvent,
  SessionLogInitEvent,
  SessionLogRef,
} from "../../../shared/ipc";

type TailPush =
  | { type: "init"; payload: SessionLogInitEvent }
  | { type: "entries"; payload: SessionLogEntriesEvent }
  | { type: "gone"; payload: SessionLogGoneEvent };

export type LogTailEvent =
  | TailPush
  | { type: "opened"; token: number }
  /** `open` refused the ref (`unknown`), or the call itself failed (`error`). */
  | { type: "refused"; message: string };

export interface LogTailState {
  /** The token `open` returned, or null while it has not answered. */
  token: number | null;
  /** `opening`: no answer yet; `live`: the log is being tailed; `gone`: nothing to show now (main keeps polling). */
  status: "opening" | "live" | "gone" | "refused";
  entries: SessionLogEntry[];
  /** The log was over main's size cap: only its newest part was sent. */
  truncated: boolean;
  gone: SessionLogGoneEvent["reason"] | null;
  /** The refusal's sentence, when `status` is `refused`. */
  message: string | null;
  /** Pushes that arrived before `open` answered, oldest first. */
  held: TailPush[];
}

/** Pushes held before `open` answers: a bound, so a flood from an older open cannot grow it without end. */
export const MAX_HELD_PUSHES = 50;

export function initialLogTail(): LogTailState {
  return { token: null, status: "opening", entries: [], truncated: false, gone: null, message: null, held: [] };
}

function applyPush(state: LogTailState, push: TailPush): LogTailState {
  switch (push.type) {
    case "init":
      return { ...state, status: "live", entries: push.payload.entries, truncated: push.payload.truncated, gone: null };
    case "entries":
      // Appended lines with no `init` before them have nothing to append to: wait for the next `init`.
      if (state.status !== "live") return state;
      if (push.payload.entries.length === 0) return state;
      return { ...state, entries: [...state.entries, ...push.payload.entries] };
    case "gone":
      return { ...state, status: "gone", gone: push.payload.reason };
  }
}

export function reduceLogTail(state: LogTailState, event: LogTailEvent): LogTailState {
  switch (event.type) {
    case "opened": {
      let next: LogTailState = { ...state, token: event.token, held: [] };
      for (const push of state.held) if (push.payload.token === event.token) next = applyPush(next, push);
      return next;
    }
    case "refused":
      return { ...state, status: "refused", message: event.message, held: [] };
    default: {
      if (state.status === "refused") return state;
      if (state.token === null) {
        const held = [...state.held, event];
        return { ...state, held: held.length > MAX_HELD_PUSHES ? held.slice(-MAX_HELD_PUSHES) : held };
      }
      if (event.payload.token !== state.token) return state;
      return applyPush(state, event);
    }
  }
}

/** The sentence for a log with nothing to show now. */
export function logGoneMessage(reason: SessionLogGoneEvent["reason"]): string {
  switch (reason) {
    case "no-session":
      return "No session is running for this tab, so there is no log to show. It appears here when one starts.";
    case "missing":
      return "This session has not written a log yet. It appears here as soon as it does.";
    case "refused":
      return "The log was not read: a link was found on its path.";
  }
}

/**
 * The Log tab's panes for the width it has: `three` (steps, log, detail side by side), `two` (steps beside the log,
 * the selected step's detail under the log) or `one` (the log alone, the selected step's detail under it).
 */
export type LogPaneLayout = "three" | "two" | "one";

export const LOG_THREE_PANES_MIN_WIDTH = 960;
export const LOG_TWO_PANES_MIN_WIDTH = 600;

export function logPaneLayout(width: number): LogPaneLayout {
  if (width >= LOG_THREE_PANES_MIN_WIDTH) return "three";
  if (width >= LOG_TWO_PANES_MIN_WIDTH) return "two";
  return "one";
}

/** A ref's identity, for keying the Log tab: a new ref is a new open. */
export function sessionLogRefKey(ref: SessionLogRef): string {
  return JSON.stringify(ref);
}
