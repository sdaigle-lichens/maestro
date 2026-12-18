// `078`: the reviewer/refactor agents may write ONLY under .claude/channels/. Pure module first,
// then the real hook script spawned against a temp project, then the SendMessage hand-back digest.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

import { checkChannelWrite, isChannelOnlyAgent } from "../../src/core/channel-write-guard.js";
import { sendMessageHandoff, lastHandoffLabel } from "../../src/core/handoff-label.js";
import { pinnedEnv } from "../helpers/env.js";
import { runScript } from "../helpers/run-script.js";

let root: string;
let outside: string;

beforeEach(() => {
  root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-guard-")));
  outside = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-guard-out-")));
  fs.mkdirSync(path.join(root, ".claude", "channels", "scribe"), { recursive: true });
  fs.mkdirSync(path.join(root, "src"), { recursive: true });
});
afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
  fs.rmSync(outside, { recursive: true, force: true });
});

/** This session's own channel scope (`144`) in every pure-module check below. */
const SCOPE = "task-045";
const OTHER = "task-048";

const check = (agentType: string, file: string, tool = "Write", channelScope: string | null = SCOPE) =>
  checkChannelWrite({ cwd: root, agentType, toolName: tool, toolInput: { file_path: file }, channelScope });

describe("checkChannelWrite", () => {
  it("allows a channel file in the session's own scope for reviewer and refactor, absolute or relative, existing dir or not", () => {
    expect(check("reviewer", path.join(root, `.claude/channels/${SCOPE}/scribe/reviewer.1.md`)).allow).toBe(true);
    expect(check("maestro:refactor", `.claude/channels/${SCOPE}/backend/refactor.1.md`).allow).toBe(true);
    expect(
      check("reviewer", `.claude/channels/session-abc12345/scribe/reviewer.1.md`, "Write", "session-abc12345").allow
    ).toBe(true);
  });

  // `144`: the 045/048 collision on the write side — a confined agent can never plant a payload in
  // a concurrent session's scope, nor in the legacy unscoped root nothing delivers any more.
  it("refuses another scope's lane, the legacy unscoped root, and the channels root itself", () => {
    for (const f of [
      `.claude/channels/${OTHER}/scribe/reviewer.1.md`,
      path.join(root, `.claude/channels/${OTHER}/backend/reviewer.1.md`),
      ".claude/channels/scribe/reviewer.1.md",
      ".claude/channels/backend/refactor.1.md",
      ".claude/channels/.consumed/scribe/reviewer.1.md",
      `.claude/channels/${SCOPE}`,
      ".claude/channels/a.md",
      `.claude/channels/session-none/scribe/reviewer.1.md`,
    ]) {
      const v = check("reviewer", f);
      expect(v.allow, f).toBe(false);
      if (!v.allow) expect(v.reason).toContain(`.claude/channels/${SCOPE}/`);
    }
  });

  it("fails closed when the scope is missing or not a scope", () => {
    for (const bad of [null, "", "scribe", ".consumed", "../task-045", "task-045/scribe"]) {
      const v = check("reviewer", `.claude/channels/${SCOPE}/scribe/reviewer.1.md`, "Write", bad);
      expect(v.allow, String(bad)).toBe(false);
    }
    expect(
      checkChannelWrite({
        cwd: root,
        agentType: "reviewer",
        toolName: "Write",
        toolInput: { file_path: `.claude/channels/${SCOPE}/scribe/reviewer.1.md` },
      }).allow
    ).toBe(false);
  });

  it("refuses a scope directory that is a symlink to another scope", () => {
    fs.mkdirSync(path.join(root, ".claude", "channels", OTHER, "scribe"), { recursive: true });
    fs.symlinkSync(path.join(root, ".claude", "channels", OTHER), path.join(root, ".claude", "channels", SCOPE));
    expect(check("reviewer", `.claude/channels/${SCOPE}/scribe/reviewer.1.md`).allow).toBe(false);
  });

  it("refuses a receiver dir inside the own scope that symlinks into another scope", () => {
    fs.mkdirSync(path.join(root, ".claude", "channels", OTHER, "scribe"), { recursive: true });
    fs.mkdirSync(path.join(root, ".claude", "channels", SCOPE), { recursive: true });
    fs.symlinkSync(
      path.join(root, ".claude", "channels", OTHER, "scribe"),
      path.join(root, ".claude", "channels", SCOPE, "scribe")
    );
    expect(check("reviewer", `.claude/channels/${SCOPE}/scribe/reviewer.1.md`).allow).toBe(false);
  });

  it("refuses everything outside the lanes, with a message naming the rule", () => {
    for (const f of [
      "src/app.ts",
      path.join(root, "CLAUDE.md"),
      ".claude/maestro.json",
      "/etc/passwd",
      ".claude/channelsX/a.md",
    ]) {
      const v = check("reviewer", f);
      expect(v.allow).toBe(false);
      if (!v.allow) expect(v.reason).toMatch(/\.claude\/channels/);
    }
  });

  it("refuses .. segments, even ones that land back inside", () => {
    expect(check("reviewer", ".claude/channels/../../src/x.ts").allow).toBe(false);
    expect(check("reviewer", `.claude/channels/${SCOPE}/scribe/../scribe/a.md`).allow).toBe(false);
    expect(check("reviewer", `.claude/channels/${OTHER}/../${SCOPE}/scribe/a.md`).allow).toBe(false);
  });

  it("refuses a symlinked lane directory pointing out of the project", () => {
    fs.mkdirSync(path.join(root, ".claude", "channels", SCOPE), { recursive: true });
    fs.symlinkSync(outside, path.join(root, ".claude", "channels", SCOPE, "evil"));
    expect(check("reviewer", `.claude/channels/${SCOPE}/evil/x.md`).allow).toBe(false);
  });

  it("refuses a symlink file, live or dangling, pointing out of the lanes", () => {
    const lane = path.join(root, ".claude", "channels", SCOPE, "scribe");
    fs.mkdirSync(lane, { recursive: true });
    const live = path.join(outside, "target.md");
    fs.writeFileSync(live, "x");
    fs.symlinkSync(live, path.join(lane, "live.md"));
    fs.symlinkSync(path.join(outside, "nope.md"), path.join(lane, "dangling.md"));
    expect(check("reviewer", `.claude/channels/${SCOPE}/scribe/live.md`).allow).toBe(false);
    expect(check("reviewer", `.claude/channels/${SCOPE}/scribe/dangling.md`).allow).toBe(false);
  });

  it("refuses when .claude/channels itself is a symlink out of the project", () => {
    fs.rmSync(path.join(root, ".claude", "channels"), { recursive: true });
    fs.mkdirSync(path.join(outside, SCOPE), { recursive: true });
    fs.symlinkSync(outside, path.join(root, ".claude", "channels"));
    expect(check("reviewer", ".claude/channels/a.md").allow).toBe(false);
    expect(check("reviewer", `.claude/channels/${SCOPE}/scribe/a.md`).allow).toBe(false);
  });

  it("covers Edit, MultiEdit and NotebookEdit; reads and other tools pass", () => {
    expect(check("reviewer", "src/a.ts", "Edit").allow).toBe(false);
    expect(check("reviewer", "src/a.ts", "MultiEdit").allow).toBe(false);
    expect(
      checkChannelWrite({
        cwd: root,
        agentType: "reviewer",
        toolName: "NotebookEdit",
        toolInput: { notebook_path: "n.ipynb" },
      }).allow
    ).toBe(false);
    expect(check("reviewer", "src/a.ts", "Read").allow).toBe(true);
  });

  it("refuses a write with no resolvable path", () => {
    expect(checkChannelWrite({ cwd: root, agentType: "reviewer", toolName: "Write", toolInput: {} }).allow).toBe(false);
  });

  it("leaves every other agent alone", () => {
    for (const a of ["backend", "test", "scribe", "frontend", "", "main"]) {
      expect(check(a, "src/app.ts").allow).toBe(true);
    }
  });
});

