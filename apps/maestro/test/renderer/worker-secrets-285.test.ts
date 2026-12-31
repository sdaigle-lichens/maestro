// `285`: the /maestro page's WorkerSecretsCard. No jsdom or Testing Library in this package, so the card is
// pinned at source level like worker-image-262.test.ts: what it reads, what it saves and with which payload,
// how a blank value is sent, how an error is shown, and that main and the preload carry the same channel.
// The validation and the clearing are exercised in test/core (worker-secrets-config-285, worker-secrets-285).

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

/** The WorkerSecretsCard body, so each assertion reads only the card. */
const CARD = ROUTE.slice(
  ROUTE.indexOf("function WorkerSecretsCard("),
  ROUTE.indexOf("function WorkerSecretsCard(") + 6000
);

describe("the worker secrets card on /maestro (285)", () => {
  it("reads the current values through the data IPC and shows them", () => {
    expect(CARD).toContain("window.maestro.data.workerSecrets()");
    expect(CARD).toContain("useSettingsSlice<WorkerSecretsData,");
    expect(SLICE).toContain("if (!cancelled && res.ok) show(res.value);");
    expect(CARD).toContain("envFile: value.envFile,");
    expect(CARD).toContain("dir: value.credentialsDir,");
    expect(CARD).toContain("envText: credentialsEnvText(value.credentialsEnv),");
  });

  it("has an input for the env file, the folder, and the variables", () => {
    expect(CARD).toContain('aria-label="Worker env file"');
    expect(CARD).toContain('aria-label="Worker credentials folder"');
    expect(CARD).toContain('aria-label="Worker credentials variables"');
  });

  it("saves through project.workerSecrets.set with the trimmed paths and the parsed variable map", () => {
    expect(CARD).toContain("window.maestro.project.workerSecrets.set({");
    expect(CARD).toContain("envFile: envFile.trim(),");
    expect(CARD).toContain("credentialsDir: dir.trim(),");
    expect(CARD).toContain("credentialsEnv,");
    expect(CARD).toContain("const credentialsEnv = parseCredentialsEnv(envText);");
  });

  it("sends a blank value as an empty string so the main side clears it", () => {
    // A blank input trims to "", which main reads as absence (no setting written).
    expect(CARD).toContain("envFile: envFile.trim(),");
    expect(CARD).toContain("credentialsDir: dir.trim(),");
    expect(MAIN).toContain("worker_env_file: value?.envFile,");
    expect(MAIN).toContain("...(envFile ? { worker_env_file: envFile } : {}),");
    expect(MAIN).toContain(
      "...(credentials ? { worker_credentials: { dir: credentials.dir, env: credentials.env } } : {}),"
    );
  });

  it("does nothing when nothing changed, and does not save twice at once", () => {
    expect(SLICE).toContain("if (!dirty || busy) return;");
    expect(SLICE).toContain("setBusy(true);");
    expect(SLICE).toContain("setBusy(false);");
  });

  it("re-renders from the value main returns, and shows main's message when it refuses", () => {
    expect(SLICE).toContain("show(res.value);");
    expect(SLICE).toContain("if (!res.ok) {");
    expect(SLICE).toContain("Could not save {what}: {res.error}");
    expect(SLICE).toContain('{ variant: "error" }');
    expect(CARD).toContain('what: "worker secrets",');
  });

  it("shows a stored value that fails validation instead of hiding it", () => {
    expect(CARD).toContain("saved.invalid");
    expect(CARD).toContain('role="alert"');
  });

  it("mounts only when the runtime is installed and a project is viewed, and resets with the project", () => {
    expect(ROUTE).toContain("if (!status?.installed || !viewedRoot) return null;");
    expect(ROUTE).toMatch(/<Fragment key=\{viewedRoot\}>[^]*<WorkerSecretsCard viewedRoot=[^]*<\/Fragment>/);
  });

  it("never shows a value from either file: the card's help text names only paths and variable names", () => {
    // The doc comment above the card states it; the card's help text states the paths and variables.
    expect(ROUTE).toContain("Only paths and variable names are shown: no value from either file reaches the app.");
    expect(CARD).toContain('<span className="font-mono">worker_env_file</span>');
  });
});

describe("the worker secrets channel end to end, by wiring (285)", () => {
  it("the preload exposes data.workerSecrets and project.workerSecrets.set on the shared channels", () => {
    expect(PRELOAD).toContain("workerSecrets: {");
    expect(PRELOAD).toContain("set: (value) => ipcRenderer.invoke(IPC.workerSecretsSet, value),");
    expect(PRELOAD).toContain("workerSecrets: () => ipcRenderer.invoke(IPC.workerSecretsData),");
    expect(SHARED).toContain('workerSecretsData: "data:worker-secrets",');
    expect(SHARED).toContain('workerSecretsSet: "project:worker-secrets:set",');
  });

  it("main validates with parseWorkerSecrets, rejects with its message, and writes one worker-secrets slice", () => {
    expect(MAIN).toContain("IPC.workerSecretsSet,");
    expect(MAIN).toContain("const parsed = parseWorkerSecrets(");
    expect(MAIN).toContain("if (!parsed.ok) throw new Error(parsed.message);");
    expect(MAIN).toContain('sliceType: "worker-secrets",');
  });
});
