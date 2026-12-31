// `279`: the /maestro page's WorkerSkipPluginsCard. No jsdom or Testing Library in this package, so the card is
// pinned at source level like worker-services-287.test.ts: what it reads, what it saves and with which payload,
// how an invalid stored value and a refused save are shown, and that main and the preload carry the same channel.
// The validation itself is exercised in test/core/worker-skip-plugins-279.test.ts.

import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const read = (rel: string) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), "utf8");
const ROUTE = read("../../src/renderer/src/components/maestro-settings/workers-section.tsx");
const MAIN = read("../../src/main/ipc.ts");
const PRELOAD = read("../../src/preload/index.ts");
const SHARED = read("../../src/shared/ipc.ts");
/** The load, dirty guard, busy flag and error toast every settings card shares live in this hook. */
const SLICE = read("../../src/renderer/src/utils/settings-slice.tsx");

/** The WorkerSkipPluginsCard body, so each assertion reads only the card. */
const START = ROUTE.indexOf("function WorkerSkipPluginsCard(");
const CARD = ROUTE.slice(START, ROUTE.indexOf("\n}\n", START));

describe("the skipped worker plugins card on /maestro (279)", () => {
  it("exists and carries its title", () => {
    expect(START).toBeGreaterThan(-1);
    expect(CARD).toContain('title="Skipped worker plugins"');
  });

  it("reads the current list through the data IPC and shows one id per line", () => {
    expect(CARD).toContain("load: () => window.maestro.data.workerSkipPlugins(),");
    expect(CARD).toContain("useSettingsSlice<WorkerSkipPluginsData, string>({");
    expect(SLICE).toContain("if (!cancelled && res.ok) show(res.value);");
    expect(CARD).toContain('toDraft: (value) => value.plugins.join("\\n"),');
  });

  it("has one textarea for the plugin ids, labelled for assistive tech", () => {
    expect(CARD).toContain('aria-label="Plugins skipped in the worker image"');
    expect(CARD).toContain("<textarea");
  });

  it("saves through project.workerSkipPlugins.set with the ids split on spaces, commas or newlines", () => {
    expect(ROUTE).toContain("return text.split(/[\\s,]+/).filter(Boolean);");
    expect(CARD).toContain("const plugins = wordList(pluginsText);");
    expect(CARD).toContain("return window.maestro.project.workerSkipPlugins.set({ plugins });");
  });

  it("does nothing when nothing changed, and does not save twice at once", () => {
    expect(CARD).toContain(
      'isDirty: (pluginsText, saved) => wordList(pluginsText).join(" ") !== saved.plugins.join(" "),'
    );
    expect(SLICE).toContain("if (!dirty || busy) return;");
    expect(SLICE).toContain("setBusy(true);");
    expect(SLICE).toContain("setBusy(false);");
    expect(CARD).toContain("disabled={busy || !dirty}");
    expect(CARD).toContain("disabled={busy}");
  });

  it("re-renders from the value main returns, and shows main's message when it refuses", () => {
    expect(SLICE).toContain("show(res.value);");
    expect(SLICE).toContain("Could not save {what}: {res.error}");
    expect(SLICE).toContain('{ variant: "error" }');
    expect(CARD).toContain('what: "skipped plugins",');
  });

  it("shows a stored value that fails validation the way the sibling cards do", () => {
    expect(CARD).toContain("saved.invalid");
    expect(CARD).toContain('role="alert"');
    expect(CARD).toContain("The stored value is invalid and is not shown: {saved.invalid}");
  });

  it("explains @builtin and the maestro plugin, and names the setting it writes", () => {
    expect(CARD).toContain('<span className="font-mono">worker_skip_plugins</span>');
    expect(CARD).toContain('<span className="font-mono">.claude/maestro.json</span>');
    expect(CARD).toContain('Plugins from <span className="font-mono">@builtin</span>');
    expect(CARD).toContain("the maestro plugin cannot be skipped");
  });

  it("mounts only when the runtime is installed and a project is viewed, right after the services card", () => {
    expect(ROUTE).toContain("if (!status?.installed || !viewedRoot) return null;");
    // Inside the wrapper whose key resets the cards with the project.
    expect(ROUTE).toMatch(/<Fragment key=\{viewedRoot\}>[^]*<WorkerSkipPluginsCard viewedRoot=[^]*<\/Fragment>/);
    const services = ROUTE.indexOf("<WorkerServicesCard ");
    const skip = ROUTE.indexOf("<WorkerSkipPluginsCard ");
    expect(services).toBeGreaterThan(-1);
    expect(skip).toBeGreaterThan(services);
  });
});

describe("the worker skip plugins channel end to end, by wiring (279)", () => {
  it("the preload exposes data.workerSkipPlugins and project.workerSkipPlugins.set on the shared channels", () => {
    expect(PRELOAD).toContain("set: (value) => ipcRenderer.invoke(IPC.workerSkipPluginsSet, value),");
    expect(PRELOAD).toContain("workerSkipPlugins: () => ipcRenderer.invoke(IPC.workerSkipPluginsData),");
    expect(SHARED).toContain('workerSkipPluginsData: "data:worker-skip-plugins",');
    expect(SHARED).toContain('workerSkipPluginsSet: "project:worker-skip-plugins:set",');
  });

  it("main validates with parseWorkerSkipPlugins, rejects with its message, and writes one worker-skip-plugins slice", () => {
    expect(MAIN).toContain("ipcMain.handle(IPC.workerSkipPluginsSet,");
    expect(MAIN).toContain("const parsed = parseWorkerSkipPlugins(raw);");
    expect(MAIN).toContain("if (!parsed.ok) throw new Error(parsed.message);");
    expect(MAIN).toContain('sliceType: "worker-skip-plugins",');
  });
});
