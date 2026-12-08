// `266`: manager_plain_questions. The reader and its own save slice (writes or removes only that key), the
// pure gate rule, and the REAL plugin hook (maestro-manager-question-gate.js) run as a child process against a
// throwaway project: refused in the manager's session (matched on the session id, so a renamed manager and
// questions from other skills are covered), off changes nothing, approval questions stay menus, and a broken or
// stale lib bundle fails open. Real files under os.tmpdir(); nothing mocked.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { mergeSlice, resolveManagerPlainQuestions } from "../../src/core/config.js";
import { createEpic, setManager, epicOfManagerSession } from "../../src/core/epics.js";
import { escalationMarker } from "../../src/core/manager-approval.js";
import {
  checkManagerQuestion,
  managerQuestionRefusal,
  MANAGER_QUESTION_MARKER,
} from "../../src/core/manager-question-gate.js";
import { pinnedEnv } from "../helpers/env.js";
import { defaultish } from "./fixtures/configs.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_SCRIPTS = path.resolve(here, "../../../../plugins/maestro/scripts");
const HOOK = path.join(PLUGIN_SCRIPTS, "maestro-manager-question-gate.js");
const MGR = "0b5e1d3a-9c2f-4a77-8d10-0123456789ab";
const OTHER = "1c6f2e4b-0d3a-4b88-9e21-123456789abc";
const PLAIN = { questions: [{ question: "Which order?", options: [{ label: "Old" }, { label: "New" }] }] };
const MARKED = {
  questions: [
    {
      question: `${escalationMarker("266-x.md", "commit")} Commit the work?`,
      options: [{ label: "Approve" }, { label: "Reject" }],
    },
  ],
};
const COMMIT_PROMPT = {
  questions: [{ question: "Commit with this message?", options: [{ label: "Yes" }, { label: "No" }] }],
};

describe("the manager_plain_questions reader and slice", () => {
  it("is true only for the boolean true", () => {
    expect(resolveManagerPlainQuestions(null)).toBe(false);
    expect(resolveManagerPlainQuestions({ ...defaultish } as never)).toBe(false);
    expect(resolveManagerPlainQuestions({ ...defaultish, manager_plain_questions: true } as never)).toBe(true);
    for (const v of ["true", 1, "yes", null, {}]) {
      expect(resolveManagerPlainQuestions({ ...defaultish, manager_plain_questions: v } as never)).toBe(false);
    }
  });

  it("writes only its own key and removes it when off, leaving every other key alone", () => {
    const base = { ...defaultish, manager_channels: true, auto_spawn_workers: true, extra_key: { a: 1 } } as never;
    const on = mergeSlice(base, {
      sliceType: "manager-plain-questions",
      slice: { manager_plain_questions: true },
    }) as Record<string, unknown>;
    expect(on.manager_plain_questions).toBe(true);
    expect({ ...on, manager_plain_questions: undefined }).toEqual({
      ...(base as object),
      manager_plain_questions: undefined,
    });

    const off = mergeSlice(on as never, {
      sliceType: "manager-plain-questions",
      slice: { manager_plain_questions: false },
    }) as Record<string, unknown>;
    expect("manager_plain_questions" in off).toBe(false);
    expect(off).toEqual(base);
  });

  it("no other slice touches the key", () => {
    const base = { ...defaultish, manager_plain_questions: true } as never;
    const out = mergeSlice(base, {
      sliceType: "manager-channels",
      slice: { manager_channels: true },
    }) as Record<string, unknown>;
    expect(out.manager_plain_questions).toBe(true);
  });
});

describe("checkManagerQuestion", () => {
  it("refuses a menu question from the manager when on, naming the marker and the format", () => {
    const v = checkManagerQuestion({ isManager: true, enabled: true, toolInput: PLAIN });
    expect(v.allow).toBe(false);
    expect(!v.allow && v.reason).toBe(managerQuestionRefusal());
    expect(!v.allow && v.reason).toContain(MANAGER_QUESTION_MARKER);
    expect(!v.allow && v.reason).toContain("numbered");
    expect(!v.allow && v.reason).toContain("restate");
  });

  it("changes nothing when off or when the session is not a manager", () => {
    expect(checkManagerQuestion({ isManager: true, enabled: false, toolInput: PLAIN }).allow).toBe(true);
    expect(checkManagerQuestion({ isManager: false, enabled: true, toolInput: PLAIN }).allow).toBe(true);
  });

  it("leaves only the marked escalation question a menu; an unmarked commit question is refused", () => {
    expect(checkManagerQuestion({ isManager: true, enabled: true, toolInput: MARKED }).allow).toBe(true);
    expect(checkManagerQuestion({ isManager: true, enabled: true, toolInput: COMMIT_PROMPT }).allow).toBe(false);
  });
});

