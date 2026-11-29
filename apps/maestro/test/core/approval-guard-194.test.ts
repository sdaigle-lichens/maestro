// `194`: a worker session cannot write an approval record, read or write the signing key, or run the
// manager's `approve` / `approval-escalate`. Three layers are checked: the guard's judgement of a
// tool call, the guard hook run as the plugin ships it, and the permission deny rules both installers
// write. It is permission-level protection on the host (the same user runs every session), so these
// tests check what the guard refuses, not that a process is confined.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

import { approvalGuardHit, type ApprovalGuardDirs } from "../../src/core/approval-guard.js";
import { sessionPathsFor } from "../../src/core/session-paths.js";
import {
  APPROVAL_DENY_RULES,
  APPROVAL_GUARD_MATCHER,
  addApprovalDenyRules,
  removeApprovalDenyRules,
} from "../../src/core/install.js";
import { pinnedEnv } from "../helpers/env.js";

const scripts = path.resolve(__dirname, "../../../../plugins/maestro/scripts");
const GUARD = path.join(scripts, "maestro-approval-guard.js");
const PLUGIN_ROOT = path.resolve(__dirname, "../../../../plugins/maestro");

const TASK = "194-foo.md";
const EPIC = "e194";
const MANAGER = "maestro-mgr-guard194";
const MANAGER_SID = "mgr-guard-194";
const WORKER_SID = "worker-guard-194";

let tmp: string;
let root: string;
let dirs: ApprovalGuardDirs;

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-194-guard-")));
  root = path.join(tmp, "proj");
  dirs = {
    home: tmp,
    approvals: path.join(tmp, ".config", "maestro", "approvals"),
    keys: path.join(tmp, ".config", "maestro", "keys"),
  };
  fs.mkdirSync(path.join(root, ".claude", "maestro-tasks"), { recursive: true });
  fs.writeFileSync(
    path.join(root, ".claude", "maestro.json"),
    JSON.stringify({ version: 3, approvals_in_manager: true })
  );
  const epicDir = path.join(root, ".claude", "epics", EPIC);
  fs.mkdirSync(epicDir, { recursive: true });
  fs.writeFileSync(
    path.join(epicDir, "state.json"),
    JSON.stringify({ created_at: "2026-01-01T00:00:00.000Z", manager: { name: MANAGER }, workers: [], log: [] })
  );
});

afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

function session(sid: string, state: object) {
  const p = sessionPathsFor(path.join(root, ".claude"), sid)!;
  fs.mkdirSync(p.dir, { recursive: true });
  fs.writeFileSync(p.state, JSON.stringify(state));
}

/** Run the guard hook as the plugin ships it; returns its deny reason, or null when it stays silent. */
function guard(payload: Record<string, unknown>): string | null {
  const out = spawnSync("node", [GUARD], {
    input: JSON.stringify({ cwd: root, ...payload }),
    encoding: "utf8",
    env: pinnedEnv(tmp, { CLAUDE_PROJECT_DIR: root, MAESTRO_APPROVALS_DIR: dirs.approvals }),
  });
  expect(out.status).toBe(0);
  if (!out.stdout) return null;
  const decision = JSON.parse(out.stdout).hookSpecificOutput;
  expect(decision.permissionDecision).toBe("deny");
  return decision.permissionDecisionReason as string;
}

const bash = (command: string, sid = WORKER_SID) => ({ session_id: sid, tool_name: "Bash", tool_input: { command } });
const write = (file_path: string, sid = WORKER_SID) => ({
  session_id: sid,
  tool_name: "Write",
  tool_input: { file_path, content: "{}" },
});

// Judgement needs no files on disk: fixed paths make the command tables plain strings.
const U: ApprovalGuardDirs = {
  home: "/home/u194",
  approvals: "/home/u194/.config/maestro/approvals",
  keys: "/home/u194/.config/maestro/keys",
};