describe("maestro-channel-write-guard.js (real script)", () => {
  const script = path.resolve(__dirname, "../../../../plugins/maestro/scripts/maestro-channel-write-guard.js");
  const run = (payload: object) =>
    spawnSync("node", [script], {
      input: JSON.stringify({ cwd: root, hook_event_name: "PreToolUse", ...payload }),
      encoding: "utf8",
      env: pinnedEnv(root),
    });

  it("denies an out-of-lane write with a PreToolUse deny decision", () => {
    const r = run({
      agent_type: "reviewer",
      tool_name: "Edit",
      tool_input: { file_path: path.join(root, "src/a.ts") },
    });
    expect(r.status).toBe(0);
    const out = JSON.parse(r.stdout);
    expect(out.hookSpecificOutput.permissionDecision).toBe("deny");
    expect(out.hookSpecificOutput.permissionDecisionReason).toMatch(/\.claude\/channels/);
  });

  /** A session whose session.json claims `task` (`144`: its channel scope is `task-<NNN>`). */
  function claim(sessionId: string, task: string | null): void {
    const dir = path.join(root, ".claude", "maestro_sessions", sessionId);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(
      path.join(dir, "session.json"),
      JSON.stringify({ workflow: "build", generated_instances: [], run_id: `run-${sessionId}`, active_task: task })
    );
  }
  const writeAs = (sessionId: string | null, file: string, agent = "reviewer") =>
    run({
      ...(sessionId ? { session_id: sessionId } : {}),
      agent_type: agent,
      tool_name: "Write",
      tool_input: { file_path: file },
    });
  const decision = (r: ReturnType<typeof run>) =>
    r.stdout === "" ? "allow" : JSON.parse(r.stdout).hookSpecificOutput.permissionDecision;

  it("is silent for a channel write in the session's own scope and for another agent", () => {
    claim("sess-045", "045-a.md");
    expect(writeAs("sess-045", ".claude/channels/task-045/scribe/reviewer.1.md").stdout).toBe("");
    expect(
      run({ agent_type: "backend", tool_name: "Write", tool_input: { file_path: path.join(root, "src/a.ts") } }).stdout
    ).toBe("");
  });

  it("two concurrent sessions: each reviewer may write only its own task scope (144)", () => {
    claim("sess-045", "045-a.md");
    claim("sess-048", "048-b.md");
    expect(decision(writeAs("sess-045", ".claude/channels/task-045/scribe/reviewer.1.md"))).toBe("allow");
    expect(decision(writeAs("sess-048", ".claude/channels/task-048/scribe/reviewer.1.md"))).toBe("allow");
    expect(decision(writeAs("sess-045", ".claude/channels/task-048/scribe/reviewer.1.md"))).toBe("deny");
    expect(decision(writeAs("sess-048", path.join(root, ".claude/channels/task-045/scribe/reviewer.1.md")))).toBe(
      "deny"
    );
    // The legacy unscoped root and anything outside the lanes stay denied.
    expect(decision(writeAs("sess-045", ".claude/channels/scribe/reviewer.1.md"))).toBe("deny");
    expect(decision(writeAs("sess-045", path.join(root, "src/a.ts")))).toBe("deny");
    expect(decision(writeAs("sess-045", path.join(outside, "x.md")))).toBe("deny");
    const reason = JSON.parse(writeAs("sess-045", ".claude/channels/task-048/scribe/reviewer.1.md").stdout)
      .hookSpecificOutput.permissionDecisionReason;
    expect(reason).toContain(".claude/channels/task-045/");
  });

  it("a session with no claimed task is confined to session-<id8>; the scope follows the env id too", () => {
    claim("abcdefgh-1234", null);
    expect(decision(writeAs("abcdefgh-1234", ".claude/channels/session-abcdefgh/scribe/reviewer.1.md"))).toBe("allow");
    expect(decision(writeAs("abcdefgh-1234", ".claude/channels/task-045/scribe/reviewer.1.md"))).toBe("deny");
    // No payload id: the pinned env id resolves the same scope.
    const viaEnv = spawnSync("node", [script], {
      input: JSON.stringify({
        cwd: root,
        hook_event_name: "PreToolUse",
        agent_type: "refactor",
        tool_name: "Write",
        tool_input: { file_path: ".claude/channels/session-abcdefgh/backend/refactor.1.md" },
      }),
      encoding: "utf8",
      env: pinnedEnv(root, { CLAUDE_CODE_SESSION_ID: "abcdefgh-1234" }),
    });
    expect(viaEnv.stdout).toBe("");
  });

  it("with no resolvable session id the scope is session-none: only that scope is writable", () => {
    expect(decision(writeAs(null, ".claude/channels/session-none/scribe/reviewer.1.md"))).toBe("allow");
    expect(decision(writeAs(null, ".claude/channels/task-045/scribe/reviewer.1.md"))).toBe("deny");
    expect(decision(writeAs(null, ".claude/channels/scribe/reviewer.1.md"))).toBe("deny");
  });
});

