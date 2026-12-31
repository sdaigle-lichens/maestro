// @vitest-environment jsdom
// @vitest-environment-options {"url":"http://localhost/?project=maestro"}
//
// `456`: a section's cards belong to one project. The real sections, over the browser stand-in for the preload
// bridge: a project switch or an uninstall must leave no card of the old project behind (siblings sharing one React
// key did), an unsaved draft resets with the project, and on the real page it survives a section switch.
import { act, createElement, type ComponentType } from "react";
import { createRoot, type Root } from "react-dom/client";
import { RouterProvider, createHashHistory, createRouter } from "@tanstack/react-router";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { InstallStatus } from "../../src/core/contracts";
import ManagersSection from "../../src/renderer/src/components/maestro-settings/managers-section";
import SkillsSection from "../../src/renderer/src/components/maestro-settings/skills-section";
import ProjectTagsSection from "../../src/renderer/src/components/maestro-settings/tags-section";
import WorkersSection from "../../src/renderer/src/components/maestro-settings/workers-section";
import type { MaestroSectionProps } from "../../src/renderer/src/utils/maestro-sections";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const settle = (ms = 50) =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, ms));
  });

/** Types into a controlled input the way a user does, so React sees the change. */
async function type(input: HTMLInputElement, value: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

const DRAFT_FIELD = "input:not([type=checkbox]):not([type=radio])";

let host: HTMLDivElement;
let root: Root;
let errors: ReturnType<typeof vi.spyOn>;

beforeAll(async () => {
  Element.prototype.scrollTo = vi.fn() as never;
  window.scrollTo = vi.fn() as never;
  window.matchMedia ??= (() => ({ matches: false, addEventListener() {}, removeEventListener() {} })) as never;
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as never;
  await import("../../src/renderer/src/dev-stub/index");
});

beforeEach(() => {
  errors = vi.spyOn(console, "error");
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  errors.mockRestore();
});

const duplicateKeyErrors = () =>
  errors.mock.calls.filter(([message]: unknown[]) => String(message).includes("same key"));

const tags = (props: MaestroSectionProps) =>
  createElement(ProjectTagsSection, { ...props, offer: null, onOfferDone: () => {} });

const SECTIONS: [string, number, ComponentType<MaestroSectionProps>][] = [
  ["Project tags", 1, tags],
  ["Skills", 2, SkillsSection],
  ["Managers", 4, ManagersSection],
  ["Workers", 6, WorkersSection],
];

describe.each(SECTIONS)("%s section", (_name, cards, Section) => {
  const show = async (installed: boolean, viewedRoot: string) => {
    await act(async () =>
      root.render(createElement(Section, { status: { installed } as unknown as InstallStatus, viewedRoot }))
    );
    await settle();
  };

  it("shows each card once after a project switch", async () => {
    await show(true, "/a");
    const first = host.textContent;
    const count = host.childElementCount;
    expect(count).toBeGreaterThanOrEqual(cards);
    await show(true, "/b");
    expect(host.textContent).toBe(first);
    expect(host.childElementCount).toBe(count);
    expect(duplicateKeyErrors()).toEqual([]);
  });

  it("leaves nothing when Maestro's status goes away, and each card once when it is back", async () => {
    await show(true, "/a");
    const first = host.textContent;
    await show(false, "/a");
    expect(host.innerHTML).toBe("");
    await show(true, "/a");
    expect(host.textContent).toBe(first);
  });
});

describe.each([
  ["Managers", ManagersSection],
  ["Workers", WorkersSection],
] as [string, ComponentType<MaestroSectionProps>][])("%s drafts", (_name, Section) => {
  it("keeps an unsaved draft on a re-render and resets it on a project change", async () => {
    const show = async (viewedRoot: string) => {
      const status = { installed: true } as unknown as InstallStatus;
      await act(async () => root.render(createElement(Section, { status, viewedRoot })));
      await settle();
    };
    const field = () => host.querySelector<HTMLInputElement>(DRAFT_FIELD)!;
    await show("/a");
    const saved = field().value;
    await type(field(), "7");
    await show("/a");
    expect(field().value).toBe("7");
    await show("/b");
    expect(field().value).toBe(saved);
  });
});

describe("the real page", () => {
  it("keeps an unsaved draft when the user switches sections and comes back", async () => {
    // The hash router appends the page's own query to the hash, so drop the stub's.
    window.history.replaceState(null, "", "/#/maestro?section=workers");
    const { routeTree } = await import("../../src/renderer/src/routeTree.gen");
    const router = createRouter({ routeTree, history: createHashHistory() });
    await act(async () => root.render(createElement(RouterProvider, { router } as never)));

    const section = (id: string) => host.querySelector<HTMLElement>(`[data-testid=maestro-section-${id}]`);
    const field = () => section("workers")?.querySelector<HTMLInputElement>(DRAFT_FIELD);
    await vi.waitFor(
      async () => {
        await settle();
        expect(field()).toBeTruthy();
      },
      { timeout: 5000 }
    );
    const open = async (label: string) => {
      const links = [...host.querySelectorAll<HTMLElement>("nav[aria-label='Maestro settings'] a")];
      await act(async () => links.find((a) => a.textContent === label)!.click());
      await settle();
    };

    await type(field()!, "draft-model");
    await open("Managers");
    expect(section("workers")!.hidden).toBe(true);
    expect(section("managers")!.hidden).toBe(false);
    await open("Workers");
    expect(section("workers")!.hidden).toBe(false);
    expect(field()!.value).toBe("draft-model");
    expect(duplicateKeyErrors()).toEqual([]);
  });

  it("returns to the section the user came from on the browser back button", async () => {
    window.history.replaceState(null, "", "/#/maestro?section=workers");
    const { routeTree } = await import("../../src/renderer/src/routeTree.gen");
    const router = createRouter({ routeTree, history: createHashHistory() });
    await act(async () => root.render(createElement(RouterProvider, { router } as never)));

    const section = (id: string) => host.querySelector<HTMLElement>(`[data-testid=maestro-section-${id}]`);
    await vi.waitFor(
      async () => {
        await settle();
        expect(section("workers")).toBeTruthy();
      },
      { timeout: 5000 }
    );
    const open = async (label: string) => {
      const links = [...host.querySelectorAll<HTMLElement>("nav[aria-label='Maestro settings'] a")];
      await act(async () => links.find((a) => a.textContent === label)!.click());
      await settle();
    };
    await open("Managers");
    await open("Workers");
    expect(section("workers")!.hidden).toBe(false);

    window.history.back();
    await vi.waitFor(
      async () => {
        await settle();
        expect(window.location.hash).toContain("section=managers");
        expect(section("managers")!.hidden).toBe(false);
        expect(section("workers")!.hidden).toBe(true);
      },
      { timeout: 5000 }
    );
    expect(duplicateKeyErrors()).toEqual([]);
  });
});
