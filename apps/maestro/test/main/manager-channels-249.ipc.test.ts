// `249` through the REAL main-process handlers: `data:manager-channels` and `project:manager-channels:set`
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
import { recordChannelsBlocked } from "../../src/core/manager-channels.js";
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
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "maestro-249-ipc-"));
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

describe("data:manager-channels (249)", () => {
  it("never rejects with no project open: off, no report", async () => {
    expect(await invoke(IPC.managerChannelsData)).toMatchObject({
      enabled: false,
      blockedReport: null,
      blockedWarning: null,
    });
  });

  it("reads the setting, and a non-true stored value as off", async () => {
    writeConfig(root, { ...defaultish, manager_channels: true } as never);
    openProject(root);
    expect(await invoke(IPC.managerChannelsData)).toMatchObject({ enabled: true });
    writeConfig(root, { ...defaultish, manager_channels: "true" } as never);
    expect(await invoke(IPC.managerChannelsData)).toMatchObject({ enabled: false });
  });

  it("warns only while on and a manager recorded the channel blocked", async () => {
    writeConfig(root, { ...defaultish, manager_channels: true } as never);
    openProject(root);
    recordChannelsBlocked(root, "billing", "boss", "2026-12-06T10:00:00.000Z");
    const on = (await invoke(IPC.managerChannelsData)) as { blockedWarning: string | null };
    expect(on.blockedWarning).toContain("billing");
    writeConfig(root, { ...defaultish } as never);
    expect(await invoke(IPC.managerChannelsData)).toMatchObject({ enabled: false, blockedWarning: null });
  });
});

describe("data:manager-channels from a worktree root (249)", () => {
  it("shows a record written at the main checkout root", async () => {
    const main = path.join(tmp, "main");
    const wt = path.join(tmp, "main-task-249");
    fs.mkdirSync(path.join(main, ".git", "worktrees", "main-task-249"), { recursive: true });
    fs.mkdirSync(path.join(wt, ".claude"), { recursive: true });
    fs.writeFileSync(path.join(wt, ".git"), "gitdir: " + path.join(main, ".git", "worktrees", "main-task-249") + "\n");
    writeConfig(wt, { ...defaultish, manager_channels: true } as never);
    openProject(wt);
    recordChannelsBlocked(main, "billing", "boss", "2026-12-06T10:00:00.000Z");
    const view = (await invoke(IPC.managerChannelsData)) as {
      blockedReport: { epic: string } | null;
      blockedWarning: string | null;
    };
    expect(view.blockedReport?.epic).toBe("billing");
    expect(view.blockedWarning).toContain("billing");
    forgetProject(wt);
  });
});

describe("project:manager-channels:set (249)", () => {
  it("rejects when no project is open", async () => {
    await expect(invoke(IPC.managerChannelsSet, { enabled: true })).rejects.toThrow("No project is open.");
  });

  it("writes only manager_channels, and off removes the key", async () => {
    writeConfig(root, { ...defaultish } as never);
    openProject(root);
    const before = { ...onDisk() };
    expect(await invoke(IPC.managerChannelsSet, { enabled: true })).toMatchObject({ enabled: true });
    expect(onDisk()).toEqual({ ...before, manager_channels: true });
    expect(await invoke(IPC.managerChannelsSet, { enabled: false })).toMatchObject({ enabled: false });
    expect(onDisk()).toEqual(before);
    expect(readConfig(root)?.manager_channels).toBeUndefined();
  });

  it("does not trust the payload: only the boolean true turns it on", async () => {
    writeConfig(root, { ...defaultish } as never);
    openProject(root);
    expect(await invoke(IPC.managerChannelsSet, { enabled: "true" })).toMatchObject({ enabled: false });
    expect(onDisk().manager_channels).toBeUndefined();
  });
});
