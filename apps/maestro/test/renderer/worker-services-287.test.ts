// `287`: the /maestro page's WorkerServicesCard. No jsdom or Testing Library in this package, so the card is
// pinned at source level like worker-secrets-285.test.ts: what it reads, what it saves and with which payload,
// how an invalid stored value and a refused save are shown, and that main and the preload carry the same channel.
// The validation itself is exercised in test/core/worker-services-287.test.ts.

import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const read = (rel: string) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), "utf8");
const ROUTE = read("../../src/renderer/src/components/maestro-settings/workers-section.tsx");
const MAIN = read("../../src/main/ipc.ts");
const PRELOAD = read("../../src/preload/index.ts");
const SHARED = read("../../src/shared/ipc.ts");
/** `313`: the load, dirty guard, busy flag and error toast every settings card shares live in this hook. */
const SLICE = read("../../src/renderer/src/utils/settings-slice.tsx");

/** The WorkerServicesCard body, so each assertion reads only the card. */
const START = ROUTE.indexOf("function WorkerServicesCard(");
const CARD = ROUTE.slice(START, ROUTE.indexOf("\n}\n", START));

describe("the worker services card on /maestro (287)", () => {
  it("exists", () => {
    expect(START).toBeGreaterThan(-1);
  });

  it("reads the current list through the data IPC and shows it, space-separated", () => {
    expect(CARD).toContain("window.maestro.data.workerServices()");
    expect(CARD).toContain("useSettingsSlice<WorkerServicesData, string>(");
    expect(SLICE).toContain("if (!cancelled && res.ok) show(res.value);");
    expect(CARD).toContain('toDraft: (value) => value.services.join(" "),');
  });

  it("has one input for the service names", () => {
    expect(CARD).toContain('aria-label="Worker compose services"');
  });

  it("saves through project.workerServices.set with the names split on spaces or commas", () => {
    expect(ROUTE).toContain("return text.split(/[\\s,]+/).filter(Boolean);");
    expect(CARD).toContain("const services = wordList(servicesText);");
    expect(CARD).toContain("window.maestro.project.workerServices.set({ services })");
  });

  it("does nothing when nothing changed, and does not save twice at once", () => {
    expect(CARD).toContain(
      'isDirty: (servicesText, saved) => wordList(servicesText).join(" ") !== saved.services.join(" "),'
    );
    expect(SLICE).toContain("if (!dirty || busy) return;");
    expect(SLICE).toContain("setBusy(true);");
    expect(SLICE).toContain("setBusy(false);");
  });

  it("re-renders from the value main returns, and shows main's message when it refuses", () => {
    expect(SLICE).toContain("show(res.value);");
    expect(SLICE).toContain("Could not save {what}: {res.error}");
    expect(SLICE).toContain('{ variant: "error" }');
    expect(CARD).toContain('what: "worker services",');
  });

  it("shows a stored value that fails validation the way the sibling cards do", () => {
    expect(CARD).toContain("saved.invalid");
    expect(CARD).toContain('role="alert"');
    expect(CARD).toContain("The stored value is invalid and is not shown: {saved.invalid}");
  });

  it("says the services come from the main checkout's compose file", () => {
    expect(CARD).toContain('<span className="font-mono">worker_services</span>');
    expect(CARD).toContain("The services come from the main checkout&apos;s compose file");
  });

  it("mounts only when the runtime is installed and a project is viewed, and resets with the project", () => {
    expect(ROUTE).toContain("if (!status?.installed || !viewedRoot) return null;");
    expect(ROUTE).toMatch(/<Fragment key=\{viewedRoot\}>[^]*<WorkerServicesCard viewedRoot=[^]*<\/Fragment>/);
  });
});

describe("the worker services channel end to end, by wiring (287)", () => {
  it("the preload exposes data.workerServices and project.workerServices.set on the shared channels", () => {
    expect(PRELOAD).toContain("set: (value) => ipcRenderer.invoke(IPC.workerServicesSet, value),");
    expect(PRELOAD).toContain("workerServices: () => ipcRenderer.invoke(IPC.workerServicesData),");
    expect(SHARED).toContain('workerServicesData: "data:worker-services",');
    expect(SHARED).toContain('workerServicesSet: "project:worker-services:set",');
  });

  it("main validates with parseWorkerServices, rejects with its message, and writes one worker-services slice", () => {
    expect(MAIN).toContain("ipcMain.handle(IPC.workerServicesSet,");
    expect(MAIN).toContain("const parsed = parseWorkerServices(raw);");
    expect(MAIN).toContain("if (!parsed.ok) throw new Error(parsed.message);");
    expect(MAIN).toContain('sliceType: "worker-services",');
  });
});
