// Task 208: handoff-payload.ts now reads a project handoff through the handoff-seeds `splitHandoffId`
// helper and lists payload routes through `handoffId`. These tests pin that an invalid id still
// yields null from `readProjectHandoff` (never a throw), and that the ids `payloadRoutes` builds
// are the `sender/receiver` ids the seed tier keys on.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { payloadRoutes, readProjectHandoff } from "../../src/core/handoff-payload.js";
import type { HandoffRoute } from "../../src/core/handoff-routes.js";

describe("readProjectHandoff (task 208)", () => {
  let projectDir: string;

  beforeEach(() => {
    projectDir = fs.mkdtempSync(path.join(os.tmpdir(), "handoff-payload-208-"));
    const dir = path.join(projectDir, ".claude", "handoffs", "backend");
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "reviewer.md"), "  # shape\n\n{}\n  ");
    fs.writeFileSync(path.join(dir, "empty.md"), "   \n");
  });

  afterEach(() => {
    fs.rmSync(projectDir, { recursive: true, force: true });
  });

  it("reads and trims a valid project handoff", () => {
    expect(readProjectHandoff(projectDir, "backend/reviewer")).toBe("# shape\n\n{}");
  });

  it("returns null for a valid id whose file is absent or blank", () => {
    expect(readProjectHandoff(projectDir, "backend/scribe")).toBeNull();
    expect(readProjectHandoff(projectDir, "backend/empty")).toBeNull();
  });

  it.each([
    ["no slash", "backendreviewer"],
    ["three segments", "backend/reviewer/extra"],
    ["traversal up", "../reviewer"],
    ["traversal in receiver", "backend/../../etc"],
    ["traversal dot segment", "./backend/reviewer"],
    ["empty sender", "/reviewer"],
    ["empty receiver", "backend/"],
    ["empty id", ""],
    ["only a slash", "/"],
  ])("returns null without throwing for an invalid id (%s)", (_label, id) => {
    expect(() => readProjectHandoff(projectDir, id)).not.toThrow();
    expect(readProjectHandoff(projectDir, id)).toBeNull();
  });

  it("does not read outside .claude/handoffs for a traversal id", () => {
    fs.writeFileSync(path.join(projectDir, ".claude", "secret.md"), "leak");
    expect(readProjectHandoff(projectDir, "../secret")).toBeNull();
  });
});

describe("payloadRoutes builds sender/receiver ids (task 208)", () => {
  let projectDir: string;

  beforeEach(() => {
    projectDir = fs.mkdtempSync(path.join(os.tmpdir(), "payload-routes-208-"));
    const dir = path.join(projectDir, ".claude", "handoffs", "backend");
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "reviewer.md"), "PROJECT SHAPE");
  });

  afterEach(() => {
    fs.rmSync(projectDir, { recursive: true, force: true });
  });

  it("asks the global tier for backend/reviewer and uses the project file for that route", () => {
    const asked: string[] = [];
    const routes = [
      { label: "success", sender: "backend", receiver: "reviewer" },
      { label: "blocked", sender: "backend", receiver: null },
    ] as unknown as HandoffRoute[];
    const out = payloadRoutes(projectDir, "S", routes, (id) => {
      asked.push(id);
      return null;
    });
    expect(asked).toEqual(["backend/reviewer"]);
    expect(out).toHaveLength(1);
    expect(out[0].protocol).toBe("PROJECT SHAPE");
    expect(out[0].channelFile).toBe(".claude/channels/S/reviewer/backend.1.md");
  });

  it("yields no payload route when neither tier resolves a protocol", () => {
    const routes = [{ label: "success", sender: "backend", receiver: "scribe" }] as unknown as HandoffRoute[];
    expect(payloadRoutes(projectDir, "S", routes, () => null)).toEqual([]);
  });
});
