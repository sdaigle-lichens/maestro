// `425`: the stop hook records the skills a workflow agent really loaded, read from its own transcript, as
// `loaded_skills` on its handoff log entry. Three ways count (a Skill call, a Read or Bash of an offered SKILL.md, a
// Code Mode snippet). An unreadable or incomplete transcript is "unknown", never []. A resumed run lists the skills its
// earlier runs loaded. Pure cases first; then the REAL SubagentStop hook over a temp project, nothing mocked.

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { awaitLoadedSkills, loadedSkillsFromTranscript } from "../../src/core/loaded-skills.js";
import type { MaestroConfigV3 } from "../../src/core/types.js";
import { pinnedEnv } from "../helpers/env.js";
import { runScript } from "../helpers/run-script.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const SUBAGENT_LOG = path.resolve(here, "../../../../plugins/maestro/scripts/maestro-subagent-log.js");
const SESS = "sess-425-aaaa";
const OFFERED = ["task-queue", "maestro-architecture", "code-graph:scribe"];
const FINAL = "verdict: SUCCESS\nresult: ok\nchecks: none\nnot run or failed: none\ndoubts: none\nHANDOFF: success";

vi.setConfig({ testTimeout: 30_000 });

const L = (o: unknown) => JSON.stringify(o) + "\n";
const call = (id: string, name: string, input: unknown) =>
  L({ type: "assistant", message: { role: "assistant", content: [{ type: "tool_use", id, name, input }] } });
const result = (id: string, isError = false) =>
  L({
    type: "user",
    message: { role: "user", content: [{ type: "tool_result", tool_use_id: id, is_error: isError, content: "x" }] },
  });
const text = (t: string) =>
  L({ type: "assistant", message: { role: "assistant", content: [{ type: "text", text: t }] } });
const prompt = (t: string) => L({ type: "user", message: { role: "user", content: t } });