describe("the guard's judgement of one tool call (194)", () => {
  const judge = (toolName: string, toolInput: unknown) => approvalGuardHit(toolName, toolInput, U.home, U);

  it.each([
    ["Write", { file_path: "approvals/x.json" }, "record"],
    ["Edit", { file_path: "approvals/x.json" }, "record"],
    ["MultiEdit", { file_path: "approvals/x.json" }, "record"],
    ["NotebookEdit", { notebook_path: "approvals/x.ipynb" }, "record"],
    ["Write", { file_path: "~/.config/maestro/approvals/x.json" }, "record"],
    ["Write", { file_path: ".config/maestro/approvals/x.json" }, "record"],
    ["Edit", { file_path: "keys/approval-signing.key" }, "key"],
    ["Write", { file_path: "~/.config/maestro/keys/approval-key.pub" }, "key"],
  ])("%s on a file under the records or the key is judged %s", (tool, input, hit) => {
    const resolved = input as { file_path?: string; notebook_path?: string };
    const rel = resolved.file_path ?? resolved.notebook_path ?? "";
    const target = rel.startsWith("approvals/")
      ? { ...input, file_path: path.join(U.approvals, rel.slice("approvals/".length)) }
      : rel.startsWith("keys/")
        ? { ...input, file_path: path.join(U.keys, rel.slice("keys/".length)) }
        : input;
    expect(judge(tool, target)).toBe(hit === "key" ? "key" : "record");
  });

  it("a file in a sibling folder that only starts with the records' name is not a record", () => {
    expect(judge("Write", { file_path: `${U.approvals}-old/x.json` })).toBeNull();
  });

  it("ordinary file writes and reads pass", () => {
    expect(judge("Write", { file_path: "/home/u194/proj/src/app.ts" })).toBeNull();
    expect(judge("Read", { file_path: path.join(U.approvals, "x.json") })).toBeNull();
  });

  it.each([
    [`echo '{}' > ${U.approvals}/x.json`, "record"],
    [`echo '{}' > ~/.config/maestro/approvals/x.json`, "record"],
    [`rm -f "$HOME"/.config/maestro/approvals/x.json`, "record"],
    [`node -e "require('fs').writeFileSync('${U.approvals}/x.json','{}')"`, "record"],
    [`cat ${U.keys}/approval-signing.key`, "key"],
    [`cat ~/.config/maestro/keys/approval-signing.key`, "key"],
    [`cat ~/.config/maestro/approvals/x.json`, null],
    [`ls ~/.config/maestro/approvals > /dev/null`, null],
    ["git status", null],
    ["echo hi > /tmp/notes.txt", null],
  ])("Bash %s is judged %s", (command, hit) => {
    expect(judge("Bash", { command })).toBe(hit);
  });

  it.each([
    "node .claude/scripts/maestro-epic.cjs approve --task x.md --stop commit --commit abc1234 --decision approved",
    "node .claude/scripts/maestro-epic.cjs approval-escalate --task x.md --stop commit --commit abc1234 --reason user-approval",
    "./maestro-epic.cjs approve --task x.md --stop commit",
  ])("the manager's command %s is judged command", (command) => {
    expect(judge("Bash", { command })).toBe("command");
  });

  it.each([
    "node .claude/scripts/maestro-epic.cjs approval-request --task x.md --stop commit --commit abc1234",
    "node .claude/scripts/maestro-epic.cjs approval-check --task x.md --stop commit --commit abc1234",
  ])("a worker's command %s passes", (command) => {
    expect(judge("Bash", { command })).toBeNull();
  });

  it("a broken payload is never judged a hit", () => {
    expect(judge("Write", null)).toBeNull();
    expect(judge(undefined, { file_path: "x" })).toBeNull();
  });
});