describe("SendMessage hand-back recovery", () => {
  const line = (name: string, input: object) =>
    JSON.stringify({ type: "assistant", message: { content: [{ type: "tool_use", name, input }] } });

  it("finds the last SendMessage carrying a HANDOFF line", () => {
    const t = [
      line("SendMessage", { message: "early\nHANDOFF: failure" }),
      "not json SendMessage",
      line("Read", {}),
      line("SendMessage", { message: "done\n`HANDOFF: success`" }),
    ].join("\n");
    expect(lastHandoffLabel(sendMessageHandoff(t))).toBe("success");
  });

  it("returns null when no SendMessage carries one", () => {
    expect(sendMessageHandoff(line("SendMessage", { message: "hi" }))).toBeNull();
  });

  it("the real SubagentStop hook logs it as a handoff, not unknown", () => {
    fs.writeFileSync(path.join(root, ".claude", "maestro.json"), "{}");
    const tp = path.join(root, "agent.jsonl");
    fs.writeFileSync(tp, line("SendMessage", { message: "ok\nHANDOFF: success" }));
    const hook = path.resolve(__dirname, "../../../../plugins/maestro/scripts/maestro-subagent-log.js");
    const childEnv: NodeJS.ProcessEnv = pinnedEnv(root);
    delete childEnv.CLAUDE_CODE_SESSION_ID;
    const r = spawnSync("node", [hook], {
      env: childEnv,
      encoding: "utf8",
      input: JSON.stringify({
        cwd: root,
        session_id: "s1",
        hook_event_name: "SubagentStop",
        agent_type: "backend",
        agent_id: "a1",
        last_assistant_message: "Sent it.",
        agent_transcript_path: tp,
      }),
    });
    expect(r.status).toBe(0);
    const log = fs
      .readFileSync(path.join(root, ".claude/maestro_sessions/s1/log.jsonl"), "utf8")
      .trim()
      .split("\n")
      .map((l) => JSON.parse(l));
    expect(log.find((e) => e.kind === "handoff")).toMatchObject({ status: "success", label: "success" });
  });
});

