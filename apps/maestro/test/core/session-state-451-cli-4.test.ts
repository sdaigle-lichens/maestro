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
  PLUGIN_ROOT,
} from "./session-state-451-cli-common.js";

setupTmp();

const BLOCK = /"decision"\s*:\s*"block"|"continue"\s*:\s*false/;

/** The installed .cjs script; asserts it exists so a missing name can never pass by comparison. */
function hookPath(root: string, base: string): string {
  const p = script(root, base);
  expect(fs.existsSync(p), p).toBe(true);
  return p;
}

/** A project whose session folder the app's sweep deleted (an idle folder with no live heartbeat). */
async function sweptRepo(name: string): Promise<string> {
  const root = await repo(name);
  fs.mkdirSync(sessDir(root), { recursive: true });
  fs.writeFileSync(stateFile(root), JSON.stringify({ run_id: "gone", workflow: "w" }));
  const sw = sweepStaleSessions([root], { now: Date.now() + 60_000, idleCapMs: 0, env: {} });
  expect(sw.removed).toEqual([{ projectRoot: root, sessionId: SID }]);
  expect(fs.existsSync(sessDir(root))).toBe(false);
  return root;
}

const HOOKS: { base: string; payload: Record<string, unknown> }[] = [
  {
    base: "maestro-next-action.cjs",
    payload: { hook_event_name: "SubagentStop", agent_type: "maestro:backend", agent_id: "d-1" },
  },
  {
    base: "maestro-handback-gate.cjs",
    payload: {
      hook_event_name: "PreToolUse",
      tool_name: "SendMessage",
      tool_input: {},
      agent_type: "maestro:backend",
      agent_id: "d-2",
    },
  },
  {
    base: "maestro-inject-agent-context.cjs",
    payload: { hook_event_name: "SubagentStart", agent_type: "maestro:backend", agent_id: "d-3" },
  },
  { base: "maestro-resume-target.cjs", payload: { hook_event_name: "SessionStart", source: "resume" } },
  {
    base: "maestro-subagent-log.cjs",
    payload: { hook_event_name: "SubagentStart", agent_type: "maestro:backend", agent_id: "d-4" },
  },
];

describe("451 AC2/AC4: a hook firing after the app's sweep deleted the session folder", () => {
  for (const h of HOOKS) {
    it(`${h.base} after the sweep: exit as on a never-made folder, no block, the folder is not brought back`, async () => {
      const never = await repo(`dl-never-${h.base}`);
      const gone = await sweptRepo(`dl-gone-${h.base}`);
      const base = await runAsync(
        hookPath(never, h.base),
        [],
        envFor(never),
        JSON.stringify({ session_id: SID, cwd: never, ...h.payload })
      );
      const r = await runAsync(
        hookPath(gone, h.base),
        [],
        envFor(gone),
        JSON.stringify({ session_id: SID, cwd: gone, ...h.payload })
      );
      expect(r.code, r.err).toBe(base.code);
      expect(r.out).not.toMatch(BLOCK);
      expect(fs.existsSync(sessDir(gone)), "session folder recreated").toBe(false);
    });
  }

  it("maestro-team-meeting.cjs after the sweep: exit as on a never-made folder, the folder is not brought back", async () => {
    const never = await repo("dl-never-tm");
    const gone = await sweptRepo("dl-gone-tm");
    const base = runSync(path.join(PLUGIN_ROOT, "scripts", "maestro-team-meeting.cjs"), [], envFor(never));
    const r = runSync(path.join(PLUGIN_ROOT, "scripts", "maestro-team-meeting.cjs"), [], envFor(gone));
    expect(r.code).toBe(base.code);
    expect(fs.existsSync(sessDir(gone)), "session folder recreated").toBe(false);
  });

  it("task-status plan after the sweep: exit as on a never-made folder, the folder is not brought back", async () => {
    const never = await repo("dl-never-plan");
    const gone = await sweptRepo("dl-gone-plan");
    const base = runSync(hookPath(never, "maestro-task-status.cjs"), ["plan", "one", "two"], envFor(never));
    const r = runSync(hookPath(gone, "maestro-task-status.cjs"), ["plan", "one", "two"], envFor(gone));
    expect(r.code).toBe(base.code);
    expect(fs.existsSync(sessDir(gone)), "session folder recreated").toBe(false);
  });
});

describe("451 cold-review open case: a session moved into a worktree, then swept", () => {
  it("a late hook running in the worktree does not recreate the worktree's session folder", async () => {
    const root = await repo("wt-late");
    fs.mkdirSync(sessDir(root), { recursive: true });
    fs.writeFileSync(stateFile(root), JSON.stringify({ run_id: "live", workflow: "w" }));
    const bind = runSync(hookPath(root, "maestro-task-status.cjs"), ["worktree", "001-a.md"], envFor(root));
    expect(bind.code, bind.err).toBe(0);
    const line = git(root, "worktree", "list", "--porcelain")
      .split("\n")
      .find((l) => l.startsWith("worktree ") && !l.endsWith(root));
    expect(line, "a worktree was created").toBeTruthy();
    const wt = line!.slice("worktree ".length);
    const wtSession = path.join(wt, ".claude", "maestro_sessions", SID);
    expect(fs.existsSync(wtSession), "the worktree holds the moved session").toBe(true);

    const sw = sweepStaleSessions([root], { now: Date.now() + 60_000, idleCapMs: 0, env: {} });
    expect(sw.removed.length).toBe(1);
    expect(fs.existsSync(wtSession), "the sweep removed the worktree's folder").toBe(false);

    const late = await runAsync(
      hookPath(wt, "maestro-subagent-log.cjs"),
      [],
      envFor(wt),
      JSON.stringify({
        session_id: SID,
        cwd: wt,
        hook_event_name: "SubagentStart",
        agent_type: "maestro:backend",
        agent_id: "late-1",
      })
    );
    expect(late.code, late.err).toBe(0);
    expect(fs.existsSync(wtSession), "a late hook in the worktree recreated the swept folder").toBe(false);
  });
});