describe("the manager question gate hook (266)", () => {
  let tmp: string;
  let root: string;

  beforeEach(() => {
    tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-266-")));
    root = path.join(tmp, "proj");
    fs.mkdirSync(path.join(root, ".claude"), { recursive: true });
    createEpic(root, "e1", { manager: "boss", sessionId: MGR });
  });
  afterEach(() => {
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  const setting = (on: boolean) =>
    fs.writeFileSync(
      path.join(root, ".claude", "maestro.json"),
      JSON.stringify({ ...defaultish, ...(on ? { manager_plain_questions: true } : {}) })
    );

  function hook(session: string, toolInput: unknown = PLAIN, script = HOOK, tool = "AskUserQuestion") {
    const r = spawnSync("node", [script], {
      input: JSON.stringify({
        cwd: root,
        session_id: session,
        hook_event_name: "PreToolUse",
        tool_name: tool,
        tool_input: toolInput,
      }),
      encoding: "utf8",
      env: pinnedEnv(tmp, { CLAUDE_PROJECT_DIR: root }),
    });
    expect(r.status).toBe(0);
    return r.stdout.trim() ? JSON.parse(r.stdout).hookSpecificOutput : null;
  }

  it("finds the manager by session id, even after a rename", () => {
    setManager(root, "e1", "renamed-boss");
    expect(epicOfManagerSession(root, MGR)).toBe("e1");
    expect(epicOfManagerSession(root, OTHER)).toBeNull();
  });

  it("refuses the manager's question with the plain-format instruction, under any manager name", () => {
    setting(true);
    for (const name of ["boss", "renamed-boss"]) {
      setManager(root, "e1", name);
      const out = hook(MGR);
      expect(out?.permissionDecision).toBe("deny");
      expect(out?.permissionDecisionReason).toBe(managerQuestionRefusal());
    }
  });

  it("does not depend on the skill running: the same call from any skill context is refused", () => {
    setting(true);
    // The hook sees only the tool call and the session, so a team meeting's question is the same call.
    expect(
      hook(MGR, { questions: [{ question: "Any changes to apply?", options: [{ label: "All" }] }] })
    ).not.toBeNull();
  });

  it("allows another session, and everything when the setting is off or absent", () => {
    setting(true);
    expect(hook(OTHER)).toBeNull();
    setting(false);
    expect(hook(MGR)).toBeNull();
    fs.rmSync(path.join(root, ".claude", "maestro.json"));
    expect(hook(MGR)).toBeNull();
  });

  it("leaves the marked escalation question a menu and refuses an unmarked commit question", () => {
    setting(true);
    expect(hook(MGR, MARKED)).toBeNull();
    expect(hook(MGR, COMMIT_PROMPT)?.permissionDecision).toBe("deny");
  });

  it("ignores other tools", () => {
    setting(true);
    expect(hook(MGR, { command: "ls" }, HOOK, "Bash")).toBeNull();
  });

  it("fails open on a broken or stale bundle, or a payload that is not JSON", () => {
    setting(true);
    const copy = path.join(tmp, "plugin", "scripts");
    fs.cpSync(PLUGIN_SCRIPTS, copy, { recursive: true });
    const script = path.join(copy, "maestro-manager-question-gate.js");
    expect(hook(MGR, PLAIN, script)?.permissionDecision).toBe("deny");

    // Stale: the bundle lacks the new exports.
    const bundle = path.join(copy, "lib", "maestro-epic.cjs");
    fs.writeFileSync(bundle, "module.exports = {};\n");
    expect(hook(MGR, PLAIN, script)).toBeNull();

    // Broken: the bundle does not even load.
    fs.writeFileSync(bundle, "throw new Error('broken');\n");
    expect(hook(MGR, PLAIN, script)).toBeNull();

    const r = spawnSync("node", [HOOK], { input: "not json", encoding: "utf8", env: pinnedEnv(tmp) });
    expect(r.status).toBe(0);
    expect(r.stdout.trim()).toBe("");
  });
});
