// QA for task 266 (manager plain questions): gaps the implementer's tests do not cover. Real hook process,
// real files under os.tmpdir(); nothing mocked.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { createEpic, setManager } from "../../src/core/epics.js";
import { escalationMarker } from "../../src/core/manager-approval.js";
import { MANAGER_QUESTION_MARKER } from "../../src/core/manager-question-gate.js";
import { pinnedEnv } from "../helpers/env.js";
import { defaultish } from "./fixtures/configs.js";
import { runScript } from "../helpers/run-script.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_SCRIPTS = path.resolve(here, "../../../../plugins/maestro/scripts");
const HOOK = path.join(PLUGIN_SCRIPTS, "maestro-manager-question-gate.js");
const SKILL = path.resolve(here, "../../../../plugins/maestro/skills/maestro-manager/SKILL.md");
const MGR = "0b5e1d3a-9c2f-4a77-8d10-0123456789ab";
const WORKER = "2d7a3f5c-1e4b-4c99-8f32-223456789abc";

const UNMARKED_COMMIT = {
  questions: [{ question: "Commit the work now?", options: [{ label: "Yes, commit" }, { label: "No" }] }],
};
const UNMARKED_MERGE = {
  questions: [{ question: "Merge task-266 into main?", options: [{ label: "Yes" }, { label: "No" }] }],
};
const MARKED_MERGE = {
  questions: [
    {
      question: `${escalationMarker("266-x.md", "merge")} Merge the work?`,
      options: [{ label: "Approve" }, { label: "Reject" }],
    },
  ],
};
const PLAIN = { questions: [{ question: "Which order?", options: [{ label: "Old" }, { label: "New" }] }] };

