// `313`: the settings-slice hook and the card frame every /maestro settings card shares. No jsdom here, so the
// hook's two steps are driven directly (`startSliceLoad`, `runSliceSave`, the functions the hook wires to React
// state) and the frame and the hook's first render go through renderToStaticMarkup, which runs no effects.

import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement, type ReactNode } from "react";

const toastCalls: { message: ReactNode; opts: unknown }[] = [];
vi.mock("@repo/ui/toast", () => ({
  toast: (message: ReactNode, opts: unknown) => toastCalls.push({ message, opts }),
}));

const { startSliceLoad, runSliceSave, useSettingsSlice } =
  await import("../../src/renderer/src/utils/settings-slice.js");
const { default: SettingsCard } = await import("../../src/renderer/src/components/settings-card.js");

/** A promise plus the handles to settle it from the test. */
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (err: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

/** Lets every pending `.then` run. */
const flush = () => new Promise((r) => setTimeout(r, 0));

type Services = { services: string[] };
const isDirty = (draft: string, saved: Services) => draft !== saved.services.join(" ");

beforeEach(() => {
  toastCalls.length = 0;
});

describe("startSliceLoad (313)", () => {
  it("shows the loaded value", async () => {
    const shown: Services[] = [];
    startSliceLoad(
      () => Promise.resolve({ services: ["postgres"] }),
      (v: Services) => shown.push(v)
    );
    await flush();
    expect(shown).toEqual([{ services: ["postgres"] }]);
  });

  it("drops a reply that arrives after the project changed (the cleanup ran)", async () => {
    const first = deferred<Services>();
    const shown: Services[] = [];
    const cancel = startSliceLoad(
      () => first.promise,
      (v: Services) => shown.push(v)
    );
    // The viewed project changes: the effect's cleanup cancels the first load, the next one starts.
    cancel();
    startSliceLoad(
      () => Promise.resolve({ services: ["redis"] }),
      (v: Services) => shown.push(v)
    );
    first.resolve({ services: ["postgres"] });
    await flush();
    expect(shown).toEqual([{ services: ["redis"] }]);
  });

  it("shows nothing when the load is refused, and does not throw or toast", async () => {
    const shown: unknown[] = [];
    startSliceLoad(
      () => Promise.reject(new Error("No project is open.")),
      (v) => shown.push(v)
    );
    await flush();
    expect(shown).toEqual([]);
    expect(toastCalls).toEqual([]);
  });
});

describe("runSliceSave (313)", () => {
  const base = (over: Partial<Parameters<typeof runSliceSave<Services, string>>[0]> = {}) => {
    const busy: boolean[] = [];
    const shown: Services[] = [];
    const save = vi.fn((draft: string) => Promise.resolve({ services: draft.split(" ") }));
    const args = {
      draft: "postgres redis",
      saved: { services: ["postgres"] },
      busy: false,
      isDirty,
      save,
      what: "worker services",
      setBusy: (b: boolean) => busy.push(b),
      show: (v: Services) => shown.push(v),
      ...over,
    };
    return { args, busy, shown, save };
  };

  it("does nothing when the draft equals the saved value", async () => {
    const { args, busy, save } = base({ draft: "postgres" });
    await runSliceSave(args);
    expect(save).not.toHaveBeenCalled();
    expect(busy).toEqual([]);
  });

  it("does not save twice at once", async () => {
    const { args, save } = base({ busy: true });
    await runSliceSave(args);
    expect(save).not.toHaveBeenCalled();
  });

  it("saves a dirty draft, marks busy around it and re-renders from main's returned value", async () => {
    const { args, busy, shown, save } = base();
    await runSliceSave(args);
    expect(save).toHaveBeenCalledWith("postgres redis", { services: ["postgres"] });
    expect(busy).toEqual([true, false]);
    expect(shown).toEqual([{ services: ["postgres", "redis"] }]);
    expect(toastCalls).toEqual([]);
  });

  it("toasts main's message on a refused save, keeps the draft and clears busy", async () => {
    const { args, busy, shown } = base({
      save: () =>
        Promise.reject(new Error("Error invoking remote method 'project:worker-services:set': Error: bad name")),
    });
    await runSliceSave(args);
    expect(shown).toEqual([]);
    expect(busy).toEqual([true, false]);
    expect(toastCalls).toHaveLength(1);
    expect(toastCalls[0].opts).toEqual({ variant: "error" });
    expect(renderToStaticMarkup(createElement("span", null, toastCalls[0].message))).toBe(
      "<span>Could not save worker services: bad name</span>"
    );
  });
});

describe("useSettingsSlice (313)", () => {
  it("is null until the first load lands, so a card renders nothing meanwhile", () => {
    let seen: unknown = "unset";
    function Card() {
      const slice = useSettingsSlice<Services, string>({
        viewedRoot: "/p",
        load: () => new Promise<Services>(() => {}),
        save: () => Promise.resolve({ services: [] }),
        toDraft: (v) => v.services.join(" "),
        isDirty,
        what: "worker services",
      });
      seen = slice;
      return slice ? createElement("div", null, "loaded") : null;
    }
    expect(renderToStaticMarkup(createElement(Card))).toBe("");
    expect(seen).toBeNull();
  });
});

describe("SettingsCard (313)", () => {
  it("draws the bordered frame with the uppercase title line, the icon before the title", () => {
    const html = renderToStaticMarkup(
      createElement(
        SettingsCard,
        { icon: createElement("i", null, "*"), title: "Worker services", "data-testid": "x" },
        createElement("p", null, "body")
      )
    );
    expect(html).toBe(
      '<div data-testid="x" class="flex flex-col gap-3 p-4 rounded-lg border border-maestro bg-maestro-elevated">' +
        '<div class="text-[11px] font-semibold text-maestro-muted uppercase tracking-wide flex items-center gap-1.5">' +
        "<i>*</i> Worker services</div><p>body</p></div>"
    );
  });
});