describe("the guard hook, run as the plugin ships it (194)", () => {
  it("refuses a worker's write into the records", () => {
    const reason = guard(write(path.join(dirs.approvals, "commit.json")));
    expect(reason).toContain("only the user's answer, or the epic's manager session, writes an approval record");
  });

  it("refuses a worker's write of the signing key", () => {
    const reason = guard(write(path.join(dirs.keys, "approval-signing.key")));
    expect(reason).toContain("the approval signing key is the recording hook's alone");
  });

  it("refuses the key for the manager session too", () => {
    session(MANAGER_SID, { session_name: MANAGER, session_name_role: "manager" });
    expect(guard(write(path.join(dirs.keys, "approval-signing.key"), MANAGER_SID))).toContain("signing key");
  });

  it("refuses a worker's approve and approval-escalate, and the message says to ask with approval-request", () => {
    const reason = guard(
      bash(`node .claude/scripts/maestro-epic.cjs approve --task ${TASK} --stop commit --commit abc1234`)
    );
    expect(reason).toContain("only the epic's manager session runs `maestro-epic.cjs approve`");
    expect(reason).toContain("`approval-request`");
  });

  it("lets the epic's manager session run approve and approval-escalate", () => {
    session(MANAGER_SID, { session_name: MANAGER, session_name_role: "manager" });
    expect(
      guard(bash(`node .claude/scripts/maestro-epic.cjs approval-escalate --task ${TASK} --stop commit`, MANAGER_SID))
    ).toBeNull();
  });

  it("a session under a name no epic records is not the manager", () => {
    session(MANAGER_SID, { session_name: "someone-else", session_name_role: "manager" });
    expect(guard(bash(`node .claude/scripts/maestro-epic.cjs approve --task ${TASK}`, MANAGER_SID))).not.toBeNull();
  });

  it("a worker's shell write into the records is refused", () => {
    expect(guard(bash(`echo '{}' > ${path.join(dirs.approvals, "commit.json")}`))).not.toBeNull();
  });

  it("stays silent for an unrelated call and for a call that names no record", () => {
    expect(guard(write(path.join(root, "src", "app.ts")))).toBeNull();
    expect(guard(bash("pnpm --filter maestro test"))).toBeNull();
    expect(guard(bash("node .claude/scripts/maestro-epic.cjs approval-request --task x.md --stop commit"))).toBeNull();
  });

  it("does not fail the tool call on a payload that is not JSON", () => {
    const out = spawnSync("node", [GUARD], { input: "not json", encoding: "utf8", env: pinnedEnv(tmp) });
    expect(out.status).toBe(0);
    expect(out.stdout).toBe("");
  });
});

describe("the deny rules and the hook registration both installers ship (194)", () => {
  it("the three rules cover the key's reads and writes and the records' writes", () => {
    expect(APPROVAL_DENY_RULES).toEqual([
      "Read(~/.config/maestro/keys/**)",
      "Edit(~/.config/maestro/keys/**)",
      "Edit(~/.config/maestro/approvals/**)",
    ]);
  });

  it("adding them is idempotent and keeps the user's own deny rules", () => {
    const settings = { permissions: { deny: ["Bash(rm -rf /)"] } } as Parameters<typeof addApprovalDenyRules>[0];
    expect(addApprovalDenyRules(settings)).toEqual(APPROVAL_DENY_RULES);
    expect(addApprovalDenyRules(settings)).toEqual([]);
    expect(settings.permissions?.deny).toEqual(["Bash(rm -rf /)", ...APPROVAL_DENY_RULES]);
  });

  it("removing them removes exactly those and keeps the user's own rules", () => {
    const settings = { permissions: { deny: ["Bash(rm -rf /)"] } } as Parameters<typeof addApprovalDenyRules>[0];
    addApprovalDenyRules(settings);
    expect(removeApprovalDenyRules(settings)).toBe(true);
    expect(settings.permissions?.deny).toEqual(["Bash(rm -rf /)"]);
    expect(removeApprovalDenyRules(settings)).toBe(false);
  });

  it("a settings file with no deny rules gains them and loses the list again when they are removed", () => {
    const settings = {} as Parameters<typeof addApprovalDenyRules>[0];
    expect(addApprovalDenyRules(settings)).toEqual(APPROVAL_DENY_RULES);
    expect(removeApprovalDenyRules(settings)).toBe(true);
    expect(settings.permissions?.deny).toBeUndefined();
  });

  it("the TypeScript and the script installers and uninstallers carry the same three rules", () => {
    for (const file of ["maestro-install.js", "maestro-uninstall.js"]) {
      const text = fs.readFileSync(path.join(scripts, file), "utf8");
      for (const rule of APPROVAL_DENY_RULES) expect(text, `${file} lacks ${rule}`).toContain(`"${rule}"`);
    }
  });

  it("the plugin's PreToolUse guard uses the same matcher the installer registers", () => {
    const hooks = JSON.parse(fs.readFileSync(path.join(PLUGIN_ROOT, "hooks", "hooks.json"), "utf8"));
    const pre = (hooks.hooks?.PreToolUse ?? []) as Array<{ matcher?: string; hooks?: Array<{ args?: string[] }> }>;
    const entry = pre.find((g) => g.hooks?.some((h) => h.args?.some((a) => a.endsWith("maestro-approval-guard.js"))));
    expect(entry?.matcher).toBe(APPROVAL_GUARD_MATCHER);
  });
});
