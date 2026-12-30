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
  tmp,
  git,
  PLUGIN_ROOT,
} from "./session-state-451-cli-common.js";

setupTmp();

const outsideFile = (name: string, body: string) => {
  const p = path.join(tmp, name);
  fs.writeFileSync(p, body);
  return p;
};

describe("451 AC4: no-follow of recordWorktreeBlock and session-end dropRunId", () => {
  it("task-status worktree never writes through a session.json link (recordWorktreeBlock)", async () => {
    const root = await repo("nofollow-wt");
    const out = outsideFile("out-wt.json", '{"run_id":"SECRET-451"}\n');
    const before = fs.readFileSync(out, "utf8");
    fs.mkdirSync(sessDir(root), { recursive: true });
    fs.symlinkSync(out, stateFile(root));
    runSync(script(root, "maestro-task-status.cjs"), ["worktree", "001-a.md"], envFor(root));
    expect(fs.readFileSync(out, "utf8")).toBe(before);
  });

  it("session-end (SessionEnd hook) never writes dropRunId through a session.json link", async () => {
    const root = await repo("nofollow-end");
    const out = outsideFile("out-end.json", '{"run_id":"SECRET-451-END"}\n');
    const before = fs.readFileSync(out, "utf8");
    fs.mkdirSync(sessDir(root), { recursive: true });
    fs.symlinkSync(out, stateFile(root));
    await runAsync(
      script(root, "maestro-session-cleanup.cjs"),
      [],
      envFor(root),
      JSON.stringify({ session_id: SID, cwd: root, hook_event_name: "SessionEnd", reason: "clear" })
    );
    expect(fs.readFileSync(out, "utf8")).toBe(before);
  });

  it("positive control: a plain session.json loses its run_id at a final SessionEnd (dropRunId reached)", async () => {
    const root = await repo("nofollow-pos");
    fs.mkdirSync(sessDir(root), { recursive: true });
    fs.writeFileSync(stateFile(root), JSON.stringify({ run_id: "drop-me", workflow: "w" }));
    await runAsync(
      script(root, "maestro-session-cleanup.cjs"),
      [],
      envFor(root),
      JSON.stringify({ session_id: SID, cwd: root, hook_event_name: "SessionEnd", reason: "clear" })
    );
    const left = fs.existsSync(stateFile(root)) ? readState(root) : {};
    expect(left.run_id).toBeUndefined();
  });
});

describe("451 AC4: a write racing the move of the session into a worktree", () => {
  for (let round = 0; round < 3; round++) {
    it(`round ${round}: a hook issue written while task-status worktree moves the state is kept, and the lock is not copied`, async () => {
      const root = await repo(`wt-race-${round}`);
      const newId = `wt-hook-${round}`;
      const env = envFor(root);
      fs.mkdirSync(sessDir(root), { recursive: true });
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
        JSON.stringify({ run_id: "keep-run", pending_interim: { [newId]: pending } }, null, 2)
      );
      const tr = transcriptNoHandoff(path.join(tmp, `wt-tr-${round}.jsonl`));
      const [cmd, hook] = await Promise.all([
        runAsync(script(root, "maestro-task-status.cjs"), ["worktree", "001-a.md"], env),
        runAsync(script(root, "maestro-subagent-log.cjs"), [], env, stopPayload(newId, tr)),
      ]);
      expect(hook.code, hook.err).toBe(0);
      expect(cmd.code, cmd.err).toBe(0);
      const wtLine = git(root, "worktree", "list", "--porcelain")
        .split("\n")
        .find((l) => l.startsWith("worktree ") && !l.endsWith(root));
      expect(wtLine, "a worktree was created").toBeTruthy();
      const wtRoot = wtLine!.slice("worktree ".length);
      const wtSess = path.join(wtRoot, ".claude", "maestro_sessions", SID);
      // the lock is never copied into the worktree's session folder
      expect(fs.existsSync(path.join(wtSess, "session.json.lock"))).toBe(false);
      // the hook's write is not lost: it is in the moved state (worktree) or still in main's file
      const candidates = [path.join(wtSess, "session.json"), stateFile(root)].filter((f) => fs.existsSync(f));
      const texts = candidates.map((f) => fs.readFileSync(f, "utf8"));
      const found = texts.some((t) => t.includes(newId) || t.includes("NO HANDOFF"));
      const hookIssued = hook.out.includes("handoff problem") || hook.out.includes("blocked on you");
      expect(hookIssued).toBe(true);
      expect(found, JSON.stringify(texts.map((t) => t.slice(0, 300)))).toBe(true);
      expect(texts.some((t) => t.includes("keep-run"))).toBe(true);
    }, 60_000);
  }
});

