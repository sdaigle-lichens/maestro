// The load-and-save pattern every /maestro project-settings card shares (`313`).
//
// A card reads its config-model slice through its own data IPC when the viewed project changes, keeps
// the saved value and a draft, compares them for a dirty state, and saves through its own set IPC,
// showing main's message in an error toast when the save is refused. Each card still names its own
// channels: this hook only owns the sequence, never a contract.
//
// The two steps that hold the logic are plain functions (`startSliceLoad`, `runSliceSave`) so the
// node test suite, which has no DOM to render a hook in, can drive them directly; the hook wires them
// to React state.

import { useEffect, useState } from "react";
import { toast } from "@repo/ui/toast";
import { callMain } from "./call-main";

export interface SettingsSliceOptions<T, D> {
  /** The viewed project root. The slice reloads when it changes. */
  viewedRoot: string;
  /** The card's data IPC call, e.g. `() => window.maestro.data.workerServices()`. */
  load: () => Promise<T>;
  /** The card's set IPC call. Resolves to the value main saved, which the card re-renders from. */
  save: (draft: D, saved: T) => Promise<T>;
  /** The editable form of a loaded or saved value. */
  toDraft: (value: T) => D;
  /** Whether `draft` differs from `saved`; Save is a no-op when it does not. */
  isDirty: (draft: D, saved: T) => boolean;
  /** Names the setting in the error toast: "Could not save <what>: <main's message>". */
  what: string;
  /** Runs after a save main accepted, with the value it returned. */
  onSaved?: (value: T) => void;
}

export interface SettingsSlice<T, D> {
  saved: T;
  draft: D;
  setDraft: (draft: D) => void;
  dirty: boolean;
  busy: boolean;
  /** Saves `next` (the draft by default) when it differs from the saved value and no save is running. */
  save: (next?: D) => Promise<void>;
}

/**
 * Starts loading the slice and shows the value once it arrives. Returns the cleanup that cancels it, so
 * a reply for a project the user has already left never overwrites the one now viewed. A failed load
 * shows nothing, as the cards did before.
 */
export function startSliceLoad<T>(load: () => Promise<T>, show: (value: T) => void): () => void {
  let cancelled = false;
  void callMain(load).then((res) => {
    if (!cancelled && res.ok) show(res.value);
  });
  return () => {
    cancelled = true;
  };
}

/** One save: skipped when nothing changed or a save is running; a refusal is toasted, never thrown. */
export async function runSliceSave<T, D>(args: {
  draft: D;
  saved: T;
  busy: boolean;
  isDirty: (draft: D, saved: T) => boolean;
  save: (draft: D, saved: T) => Promise<T>;
  what: string;
  setBusy: (busy: boolean) => void;
  show: (value: T) => void;
}): Promise<void> {
  const { draft, saved, busy, save, what, setBusy, show } = args;
  const dirty = args.isDirty(draft, saved);
  if (!dirty || busy) return;
  setBusy(true);
  try {
    const res = await callMain(() => save(draft, saved));
    if (!res.ok) {
      toast(
        <>
          Could not save {what}: {res.error}
        </>,
        { variant: "error" }
      );
      return;
    }
    show(res.value);
  } finally {
    setBusy(false);
  }
}

/**
 * The shared settings-slice hook. `null` until the first load succeeds, which is when a card renders
 * nothing. The option callbacks are read on every render; only `viewedRoot` triggers a reload.
 */
export function useSettingsSlice<T, D>(options: SettingsSliceOptions<T, D>): SettingsSlice<T, D> | null {
  const { viewedRoot, load, save, toDraft, isDirty, what, onSaved } = options;
  const [state, setState] = useState<{ saved: T; draft: D } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(
    () => startSliceLoad(load, (value) => setState({ saved: value, draft: toDraft(value) })),
    // A card passes fresh inline callbacks on every render; reloading on each would loop. The
    // viewed project is the only input that changes what the load returns.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [viewedRoot]
  );

  if (state === null) return null;

  const show = (value: T) => {
    setState({ saved: value, draft: toDraft(value) });
    onSaved?.(value);
  };

  return {
    saved: state.saved,
    draft: state.draft,
    setDraft: (draft) => setState({ saved: state.saved, draft }),
    dirty: isDirty(state.draft, state.saved),
    busy,
    save: (next = state.draft) =>
      runSliceSave({ draft: next, saved: state.saved, busy, isDirty, save, what, setBusy, show }),
  };
}
