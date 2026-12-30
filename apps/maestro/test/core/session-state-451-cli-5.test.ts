import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { sweepStaleSessions } from "../../src/core/session-sweep.js";
import {
  setupTmp,
  repo,
  sessDir,
  stateFile,
  script,
  envFor,
  runAsync,
  runSync,
  git,
  SID,
} from "./session-state-451-cli-common.js";

setupTmp();

const BLOCK = /"decision"\s*:\s*"block"|"continue"\s*:\s*false/;

/** Every file under a folder with its bytes, so "nothing was written" is a real comparison. */
function snap(dir: string): Record<string, string> {
  const out: Record<string, string> = {};
  const walk = (d: string) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else out[path.relative(dir, p)] = fs.readFileSync(p, "utf8");
    }
  };
  if (fs.existsSync(dir)) walk(dir);
  return out;
}

function hookPath(root: string, base: string): string {
  const p = script(root, base);
  expect(fs.existsSync(p), p).toBe(true);
  return p;
}

/** A session moved into a task worktree by task-status worktree (the session folder is then the worktree's). */
async function movedSession(name: string) {
  const root = await repo(name);
  fs.mkdirSync(sessDir(root), { recursive: true });
  fs.writeFileSync(stateFile(root), JSON.stringify({ run_id: "live", workflow: "w" }));
  const bind = runSync(hookPath(root, "maestro-task-status.cjs"), ["worktree", "001-a.md"], envFor(root));
  expect(bind.code, bind.err).toBe(0);
  const line = git(root, "worktree", "list", "--porcelain")
    .split("\n")
    .find((l) => l.startsWith("worktree ") && !l.endsWith(root));
  expect(line, "a worktree was created").toBeTruthy();
  const wt = line!.slice("worktree ".length);
  return { root, wt, mainSession: sessDir(root), wtSession: path.join(wt, ".claude", "maestro_sessions", SID) };
}

const sweepNow = (root: string) => sweepStaleSessions([root], { now: Date.now() + 60_000, idleCapMs: 0, env: {} });

const HOOKS: { base: string; payload: (cwd: string) => Record<string, unknown> }[] = [
  {
    base: "maestro-next-action.cjs",
    payload: (cwd) => ({
      session_id: SID,
      cwd,
      hook_event_name: "SubagentStop",
      agent_type: "maestro:backend",
      agent_id: "w-1",
    }),
  },
  {
    base: "maestro-handback-gate.cjs",
    payload: (cwd) => ({
      session_id: SID,
      cwd,
      hook_event_name: "PreToolUse",
      tool_name: "SendMessage",
      tool_input: {},
      agent_type: "maestro:backend",
      agent_id: "w-2",
    }),
  },
  {
    base: "maestro-inject-agent-context.cjs",
    payload: (cwd) => ({
      session_id: SID,
      cwd,
      hook_event_name: "SubagentStart",
      agent_type: "maestro:backend",
      agent_id: "w-3",
    }),
  },
  {
    base: "maestro-resume-target.cjs",
    payload: (cwd) => ({ session_id: SID, cwd, hook_event_name: "SessionStart", source: "resume" }),
  },
];

describe("451 cold-review: worktree-side probes after the sweep (the worktree's own hooks)", () => {
  for (const h of HOOKS) {
    it(`${h.base} run in the worktree after the sweep: exit 0, no block, neither folder brought back`, async () => {
      const s = await movedSession(`wtp-${h.base}`);
      expect(sweepNow(s.root).removed.length).toBe(1);
      expect(fs.existsSync(s.wtSession)).toBe(false);
      const r = await runAsync(hookPath(s.wt, h.base), [], envFor(s.wt), JSON.stringify(h.payload(s.wt)));
      expect(r.code, r.err).toBe(0);
      expect(r.out).not.toMatch(BLOCK);
      expect(fs.existsSync(s.wtSession), "worktree session folder recreated").toBe(false);
      expect(fs.existsSync(s.mainSession), "main session folder recreated").toBe(false);
    });
  }

  it("task-status plan run in the worktree after the sweep: neither folder brought back", async () => {
    const s = await movedSession("wtp-plan");
    sweepNow(s.root);
    runSync(hookPath(s.wt, "maestro-task-status.cjs"), ["plan", "one", "two"], envFor(s.wt));
    expect(fs.existsSync(s.wtSession), "worktree session folder recreated").toBe(false);
    expect(fs.existsSync(s.mainSession), "main session folder recreated").toBe(false);
  });
});

describe("451 cold-review: a mark that fails in the worktree after main's mark was written", () => {
  it("the sweep keeps the folders and rolls main's mark back; a late hook in main writes nothing new", async () => {
    const s = await movedSession("wt-markfail");
    const wtMs = path.join(s.wt, ".claude", "maestro_sessions");
    fs.chmodSync(wtMs, 0o500);
    try {
      // proof of the condition: a plain write into the read-only worktree marks folder fails
      expect(() => fs.mkdirSync(path.join(wtMs, "probe-dir"))).toThrow();
      expect(sweepNow(s.root).removed, "the session is kept when a mark fails").toEqual([]);
      expect(fs.existsSync(s.mainSession), "main folder kept").toBe(true);
      expect(
        fs.existsSync(path.join(s.root, ".claude", "maestro_sessions", ".swept", SID)),
        "main's mark rolled back"
      ).toBe(false);
    } finally {
      fs.chmodSync(wtMs, 0o755);
    }
  });

  it("a leftover main mark: a late hook writes nothing into main; a SessionStart revive clears the mark and the session writes again", async () => {
    const s = await movedSession("wt-leftover");
    const markDir = path.join(s.root, ".claude", "maestro_sessions", ".swept");
    fs.mkdirSync(markDir, { recursive: true });
    fs.writeFileSync(path.join(markDir, SID), "");
    const before = snap(s.mainSession);
    const late = await runAsync(
      hookPath(s.root, "maestro-subagent-log.cjs"),
      [],
      envFor(s.root),
      JSON.stringify({
        session_id: SID,
        cwd: s.root,
        hook_event_name: "SubagentStart",
        agent_type: "maestro:backend",
        agent_id: "late-m",
      })
    );
    expect(late.code, late.err).toBe(0);
    expect(snap(s.mainSession), "late hook wrote into main").toEqual(before);
    expect(fs.existsSync(path.join(s.mainSession, "log.jsonl")), "late hook wrote a log line into main").toBe(false);

    const rev = await runAsync(
      hookPath(s.root, "maestro-session-heartbeat.cjs"),
      [],
      envFor(s.root),
      JSON.stringify({ session_id: SID, cwd: s.root, hook_event_name: "SessionStart", source: "startup" })
    );
    expect(rev.code, rev.err).toBe(0);
    expect(fs.existsSync(path.join(markDir, SID)), "mark cleared by revive").toBe(false);
    const after = await runAsync(
      hookPath(s.root, "maestro-subagent-log.cjs"),
      [],
      envFor(s.root),
      JSON.stringify({
        session_id: SID,
        cwd: s.root,
        hook_event_name: "SubagentStart",
        agent_type: "maestro:backend",
        agent_id: "revived-1",
      })
    );
    expect(after.code, after.err).toBe(0);
    const wtLog = path.join(s.wtSession, "log.jsonl");
    expect(
      fs.existsSync(wtLog) && fs.readFileSync(wtLog, "utf8").includes("revived-1"),
      "revived session writes its log again (bound to the worktree)"
    ).toBe(true);
  });
});