describe("loadedSkillsFromTranscript: the three ways a run loads a skill (425, pure)", () => {
  const done = text(FINAL);
  const tr = (...parts: string[]) => parts.join("");

  it("a Skill call counts, offered or not, and is listed once in first-load order", () => {
    const t = tr(
      prompt("go"),
      call("s1", "Skill", { skill: "task-queue" }),
      result("s1"),
      call("s2", "Skill", { skill: "task-queue" }),
      result("s2"),
      call("s3", "Skill", { skill: "other-skill" }),
      result("s3"),
      done
    );
    expect(loadedSkillsFromTranscript(t, OFFERED, FINAL)).toEqual(["task-queue", "other-skill"]);
  });

  it("a Read of an offered SKILL.md counts; a plugin id is mapped from its SKILL.md folder", () => {
    const t = tr(
      prompt("go"),
      call("r1", "Read", { file_path: "/p/.claude/skills/maestro-architecture/SKILL.md" }),
      result("r1"),
      call("r2", "Read", { file_path: "/p/plugins/code-graph/skills/scribe/SKILL.md" }),
      result("r2"),
      done
    );
    expect(loadedSkillsFromTranscript(t, OFFERED, FINAL)).toEqual(["maestro-architecture", "code-graph:scribe"]);
  });

  it("a Read of a SKILL.md whose folder no offered id names does not count", () => {
    const t = tr(
      prompt("go"),
      call("r1", "Read", { file_path: "/p/.claude/skills/not-offered/SKILL.md" }),
      result("r1"),
      done
    );
    expect(loadedSkillsFromTranscript(t, OFFERED, FINAL)).toEqual([]);
  });

  it("a Bash command mentioning an offered SKILL.md counts", () => {
    const t = tr(
      prompt("go"),
      call("b1", "Bash", { command: "cat .claude/skills/task-queue/SKILL.md" }),
      result("b1"),
      done
    );
    expect(loadedSkillsFromTranscript(t, OFFERED, FINAL)).toEqual(["task-queue"]);
  });

  it("a Code Mode snippet counts through Skill({skill}) and through an offered SKILL.md path", () => {
    const t = tr(
      prompt("go"),
      call("c1", "REPL", { code: 'await tools.Skill({skill: "code-graph:scribe"})' }),
      result("c1"),
      call("c2", "REPL", { code: 'await Read(".claude/skills/maestro-architecture/SKILL.md")' }),
      result("c2"),
      done
    );
    expect(loadedSkillsFromTranscript(t, OFFERED, FINAL)).toEqual(["code-graph:scribe", "maestro-architecture"]);
  });

  it("a Code Mode snippet that only names a skill, with no Skill call or SKILL.md path, does not count", () => {
    const t = tr(prompt("go"), call("c1", "REPL", { code: 'const note = "task-queue is useful"' }), result("c1"), done);
    expect(loadedSkillsFromTranscript(t, OFFERED, FINAL)).toEqual([]);
  });

  it("a call whose tool_result is an error does not count", () => {
    const t = tr(prompt("go"), call("s1", "Skill", { skill: "task-queue" }), result("s1", true), done);
    expect(loadedSkillsFromTranscript(t, OFFERED, FINAL)).toEqual([]);
  });

  it("a torn JSONL line is skipped and the rest still reads", () => {
    const t = tr(
      prompt("go"),
      '{"type":"assistant","message":{"content":[{"type":"tool_use"',
      "\n",
      call("s1", "Skill", { skill: "task-queue" }),
      result("s1"),
      done
    );
    expect(loadedSkillsFromTranscript(t, OFFERED, FINAL)).toEqual(["task-queue"]);
  });

  it("a resumed run lists the skills its earlier run loaded, because they are still in its context", () => {
    const earlier = tr(prompt("first run"), call("s1", "Skill", { skill: "task-queue" }), result("s1"), text("first"));
    const resumed = tr(
      prompt("fix the defect"),
      call("r1", "Read", { file_path: "/p/.claude/skills/maestro-architecture/SKILL.md" }),
      result("r1"),
      done
    );
    expect(loadedSkillsFromTranscript(earlier + resumed, OFFERED, FINAL)).toEqual([
      "task-queue",
      "maestro-architecture",
    ]);
  });

  it("a null transcript, one with no parsable entry, or an empty one is unknown, never []", () => {
    expect(loadedSkillsFromTranscript(null, OFFERED, FINAL)).toBe("unknown");
    expect(loadedSkillsFromTranscript("not json\n{broken\n", OFFERED, FINAL)).toBe("unknown");
    expect(loadedSkillsFromTranscript("", OFFERED, FINAL)).toBe("unknown");
  });

  it("a transcript not complete yet is unknown: its last text is not the final message and no hand-back is in it", () => {
    const t = tr(prompt("go"), call("s1", "Skill", { skill: "task-queue" }), result("s1"), text("still working"));
    expect(loadedSkillsFromTranscript(t, OFFERED, FINAL)).toBe("unknown");
  });

  it("a complete run with no load reads as [] (the agent really loaded nothing)", () => {
    expect(loadedSkillsFromTranscript(tr(prompt("go"), done), OFFERED, FINAL)).toEqual([]);
  });
});

describe("awaitLoadedSkills: waits for a late flush, gives up as unknown (425, pure)", () => {
  const complete = tr2(prompt("go"), call("s1", "Skill", { skill: "task-queue" }), result("s1"), text(FINAL));
  function tr2(...p: string[]) {
    return p.join("");
  }

  it("an unreadable transcript is unknown at once, with no wait", async () => {
    const sleep = vi.fn(async () => {});
    expect(await awaitLoadedSkills(() => null, sleep, OFFERED, FINAL, 3000, 100)).toBe("unknown");
    expect(sleep).not.toHaveBeenCalled();
  });

  it("a transcript flushed late is read once it is complete", async () => {
    const reads = [text("half"), complete];
    const sleep = vi.fn(async () => {});
    const got = await awaitLoadedSkills(() => reads.shift() ?? complete, sleep, OFFERED, FINAL, 3000, 100);
    expect(got).toEqual(["task-queue"]);
    expect(sleep).toHaveBeenCalledTimes(1);
  });

  it("a transcript that never completes ends as unknown when the wait is spent", async () => {
    const never = text("still going");
    const sleep = vi.fn(async () => {});
    expect(await awaitLoadedSkills(() => never, sleep, OFFERED, FINAL, 300, 100)).toBe("unknown");
  });
});

// The REAL SubagentStop hook over a temp project. The config offers task-queue (loaded) and maestro-architecture and
// code-graph:scribe (referenced) to the agent `test`.
const CONFIG = {
  version: 3,
  agents_available: ["test", "helper"],
  skills_available: [],
  workflow_instances: [
    {
      name: "test",
      agent: "test",
      loaded_skills: ["task-queue"],
      referenced_skills: ["maestro-architecture", "code-graph:scribe"],
    },
  ],
  workflows: [
    {
      name: "Pipeline",
      nodes: [{ id: "test", type: "agent", instance: "test", position: { x: 0, y: 0 } }],
      edges: [],
    },
  ],
  rules: [],
} as unknown as MaestroConfigV3;

