// `377: PaneSession.command sends an app-built slash command as a querying turn. The real pane session
// starts the SDK against a child process; the child here is a stream pair that records what the SDK writes
// to its stdin, so the test reads the user turn the CLI would receive. No model is called.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { PassThrough } from "node:stream";
import { EventEmitter } from "node:events";
import { startPaneSession, type PaneSession } from "../../src/core/agent-sdk.js";
import type { SessionEvent } from "../../src/core/contracts.js";

function fakeChild() {
  const stdin = new PassThrough();
  const stdout = new PassThrough();
  const stderr = new PassThrough();
  const written: string[] = [];
  stdin.on("data", (chunk: Buffer) => written.push(chunk.toString("utf8")));
  const child = Object.assign(new EventEmitter(), {
    stdin,
    stdout,
    stderr,
    killed: false,
    exitCode: null as number | null,
    signalCode: null,
    kill() {
      this.killed = true;
      return true;
    },
    ref() {},
    unref() {},
  });
  return { child, written };
}

/** The user turns the SDK wrote to the child's stdin, parsed. */
function userTurns(written: string[]): Array<Record<string, unknown>> {
  return written
    .join("")
    .split("\n")
    .filter(Boolean)
    .map((line) => {
      try {
        return JSON.parse(line) as Record<string, unknown>;
      } catch {
        return {};
      }
    })
    .filter((m) => m.type === "user");
}

let tmp: string;
let cwd: string;
const sessions: PaneSession[] = [];

function start(): { session: PaneSession; written: string[]; events: SessionEvent[] } {
  const { child, written } = fakeChild();
  const events: SessionEvent[] = [];
  const session = startPaneSession({
    cwd,
    bin: process.execPath,
    additionalDirectories: [],
    pluginDir: null,
    spawn: () => child as never,
    emit: (e) => events.push(e),
  });
  sessions.push(session);
  return { session, written, events };
}

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-377-command-")));
  cwd = path.join(tmp, "project");
  fs.mkdirSync(cwd, { recursive: true });
});

afterEach(() => {
  for (const s of sessions.splice(0)) s.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe("PaneSession.command (377)", () => {
  it("refuses prose and writes nothing to the session", async () => {
    const { session, written } = start();
    await new Promise((r) => setTimeout(r, 50));
    const before = userTurns(written).length;
    expect(session.command("Follow the update-skill-tags skill")).toBe(false);
    expect(session.command("   ")).toBe(false);
    expect(session.command("")).toBe(false);
    await new Promise((r) => setTimeout(r, 50));
    expect(userTurns(written).length).toBe(before);
  });

  it("accepts a slash command and sends it as a user turn with no origin, the text whole", async () => {
    const { session, written } = start();
    const text = "/maestro:update-skill-tags\n\nthe table";
    expect(session.command("  " + text + "  ")).toBe(true);
    await new Promise((r) => setTimeout(r, 100));
    const turn = userTurns(written).find((m) => (m.message as { content?: string })?.content === text);
    expect(turn, "the command reached the child's stdin as a user message").toBeDefined();
    expect(turn).not.toHaveProperty("origin");
    expect((turn as { message: { role: string } }).message.role).toBe("user");
  });

  it("returns false once the session has closed", async () => {
    const { session } = start();
    session.close();
    expect(session.command("/maestro:update-skill-tags")).toBe(false);
  });
});