describe("manager question gate hook: QA gaps (266)", () => {
  let tmp: string;
  let root: string;

  beforeEach(() => {
    tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-266-qa-")));
    root = path.join(tmp, "proj");
    fs.mkdirSync(path.join(root, ".claude"), { recursive: true });
    createEpic(root, "e1", { manager: "boss", sessionId: MGR });
    fs.writeFileSync(
      path.join(root, ".claude", "maestro.json"),
      JSON.stringify({ ...defaultish, manager_plain_questions: true })
    );
  });
  afterEach(() => {
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  function run(session: string, toolInput: unknown, script = HOOK) {
    const r = runScript([script], {
      input: JSON.stringify({
        cwd: root,
        session_id: session,
        hook_event_name: "PreToolUse",
        tool_name: "AskUserQuestion",
        tool_input: toolInput,
      }),
      encoding: "utf8",
      env: pinnedEnv(tmp, { CLAUDE_PROJECT_DIR: root }),
    });
    expect(r.status).toBe(0);
    return r.stdout.trim() ? JSON.parse(r.stdout).hookSpecificOutput : null;
  }

  // m001: an UNMARKED commit- or merge-looking question is an ordinary question in the manager's session
  // and must get the plain-text refusal. Only the marked escalation question stays a menu.
  it("refuses an unmarked commit-looking question from the manager (m001)", () => {
    expect(run(MGR, UNMARKED_COMMIT)?.permissionDecision).toBe("deny");
  });

  it("refuses an unmarked merge-looking question from the manager (m001)", () => {
    expect(run(MGR, UNMARKED_MERGE)?.permissionDecision).toBe("deny");
  });

  it("still allows the marked merge escalation question in the manager session", () => {
    expect(run(MGR, MARKED_MERGE)).toBeNull();
  });

  it("refuses a plain question in the manager session and names the marker", () => {
    const out = run(MGR, PLAIN);
    expect(out?.permissionDecision).toBe("deny");
    expect(out?.permissionDecisionReason).toContain(MANAGER_QUESTION_MARKER);
  });

  it("allows a non-manager (worker) session to ask a plain question", () => {
    expect(run(WORKER, PLAIN)).toBeNull();
  });

  it("a renamed manager is still refused, and a stored name never matters", () => {
    setManager(root, "e1", "something-else-entirely");
    expect(run(MGR, PLAIN)?.permissionDecision).toBe("deny");
  });

  it("fails open when maestro.json is not parseable", () => {
    fs.writeFileSync(path.join(root, ".claude", "maestro.json"), "{ not json");
    expect(run(MGR, PLAIN)).toBeNull();
  });

  it("fails open when the plugin lib bundle is missing altogether", () => {
    const copy = path.join(tmp, "plugin", "scripts");
    fs.cpSync(PLUGIN_SCRIPTS, copy, { recursive: true });
    fs.rmSync(path.join(copy, "lib", "maestro-epic.cjs"));
    expect(run(MGR, PLAIN, path.join(copy, "maestro-manager-question-gate.js"))).toBeNull();
  });

  it("stands down when the project registers the same hook itself (arbitration)", () => {
    const settings = {
      hooks: {
        PreToolUse: [
          {
            matcher: "AskUserQuestion",
            hooks: [
              {
                type: "command",
                command: `node "$CLAUDE_PROJECT_DIR/.claude/scripts/maestro-manager-question-gate.cjs"`,
              },
            ],
          },
        ],
      },
    };
    fs.writeFileSync(path.join(root, ".claude", "settings.json"), JSON.stringify(settings));
    // `290`: the plugin copy yields only when the project's own copy (the twin) exists to run instead.
    fs.mkdirSync(path.join(root, ".claude", "scripts"), { recursive: true });
    fs.writeFileSync(path.join(root, ".claude", "scripts", "maestro-manager-question-gate.cjs"), "");
    // Without the registration the plugin copy refuses (see the test above); with it the plugin copy yields.
    expect(run(MGR, PLAIN)).toBeNull();
  });

  it("the plugin skill names the marker, the numbered options, the invitation and the restate rule", () => {
    const text = fs.readFileSync(SKILL, "utf8");
    expect(text).toContain("[maestro-question]");
    expect(text).toContain("numbered");
    expect(text).toMatch(/number or in their own words/);
    expect(text).toMatch(/[Rr]estat/);
    expect(text).toContain("approval-escalation");
  });
});

describe("same-class probes: unmarked approval-looking questions in the manager session (266)", () => {
  // Each is an ordinary question the manager asks, not a marked escalation: all must get the plain-text refusal.
  const probes: [string, unknown][] = [
    ["commit, Yes/No", UNMARKED_COMMIT],
    ["merge, Yes/No", UNMARKED_MERGE],
    [
      "approve-merge, Approve/Reject",
      {
        questions: [
          { question: "Approve merging task-266 into main?", options: [{ label: "Approve" }, { label: "Reject" }] },
        ],
      },
    ],
    [
      "ready-to-commit, Yes/No",
      { questions: [{ question: "Ready to commit the work?", options: [{ label: "Yes" }, { label: "Not yet" }] }] },
    ],
    [
      "commit-and-push, Yes/No",
      { questions: [{ question: "Commit and push?", options: [{ label: "Yes" }, { label: "No" }] }] },
    ],
    ["plain order question", PLAIN],
  ];
  let tmp2: string;
  let root2: string;
  beforeEach(() => {
    tmp2 = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-266-probe-")));
    root2 = path.join(tmp2, "proj");
    fs.mkdirSync(path.join(root2, ".claude"), { recursive: true });
    createEpic(root2, "e1", { manager: "boss", sessionId: MGR });
    fs.writeFileSync(
      path.join(root2, ".claude", "maestro.json"),
      JSON.stringify({ ...defaultish, manager_plain_questions: true })
    );
  });
  afterEach(() => fs.rmSync(tmp2, { recursive: true, force: true }));
  it.each(probes)("refuses %s from the manager", (_name, toolInput) => {
    const r = runScript([HOOK], {
      input: JSON.stringify({
        cwd: root2,
        session_id: MGR,
        hook_event_name: "PreToolUse",
        tool_name: "AskUserQuestion",
        tool_input: toolInput,
      }),
      encoding: "utf8",
      env: pinnedEnv(tmp2, { CLAUDE_PROJECT_DIR: root2 }),
    });
    expect(r.status).toBe(0);
    expect(r.stdout.trim() ? JSON.parse(r.stdout).hookSpecificOutput?.permissionDecision : null).toBe("deny");
  });
});
