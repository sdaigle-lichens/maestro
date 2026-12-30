import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  setupTmp,
  repo,
  sessDir,
  stateFile,
  script,
  readState,
  envFor,
  runAsync,
  runSync,
  stopPayload,
  transcriptNoHandoff,
  SID,
  FORBIDDEN,
  deadPid,
  DEAD_PIDNS,
  tmp,
} from "./session-state-451-cli-common.js";
import os from "node:os";
import { sweepStaleSessions } from "../../src/core/session-sweep.js";

setupTmp();

describe("451 AC1: real task-status commands racing on one session", () => {
  it("concurrent plan-step commands on one plan: every exit 0, the file parses, every step ends done", async () => {
    const root = await repo("ac1");
    const labels = ["@a", "@b", "@c", "@d", "@e", "@f"];
    const env = envFor(root);
    fs.mkdirSync(sessDir(root), { recursive: true });
    fs.writeFileSync(stateFile(root), "{}");
    const planned = runSync(script(root, "maestro-task-status.cjs"), ["plan", ...labels], env);
    expect(planned.code, planned.err).toBe(0);
    for (let round = 0; round < 4; round++) {
      const runs = await Promise.all(
        labels.map((l) => runAsync(script(root, "maestro-task-status.cjs"), ["plan-step", l, "done"], env))
      );
      for (const r of runs) expect(r.code, r.err).toBe(0);
      const parsed = readState(root);
      const steps = (parsed.plan?.steps ?? parsed.plan ?? []) as { label: string; status?: string }[];
      expect(steps.length).toBe(labels.length);
      expect(steps.every((s) => s.status === "done")).toBe(true);
      fs.writeFileSync(stateFile(root), "{}");
      const again = runSync(script(root, "maestro-task-status.cjs"), ["plan", ...labels], env);
      expect(again.code, again.err).toBe(0);
    }
  }, 120_000);
});

describe("451 AC2: a hook and handoff-issues at the same time", () => {
  it("a SubagentStop hook adding an issue races handoff-issues: the hook issue is printed or still recorded; the seeded one is printed and removed", async () => {
    const root = await repo("ac2-race");
    const env = envFor(root);
    fs.mkdirSync(sessDir(root), { recursive: true });
    for (let round = 0; round < 10; round++) {
      const newId = `hook-${round}`;
      const seed = {
        ts: "2099-01-01T00:00:00.000Z",
        agent: "maestro:backend",
        agent_id: `seed-${round}`,
        kind: "missing",
        verdict: "none",
        label: "seed",
        message: "SEED-ISSUE",
      };
      const pending = {
        ts: "2099-01-01T00:00:00.000Z",
        agent: "maestro:backend",
        agent_id: newId,
        transcript_path: "",
        run_since: "",
        cwd: root,
        scope: "",
      };
      fs.writeFileSync(
        stateFile(root),
        JSON.stringify({ run_id: "r", handoff_issues: [seed], pending_interim: { [newId]: pending } }, null, 2)
      );
      const tr = transcriptNoHandoff(path.join(tmp, `tr-${round}.jsonl`));
      const [cmd, hook] = await Promise.all([
        runAsync(script(root, "maestro-task-status.cjs"), ["handoff-issues"], env),
        runAsync(script(root, "maestro-subagent-log.cjs"), [], env, stopPayload(newId, tr)),
      ]);
      expect(cmd.code, cmd.err).toBe(0);
      expect(hook.code, hook.err).toBe(0);
      const printed = cmd.out + cmd.err;
      const left = fs.existsSync(stateFile(root)) ? readState(root) : {};
      const leftIssues = JSON.stringify(left.handoff_issues ?? []);
      expect(printed).toContain("SEED-ISSUE");
      expect(leftIssues).not.toContain("SEED-ISSUE");
      const hookKept = leftIssues.includes(newId) || printed.includes("NO HANDOFF");
      expect(hookKept, printed).toBe(true);
    }
  }, 120_000);
});

describe("451 AC5: plan on an unparseable file", () => {
  it("plan exits non-zero naming the file, prints no forbidden phrase and leaves the file byte-identical", async () => {
    const root = await repo("ac5-plan");
    const BAD = "{ not json";
    fs.mkdirSync(sessDir(root), { recursive: true });
    fs.writeFileSync(stateFile(root), BAD);
    const r = runSync(script(root, "maestro-task-status.cjs"), ["plan", "@a", "@b"], envFor(root));
    expect(r.code).not.toBe(0);
    expect(r.err + r.out).toContain(stateFile(root));
    expect(r.err + r.out).not.toMatch(FORBIDDEN);
    expect(fs.readFileSync(stateFile(root), "utf8")).toBe(BAD);
  });
});

describe("451 AC4: the dead-lock bound and a write into a deleted session folder", () => {
  it("a lock folder left by a dead process is broken: the write succeeds within the bound", async () => {
    const root = await repo("deadlock");
    fs.mkdirSync(sessDir(root), { recursive: true });
    fs.writeFileSync(stateFile(root), JSON.stringify({ run_id: "keep" }));
    const lock = path.join(sessDir(root), "session.json.lock");
    fs.mkdirSync(lock);
    fs.writeFileSync(
      path.join(lock, "owner"),
      JSON.stringify({ token: "dead-token", pid: deadPid, host: os.hostname(), pidns: DEAD_PIDNS, start: "" })
    );
    const t0 = Date.now();
    const r = await runAsync(
      script(root, "maestro-subagent-log.cjs"),
      [],
      envFor(root),
      JSON.stringify({
        session_id: SID,
        hook_event_name: "SubagentStart",
        agent_type: "maestro:backend",
        agent_id: "dl-1",
      })
    );
    const took = Date.now() - t0;
    expect(r.code, r.err).toBe(0);
    expect(took).toBeLessThan(5000);
    expect(readState(root).run_id).toBe("keep");
    expect(fs.existsSync(lock)).toBe(false);
  });

  it("a hook write into a deleted session folder fails open and does not bring the folder back", async () => {
    const root = await repo("deleted");
    fs.mkdirSync(sessDir(root), { recursive: true });
    // Deleted the way the product deletes one: the app's sweep (an idle folder with no live heartbeat).
    const swept = sweepStaleSessions([root], { now: Date.now() + 60_000, idleCapMs: 0, env: {} });
    expect(swept.removed).toEqual([{ projectRoot: root, sessionId: SID }]);
    expect(fs.existsSync(sessDir(root))).toBe(false);
    const tr = transcriptNoHandoff(path.join(tmp, "tr-deleted.jsonl"));
    const r = await runAsync(script(root, "maestro-subagent-log.cjs"), [], envFor(root), stopPayload("del-1", tr));
    expect(r.code, r.err).toBe(0);
    expect(fs.existsSync(sessDir(root))).toBe(false);
  });
});
