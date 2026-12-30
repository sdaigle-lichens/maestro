// `267`: the managers rail's state. Cross-project and main-owned: main polls herdr and holds the last
// snapshot, so this provider only seeds from `managers.snapshot()` and follows `managers:changed`. It is
// deliberately NOT retargeted on `project:changed` (the worktree-tabs counter-instance in
// electron-shell-invariants): main re-polls on a switch and pushes the new `notRunning` itself.
//
// `443`: also the sidebar's "Other sessions" (`sessions.other()`). Not pushed by main: read on mount, on every rail
// push and every `OTHER_SESSIONS_POLL_MS`.

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { callMain } from "./call-main";
import { OTHER_SESSIONS_POLL_MS } from "./other-sessions";
import type { ManagersSnapshot, ManagerStartLine, OtherSessionsSnapshot } from "../../../shared/ipc";

interface ManagersContextValue {
  /** null until the first snapshot arrives. */
  snapshot: ManagersSnapshot | null;
  /** `443`: the live sessions shown under "Other sessions"; null until the first answer. */
  others: OtherSessionsSnapshot | null;
  /** Clears the avatar's unread dot (persisted by main). Never rejects. */
  markSeen(key: string): Promise<void>;
  /** Main computes the line at click time and writes the clipboard. A failed call reads as `error`. */
  copyStartLine(key: string): Promise<ManagerStartLine>;
}

const ManagersContext = createContext<ManagersContextValue>({
  snapshot: null,
  others: null,
  markSeen: async () => {},
  copyStartLine: async () => ({ ok: false, reason: "error", message: "The managers rail is not mounted." }),
});

export function ManagersProvider({ children }: { children: React.ReactNode }) {
  const [snapshot, setSnapshot] = useState<ManagersSnapshot | null>(null);

  useEffect(() => {
    let cancelled = false;
    let pushed = false;
    // Subscribe first; a push that lands before the seed answers is newer, so the seed then loses.
    const off = window.maestro.managers.onChanged((s) => {
      pushed = true;
      if (!cancelled) setSnapshot(s);
    });
    void callMain(() => window.maestro.managers.snapshot()).then((res) => {
      if (!cancelled && !pushed && res.ok) setSnapshot(res.value);
    });
    return () => {
      cancelled = true;
      off();
    };
  }, []);

  // `443`: a failed read keeps the list on screen; an older answer never replaces a newer one.
  const [others, setOthers] = useState<OtherSessionsSnapshot | null>(null);
  const othersRequest = useRef(0);
  const refreshOthers = useCallback(async () => {
    const id = ++othersRequest.current;
    const res = await callMain(() => window.maestro.sessions.other());
    if (id === othersRequest.current && res.ok && res.value) setOthers(res.value);
  }, []);
  useEffect(() => {
    void refreshOthers();
  }, [refreshOthers, snapshot]);
  useEffect(() => {
    const timer = setInterval(() => void refreshOthers(), OTHER_SESSIONS_POLL_MS);
    return () => clearInterval(timer);
  }, [refreshOthers]);

  const markSeen = useCallback(async (key: string) => {
    const res = await callMain(() => window.maestro.managers.markSeen(key));
    if (res.ok) setSnapshot(res.value);
  }, []);

  const copyStartLine = useCallback(async (key: string): Promise<ManagerStartLine> => {
    const res = await callMain(() => window.maestro.managers.copyStartLine(key));
    return res.ok ? res.value : { ok: false, reason: "error", message: res.error };
  }, []);

  const value = useMemo(
    () => ({ snapshot, others, markSeen, copyStartLine }),
    [snapshot, others, markSeen, copyStartLine]
  );
  return <ManagersContext.Provider value={value}>{children}</ManagersContext.Provider>;
}

export function useManagers(): ManagersContextValue {
  return useContext(ManagersContext);
}