// `346`: a project fork of a confined agent (`reviewer-cold`, forked from `reviewer`) is confined by its
// TEMPLATE's name, read from its record in agent-forks.json. A fork with no record, or a record that cannot
// be read, is never trusted by name or by its own frontmatter.
const HOOK_346 = path.resolve(__dirname, "../../../../plugins/maestro/scripts/maestro-channel-write-guard.js");

const forkRecord = (key: string, templateName: string) =>
  JSON.stringify({
    [key]: {
      agentName: key,
      sourceTier: "plugin",
      templateBody: `---\nname: ${templateName}\ndescription: test\n---\n\nbody\n`,
    },
  });

describe("project forks of a confined agent (346)", () => {
  it("a fork with a record naming reviewer is channel-only; a namespaced plugin type is judged by name alone", () => {
    fs.writeFileSync(path.join(root, ".claude", "agent-forks.json"), forkRecord("reviewer-cold", "reviewer"));
    expect(isChannelOnlyAgent("reviewer-cold", [root])).toBe(true);
    expect(isChannelOnlyAgent("maestro:reviewer-cold", [root])).toBe(false);
    expect(isChannelOnlyAgent("maestro:reviewer", [root])).toBe(true);
    expect(isChannelOnlyAgent("reviewer", null)).toBe(true);
  });

  it("the fork is denied any write outside its own scope, and allowed its own channel file", () => {
    fs.writeFileSync(path.join(root, ".claude", "agent-forks.json"), forkRecord("reviewer-cold", "reviewer"));
    expect(check("reviewer-cold", "apps/maestro/src/core/channel-write-guard.ts").allow).toBe(false);
    expect(check("reviewer-cold", "src/index.ts").allow).toBe(false);
    expect(check("reviewer-cold", "/etc/hosts").allow).toBe(false);
    expect(check("reviewer-cold", `.claude/channels/${OTHER}/scribe/reviewer-cold.1.md`).allow).toBe(false);
    expect(check("reviewer-cold", `.claude/channels/${SCOPE}/backend/reviewer-cold.1.md`).allow).toBe(true);
    const bash = checkChannelWrite({
      cwd: root,
      agentType: "reviewer-cold",
      toolName: "Bash",
      toolInput: { command: "echo x > src/a.ts" },
      channelScope: SCOPE,
    });
    expect(bash.allow).toBe(true);
  });

  it("a record that exists only in the worktree's main root is consulted and confines the fork", () => {
    const main = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-guard-main-")));
    try {
      fs.mkdirSync(path.join(main, ".claude"), { recursive: true });
      fs.writeFileSync(path.join(main, ".claude", "agent-forks.json"), forkRecord("reviewer-cold", "reviewer"));
      const v = checkChannelWrite({
        cwd: root,
        projectDir: root,
        worktreeMainRoot: main,
        agentType: "reviewer-cold",
        toolName: "Write",
        toolInput: { file_path: "apps/maestro/src/core/x.ts" },
        channelScope: SCOPE,
      });
      expect(v.allow).toBe(false);
      expect(
        isChannelOnlyAgent("reviewer-cold", [root, main]),
        "the same lookup without the main root finds no record"
      ).toBe(true);
      expect(isChannelOnlyAgent("reviewer-cold", [root])).toBe(false);
    } finally {
      fs.rmSync(main, { recursive: true, force: true });
    }
  });

  it("a fork of a non-confined template is not confined, and a fork of refactor is", () => {
    fs.writeFileSync(path.join(root, ".claude", "agent-forks.json"), forkRecord("backend-2", "backend"));
    expect(isChannelOnlyAgent("backend-2", [root])).toBe(false);
    fs.writeFileSync(path.join(root, ".claude", "agent-forks.json"), forkRecord("refactor-2", "refactor"));
    expect(isChannelOnlyAgent("refactor-2", [root])).toBe(true);
  });

  it("a project agent with no fork record is not channel-only by name, nor by its frontmatter", () => {
    fs.mkdirSync(path.join(root, ".claude", "agents"), { recursive: true });
    fs.writeFileSync(path.join(root, ".claude", "agents", "reviewer-cold.md"), "---\nname: reviewer\n---\n\nbody\n");
    expect(isChannelOnlyAgent("reviewer-cold", [root])).toBe(false);
    expect(check("reviewer-cold", "apps/maestro/src/core/x.ts").allow).toBe(true);
    // no record file at all: ENOENT is "not a fork", not "unreadable"
    expect(fs.existsSync(path.join(root, ".claude", "agent-forks.json"))).toBe(false);
  });

  it.each([
    ["invalid JSON", "{ not json"],
    ["a JSON array", "[]"],
    ["a JSON string", '"reviewer"'],
    ["a record without templateBody", JSON.stringify({ "reviewer-cold": { agentName: "reviewer-cold" } })],
    ["a record that is not an object", JSON.stringify({ "reviewer-cold": "reviewer" })],
  ])("an unreadable record (%s) confines an agent that has a project agent file", (_label, text) => {
    fs.mkdirSync(path.join(root, ".claude", "agents"), { recursive: true });
    fs.writeFileSync(path.join(root, ".claude", "agents", "reviewer-cold.md"), "---\nname: backend\n---\n");
    fs.writeFileSync(path.join(root, ".claude", "agent-forks.json"), text);
    expect(isChannelOnlyAgent("reviewer-cold", [root])).toBe(true);
    expect(check("reviewer-cold", "apps/maestro/src/core/x.ts").allow).toBe(false);
    // the same broken record for an agent with no project file: not a fork of anything, so not confined
    expect(isChannelOnlyAgent("backend", [root])).toBe(false);
  });

  it("an unreadable record does not confine an agent that has no project agent file", () => {
    fs.writeFileSync(path.join(root, ".claude", "agent-forks.json"), "{ not json");
    expect(isChannelOnlyAgent("reviewer-cold", [root])).toBe(false);
    expect(check("reviewer-cold", "apps/maestro/src/core/x.ts").allow).toBe(true);
  });

  it("a confined name stays confined whatever a record says", () => {
    fs.writeFileSync(path.join(root, ".claude", "agent-forks.json"), forkRecord("reviewer", "backend"));
    expect(isChannelOnlyAgent("reviewer", [root])).toBe(true);
  });
});