describe("maestro-subagent-log.js, the real SubagentStop hook records loaded_skills (425)", () => {
  let tmp: string;
  let root: string;
  const sessDir = () => path.join(root, ".claude", "maestro_sessions", SESS);
  const logPath = () => path.join(sessDir(), "log.jsonl");

  beforeEach(() => {
    tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-425-")));
    root = path.join(tmp, "proj");
    fs.mkdirSync(sessDir(), { recursive: true });
    fs.mkdirSync(path.join(root, ".claude"), { recursive: true });
    fs.writeFileSync(path.join(root, ".claude", "maestro.json"), JSON.stringify(CONFIG));
    fs.writeFileSync(
      path.join(sessDir(), "session.json"),
      JSON.stringify({ workflow: "Pipeline", generated_instances: [], run_id: null })
    );
    fs.writeFileSync(
      logPath(),
      JSON.stringify({ kind: "dispatch", ts: "2099-10-01T10:00:00.000Z", agent_id: "a1", agent: "test" }) + "\n"
    );
  });
  afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

  function stop(agentType: string, transcript: string | null, last: string = FINAL) {
    const tPath = path.join(tmp, "agent-a1.jsonl");
    if (transcript !== null) fs.writeFileSync(tPath, transcript);
    const input = {
      cwd: root,
      session_id: SESS,
      hook_event_name: "SubagentStop",
      agent_type: agentType,
      agent_id: "a1",
      agent_transcript_path: transcript === null ? path.join(tmp, "missing.jsonl") : tPath,
      last_assistant_message: last,
    };
    const env = {
      ...pinnedEnv(tmp, { CLAUDE_PROJECT_DIR: root, CLAUDE_CODE_SESSION_ID: SESS }),
      MAESTRO_HANDBACK_WAIT_MS: "0",
    };
    const r = runScript([SUBAGENT_LOG], { input: JSON.stringify(input), encoding: "utf8", env });
    expect(r.status, r.stderr).toBe(0);
    const handoffs = fs
      .readFileSync(logPath(), "utf8")
      .split("\n")
      .filter(Boolean)
      .map((l) => JSON.parse(l))
      .filter((e) => e.kind === "handoff" && e.agent_id === "a1");
    return handoffs.at(-1);
  }

  it("the three ways are logged as one list, first-load order, offered or not", () => {
    const t =
      prompt("go") +
      call("s1", "Skill", { skill: "task-queue" }) +
      result("s1") +
      call("r1", "Read", { file_path: "/p/.claude/skills/maestro-architecture/SKILL.md" }) +
      result("r1") +
      call("c1", "REPL", { code: 'await tools.Skill({skill: "code-graph:scribe"})' }) +
      result("c1") +
      text(FINAL);
    expect(stop("maestro:test", t)).toMatchObject({
      loaded_skills: ["task-queue", "maestro-architecture", "code-graph:scribe"],
    });
  });

  it("a resumed run logs the skills an earlier run loaded too", () => {
    const t =
      prompt("first") +
      call("s1", "Skill", { skill: "task-queue" }) +
      result("s1") +
      text("first done") +
      prompt("resumed") +
      call("r1", "Read", { file_path: "/p/.claude/skills/maestro-architecture/SKILL.md" }) +
      result("r1") +
      text(FINAL);
    expect(stop("maestro:test", t)).toMatchObject({ loaded_skills: ["task-queue", "maestro-architecture"] });
  });

  it("an unreadable transcript is logged as unknown, never []", () => {
    expect(stop("maestro:test", null)).toMatchObject({ loaded_skills: "unknown" });
  });

  it("an incomplete transcript is logged as unknown", () => {
    const t = prompt("go") + call("s1", "Skill", { skill: "task-queue" }) + result("s1") + text("still working");
    expect(stop("maestro:test", t, FINAL)).toMatchObject({ loaded_skills: "unknown" });
  });

  it("a helper with no workflow instance logs no loaded_skills field at all", () => {
    const t = prompt("go") + call("s1", "Skill", { skill: "task-queue" }) + result("s1") + text(FINAL);
    const entry = stop("maestro:helper", t);
    expect(entry).toBeTruthy();
    expect(entry).not.toHaveProperty("loaded_skills");
  });
});
