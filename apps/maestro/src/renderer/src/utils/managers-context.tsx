// `267`: the managers rail's state. Cross-project and main-owned: main polls herdr and holds the last
// snapshot, so this provider only seeds from `managers.snapshot()` and follows `managers:changed`. It is
// deliberately NOT retargeted on `project:changed` (the worktree-tabs counter-instance in
// electron-shell-invariants): main re-polls on a switch and pushes the new `notRunning` itself.

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { callMain } from "./call-main";
import type { ManagersSnapshot, ManagerStartLine } from "../../../shared/ipc";

interface ManagersContextValue {
  /** null until the first snapshot arrives. */
  snapshot: ManagersSnapshot | null;
  /** Clears the avatar's unread dot (persisted by main). Never rejects. */
  markSeen(key: string): Promise<void>;
  /** Main computes the line at click time and writes the clipboard. A failed call reads as `error`. */
  copyStartLine(key: string): Promise<ManagerStartLine>;
}

const ManagersContext = createContext<ManagersContextValue>({
  snapshot: null,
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

  const markSeen = useCallback(async (key: string) => {
    const res = await callMain(() => window.maestro.managers.markSeen(key));
    if (res.ok) setSnapshot(res.value);
  }, []);

  const copyStartLine = useCallback(async (key: string): Promise<ManagerStartLine> => {
    const res = await callMain(() => window.maestro.managers.copyStartLine(key));
    return res.ok ? res.value : { ok: false, reason: "error", message: res.error };
  }, []);

  const value = useMemo(() => ({ snapshot, markSeen, copyStartLine }), [snapshot, markSeen, copyStartLine]);
  return <ManagersContext.Provider value={value}>{children}</ManagersContext.Provider>;
}

export function useManagers(): ManagersContextValue {
  return useContext(ManagersContext);
}
