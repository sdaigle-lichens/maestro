// `251` through the REAL main-process handlers: `data:manager-spawn` and `project:manager-spawn:set`
// registered by registerIpc() in src/main/ipc.ts. Only the electron module is replaced, so the handlers,
// the config reader and the maestro.json writer all run for real against a temp project.

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const handlers = vi.hoisted(() => new Map<string, (...args: unknown[]) => unknown>());

vi.mock("electron", () => {
  const noop = () => undefined;
  return {
    ipcMain: {
      handle: (channel: string, fn: (...args: unknown[]) => unknown) => {
        handlers.set(channel, fn);
      },
      on: noop,
      removeHandler: noop,
      removeAllListeners: noop,
    },
    BrowserWindow: { getAllWindows: () => [], getFocusedWindow: () => null, fromWebContents: () => null },
    dialog: {},
    shell: {},
    app: { getPath: () => os.tmpdir(), getVersion: () => "0.0.0", on: noop, quit: noop, isPackaged: false },
  };
});

import { registerIpc } from "../../src/main/ipc.js";
import { openProject, forgetProject } from "../../src/main/project-store.js";
import { IPC } from "../../src/shared/ipc.js";
import { readConfig, writeConfig } from "../../src/core/config.js";
import { defaultish } from "../core/fixtures/configs.js";

let tmp: string;
let root: string;

const invoke = (channel: string, ...args: unknown[]) => {
  const fn = handlers.get(channel);
  if (!fn) throw new Error("no handler for " + channel);
  return fn({}, ...args);
};
const onDisk = () => JSON.parse(fs.readFileSync(path.join(root, ".claude", "maestro.json"), "utf8"));

beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "maestro-251-ipc-"));
  root = path.join(tmp, "p");
  fs.mkdirSync(path.join(root, ".claude"), { recursive: true });
  handlers.clear();
  registerIpc();
});

afterEach(() => {
  try {
    forgetProject(root);
  } catch {
    /* not opened */
  }
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe("data:manager-spawn (251)", () => {
  it("never rejects with no project open, and reads the defaults", async () => {
    expect(await invoke(IPC.managerSpawnData)).toEqual({ autoSpawnWorkers: false, maxParallelWorkers: 5 });
  });

  it("reads the resolved values of the open project, and a bad stored value as the default", async () => {
    writeConfig(root, { ...defaultish, auto_spawn_workers: true, max_parallel_workers: 3 } as never);
    openProject(root);
    expect(await invoke(IPC.managerSpawnData)).toEqual({ autoSpawnWorkers: true, maxParallelWorkers: 3 });

    writeConfig(root, { ...defaultish, auto_spawn_workers: "true", max_parallel_workers: 2.5 } as never);
    expect(await invoke(IPC.managerSpawnData)).toEqual({ autoSpawnWorkers: false, maxParallelWorkers: 5 });
  });
});

describe("project:manager-spawn:set (251)", () => {
  it("rejects when no project is open", async () => {
    await expect(invoke(IPC.managerSpawnSet, { autoSpawnWorkers: true, maxParallelWorkers: 3 })).rejects.toThrow(
      "No project is open."
    );
  });

  it("saves both keys in one write and returns what is stored, which a read then agrees with", async () => {
    writeConfig(root, defaultish);
    openProject(root);
    const back = await invoke(IPC.managerSpawnSet, { autoSpawnWorkers: true, maxParallelWorkers: 3 });
    expect(back).toEqual({ autoSpawnWorkers: true, maxParallelWorkers: 3 });
    expect(onDisk().auto_spawn_workers).toBe(true);
    expect(onDisk().max_parallel_workers).toBe(3);
    expect(readConfig(root)?.max_parallel_workers).toBe(3);
    expect(await invoke(IPC.managerSpawnData)).toEqual(back);
  });

  it("re-resolves a bad payload: a value below 1, a fraction, a string or nothing is stored as the default", async () => {
    writeConfig(root, defaultish);
    openProject(root);
    const bad: Array<[unknown, { autoSpawnWorkers: boolean; maxParallelWorkers: number }]> = [
      [
        { autoSpawnWorkers: "yes", maxParallelWorkers: 0 },
        { autoSpawnWorkers: false, maxParallelWorkers: 5 },
      ],
      [
        { autoSpawnWorkers: 1, maxParallelWorkers: -4 },
        { autoSpawnWorkers: false, maxParallelWorkers: 5 },
      ],
      [
        { autoSpawnWorkers: true, maxParallelWorkers: 2.5 },
        { autoSpawnWorkers: true, maxParallelWorkers: 5 },
      ],
      [
        { autoSpawnWorkers: true, maxParallelWorkers: "3" },
        { autoSpawnWorkers: true, maxParallelWorkers: 5 },
      ],
      [{}, { autoSpawnWorkers: false, maxParallelWorkers: 5 }],
      [null, { autoSpawnWorkers: false, maxParallelWorkers: 5 }],
      [undefined, { autoSpawnWorkers: false, maxParallelWorkers: 5 }],
    ];
    for (const [payload, expected] of bad) {
      const back = await invoke(IPC.managerSpawnSet, payload);
      expect(back).toEqual(expected);
      expect(await invoke(IPC.managerSpawnData)).toEqual(expected);
    }
  });

  it("the defaults (off, 5) remove their keys from maestro.json", async () => {
    writeConfig(root, defaultish);
    openProject(root);
    await invoke(IPC.managerSpawnSet, { autoSpawnWorkers: true, maxParallelWorkers: 9 });
    expect(onDisk().max_parallel_workers).toBe(9);
    await invoke(IPC.managerSpawnSet, { autoSpawnWorkers: false, maxParallelWorkers: 5 });
    expect("auto_spawn_workers" in onDisk()).toBe(false);
    expect("max_parallel_workers" in onDisk()).toBe(false);
  });

  it("writes only its two keys and leaves the other slices of maestro.json alone", async () => {
    writeConfig(root, { ...defaultish, open_closed_managers: "auto", approvals_in_manager: true } as never);
    openProject(root);
    await invoke(IPC.managerSpawnSet, { autoSpawnWorkers: true, maxParallelWorkers: 4 });
    const after = onDisk();
    expect(after.open_closed_managers).toBe("auto");
    expect(after.approvals_in_manager).toBe(true);
    expect(after.auto_spawn_workers).toBe(true);
    expect(after.max_parallel_workers).toBe(4);
  });
});
