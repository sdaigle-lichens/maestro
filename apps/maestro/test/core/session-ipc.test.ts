// session-ipc.ts (`070`): the decisions behind the sweep / delete / titles IPC handlers. Real fs
// against temp projects; HOME and CLAUDE_CODE_SESSION_ID are pinned so the developer's own session
// and ~/.claude transcripts can never change a result.

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { composeAllowedRoots } from "../../src/core/session-ipc.js";

const OWN = "own-session-id";

let tmp: string;
let projA: string;
let projB: string;
let outside: string;

beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "maestro-070-"));
  vi.stubEnv("HOME", path.join(tmp, "home"));
  vi.stubEnv("CLAUDE_CODE_SESSION_ID", OWN);
  vi.stubEnv("CLAUDE_CONFIG_DIR", "");
  projA = path.join(tmp, "a");
  projB = path.join(tmp, "b");
  outside = path.join(tmp, "outside");
  for (const p of [projA, projB, outside]) fs.mkdirSync(path.join(p, ".claude"), { recursive: true });
});

afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe("composeAllowedRoots (070)", () => {
  it("is the open project followed by the recent ones", () => {
    expect(composeAllowedRoots({ current: { root: projA }, recent: [{ root: projB }] })).toEqual([projA, projB]);
  });

  it("uses only recent when no project is open", () => {
    expect(composeAllowedRoots({ current: null, recent: [{ root: projB }] })).toEqual([projB]);
    expect(composeAllowedRoots({ current: null, recent: [] })).toEqual([]);
  });

  it("collapses an open project that is also listed as recent", () => {
    expect(composeAllowedRoots({ current: { root: projA }, recent: [{ root: projA }, { root: projB }] })).toEqual([
      projA,
      projB,
    ]);
  });

  it("collapses a symlinked root onto its real path (first spelling wins)", () => {
    const link = path.join(tmp, "link-to-a");
    fs.symlinkSync(projA, link, "dir");
    expect(composeAllowedRoots({ current: { root: projA }, recent: [{ root: link }] })).toEqual([projA]);
    expect(composeAllowedRoots({ current: { root: link }, recent: [{ root: projA }] })).toEqual([link]);
  });

  it("collapses a non-canonical spelling (trailing slash, ..)", () => {
    const odd = path.join(projA, "..", "a") + path.sep;
    expect(composeAllowedRoots({ current: { root: projA }, recent: [{ root: odd }] })).toHaveLength(1);
  });
});
