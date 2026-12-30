// `152` items 3 and 4: `readSessionLog` (no caller) is gone from the module, the core barrel and the
// log-view skill, while `tailSessionLog` (kept on purpose for differential coverage) is still
// exported and still works. `SessionTitleRef` is gone and `resolveSessionTitles` takes the one
// remaining `SessionRef` shape. Checked against the real module namespaces and the real files.

import { describe, it, expect } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import * as sessionLog from "../../src/core/session-log.js";
import * as core from "../../src/core/index.js";
import { resolveSessionTitles, sessionTitleKey } from "../../src/core/session-title.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const APP = path.resolve(here, "..", "..");

// `443`: the session-log page's multi-session tails are gone; the one-log reader (`readSessionLog`) and the one-log
// tail (`tailSessionLogFile`) are the live exports.
describe("the multi-session tails are removed, the one-log reader and tail are kept (443)", () => {
  it("tailSessionLog and tailSessionLogs are not exported from session-log.ts", () => {
    expect("tailSessionLog" in sessionLog).toBe(false);
    expect("tailSessionLogs" in sessionLog).toBe(false);
  });

  it("readSessionLog and tailSessionLogFile are exported from session-log.ts", () => {
    expect(typeof sessionLog.readSessionLog).toBe("function");
    expect(typeof sessionLog.tailSessionLogFile).toBe("function");
    expect(typeof core.parseLogLines).toBe("function");
  });

  it("the core barrel does not re-export the removed tails", () => {
    expect("tailSessionLog" in core).toBe(false);
    expect("tailSessionLogs" in core).toBe(false);
  });

  it("session-log.ts defines no multi-session tail", () => {
    const src = fs.readFileSync(path.join(APP, "src", "core", "session-log.ts"), "utf8");
    expect(src).not.toMatch(/export function tailSessionLogs?\b/);
  });
});

describe("one session reference interface remains (152 item 3)", () => {
  it("SessionTitleRef is not defined in session-title.ts (type-only, so checked against the source)", () => {
    const src = fs.readFileSync(path.join(APP, "src", "core", "session-title.ts"), "utf8");
    expect(src).not.toMatch(/\bSessionTitleRef\b/);
  });

  it("resolveSessionTitles accepts the SessionRef shape and keys its answer by projectRoot::sessionId", () => {
    const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-152-title-")));
    try {
      const root = path.join(tmp, "proj");
      fs.mkdirSync(root, { recursive: true });
      const ref = { projectRoot: root, sessionId: "abcdef12-0000" };
      const out = resolveSessionTitles([ref], { HOME: path.join(tmp, "home") });
      expect(Object.keys(out)).toEqual([sessionTitleKey(root, "abcdef12-0000")]);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});