describe("the real channel write hook for a project fork (346)", () => {
  let home: string;
  beforeEach(() => {
    home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "guard346-home-")));
  });
  afterEach(() => fs.rmSync(home, { recursive: true, force: true }));

  function hook(payload: Record<string, unknown>): { allow: boolean; reason: string } {
    const r = runScript([HOOK_346], {
      encoding: "utf8",
      env: pinnedEnv(home),
      input: JSON.stringify({ hook_event_name: "PreToolUse", session_id: "g346-hook", cwd: root, ...payload }),
    });
    expect(r.status).toBe(0);
    if (!r.stdout.trim()) return { allow: true, reason: "" };
    const out = JSON.parse(r.stdout).hookSpecificOutput;
    return { allow: out.permissionDecision !== "deny", reason: String(out.permissionDecisionReason) };
  }
  const write = (agent: string, file: string) => ({
    agent_type: agent,
    tool_name: "Write",
    tool_input: { file_path: file, content: "x" },
  });

  it("denies a record-named reviewer-cold a code write, with the channel reason", () => {
    fs.writeFileSync(path.join(root, ".claude", "agent-forks.json"), forkRecord("reviewer-cold", "reviewer"));
    const v = hook(write("reviewer-cold", "apps/maestro/src/core/x.ts"));
    expect(v.allow).toBe(false);
    expect(v.reason).toContain("channel file");
  });

  it("lets a non-confined agent with no record write the same path", () => {
    expect(hook(write("backend", "apps/maestro/src/core/x.ts")).allow).toBe(true);
    expect(hook(write("reviewer-cold", "apps/maestro/src/core/x.ts")).allow).toBe(true);
  });

  it("a corrupt record with a project agent file denies; without the file it does not", () => {
    fs.mkdirSync(path.join(root, ".claude", "agents"), { recursive: true });
    fs.writeFileSync(path.join(root, ".claude", "agent-forks.json"), "{ broken");
    fs.writeFileSync(path.join(root, ".claude", "agents", "reviewer-cold.md"), "---\nname: reviewer\n---\n");
    expect(hook(write("reviewer-cold", "apps/maestro/src/core/x.ts")).allow).toBe(false);
    fs.rmSync(path.join(root, ".claude", "agents"), { recursive: true, force: true });
    expect(hook(write("reviewer-cold", "apps/maestro/src/core/x.ts")).allow).toBe(true);
  });

  it("a hook-internal error fails closed for a confined fork, and also when the hook cannot tell the agent is not one", () => {
    fs.writeFileSync(path.join(root, ".claude", "agent-forks.json"), forkRecord("reviewer-cold", "reviewer"));
    // a numeric cwd makes the path checks throw inside the hook's try block
    const bad = { agent_type: "reviewer-cold", tool_name: "Write", tool_input: { file_path: "apps/x.ts" }, cwd: 5 };
    const v = hook(bad);
    expect(v.allow).toBe(false);
    expect(v.reason).toContain("channel write check failed");
    // the hook cannot tell whether a malformed payload's agent is a fork, so it stays confined for any agent type
    const other = hook({ ...bad, agent_type: "backend" });
    expect(other.allow).toBe(false);
    expect(other.reason).toContain("channel write check failed");
  });
});