describe("451 AC6: the writing hooks on an unparseable file", () => {
  const BAD = "{ not json";
  const hooks: { name: string; event: string; payload: Record<string, unknown> }[] = [
    {
      name: "maestro-next-action.cjs",
      event: "SubagentStop",
      payload: { hook_event_name: "SubagentStop", agent_type: "maestro:backend", agent_id: "h-1" },
    },
    {
      name: "maestro-handback-gate.cjs",
      event: "PreToolUse",
      payload: {
        hook_event_name: "PreToolUse",
        tool_name: "SendMessage",
        tool_input: {},
        agent_type: "maestro:backend",
        agent_id: "h-2",
      },
    },
    {
      name: "maestro-inject-agent-context.cjs",
      event: "SubagentStart",
      payload: { hook_event_name: "SubagentStart", agent_type: "maestro:backend", agent_id: "h-3" },
    },
    {
      name: "maestro-resume-target.cjs",
      event: "SessionStart",
      payload: { hook_event_name: "SessionStart", source: "resume" },
    },
  ];
  for (const h of hooks) {
    it(`${h.name} on an unparseable file: exit as on a missing file, blocks nothing, file byte-identical`, async () => {
      const missing = await repo(`ac6-missing-${h.name}`);
      const badRoot = await repo(`ac6-bad-${h.name}`);
      fs.mkdirSync(sessDir(badRoot), { recursive: true });
      fs.writeFileSync(stateFile(badRoot), BAD);
      const payload = JSON.stringify({ session_id: SID, cwd: badRoot, ...h.payload });
      expect(fs.existsSync(script(badRoot, h.name)), "the installed script exists").toBe(true);
      const base = await runAsync(
        script(missing, h.name),
        [],
        envFor(missing),
        JSON.stringify({ session_id: SID, cwd: missing, ...h.payload })
      );
      const r = await runAsync(script(badRoot, h.name), [], envFor(badRoot), payload);
      expect(r.code).toBe(base.code);
      expect(r.out).not.toMatch(/"decision"\s*:\s*"block"/);
      expect(r.out).not.toMatch(/"continue"\s*:\s*false/);
      expect(fs.readFileSync(stateFile(badRoot), "utf8")).toBe(BAD);
    });
  }

  it("maestro-team-meeting.cjs on an unparseable file: exit as on a missing file, file byte-identical", async () => {
    const missing = await repo("ac6-missing-tm");
    const badRoot = await repo("ac6-bad-tm");
    fs.mkdirSync(sessDir(badRoot), { recursive: true });
    fs.writeFileSync(stateFile(badRoot), BAD);
    const base = runSync(path.join(PLUGIN_ROOT, "scripts", "maestro-team-meeting.cjs"), [], envFor(missing));
    const r = runSync(path.join(PLUGIN_ROOT, "scripts", "maestro-team-meeting.cjs"), [], envFor(badRoot));
    expect(r.code).toBe(base.code);
    expect(r.err + r.out).not.toMatch(FORBIDDEN);
    expect(fs.readFileSync(stateFile(badRoot), "utf8")).toBe(BAD);
  });
});
