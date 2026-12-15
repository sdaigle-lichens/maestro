// 257: maestro-update's own two commands pass the approval guard from an ordinary session. The skill
// runs `node <plugin scripts>/maestro-sandbox-allow.cjs .` (a dry run) and `node <plugin scripts>/maestro-install.js .`.
// Since 228 the guard reads a file run through an interpreter and judges its text: the sandbox script holds the
// `approve` / `approval-escalate` command strings as sandbox entry values, and the installer names the recording
// hook it registers and copies. A script is the plugin's own only when it is byte-identical to the copy that
// ships beside the guard (or in the installed plugin's folder); a copy or an edited file is still judged by its text.
// Nothing here runs the scripts.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { approvalGuardHit, type ApprovalGuardDirs } from "../../src/core/approval-guard.js";
import { pinnedEnv } from "../helpers/env.js";
import { runScript } from "../helpers/run-script.js";

const PLUGIN_SCRIPTS = path.resolve(__dirname, "../../../../plugins/maestro/scripts");
const SANDBOX = path.join(PLUGIN_SCRIPTS, "maestro-sandbox-allow.cjs");
const INSTALLER = path.join(PLUGIN_SCRIPTS, "maestro-install.js");
const GUARD = path.join(PLUGIN_SCRIPTS, "maestro-approval-guard.js");

let tmp: string;
let dirs: ApprovalGuardDirs;

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "g257-")));
  dirs = {
    home: tmp,
    approvals: path.join(tmp, ".config", "maestro", "approvals"),
    keys: path.join(tmp, ".config", "maestro", "keys"),
  };
});
afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

const put = (name: string, text: string) => {
  const file = path.join(tmp, name);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
  return file;
};
const bash = (command: string) => approvalGuardHit("Bash", { command }, tmp, dirs);
const repl = (code: string) => approvalGuardHit("REPL", { code }, tmp, dirs);
const read = (file: string) => fs.readFileSync(file, "utf8");

describe("the two maestro-update commands, run as the skill writes them (257)", () => {
  it("the sandbox script runs no manager command in its code (its entries name the protected path, not the subcommand text), and the installer still names the recording hook", () => {
    const code = read(SANDBOX)
      .split("\n")
      .filter((l) => !/^\s*\/\//.test(l))
      .join("\n");
    expect(code).not.toMatch(/\bapprove\b|\bapproval-escalate\b/);
    expect(read(INSTALLER)).toMatch(/maestro-human-review-gate/);
  });

  it("the sandbox-allow dry run is allowed", () => {
    expect(bash(`node ${SANDBOX} .`)).toBeNull();
    expect(repl(`require("node:child_process").execSync("node ${SANDBOX} .");`)).toBeNull();
  });

  it("the installer is allowed", () => {
    expect(bash(`node ${INSTALLER} .`)).toBeNull();
    expect(repl(`require("node:child_process").execSync("node ${INSTALLER} .");`)).toBeNull();
  });

  it("the sandbox-allow script with --apply passes the guard too (the settings write is the user's by the permission system, not the guard)", () => {
    expect(bash(`node ${SANDBOX} . --apply`)).toBeNull();
  });
});

// The rest of maestro-update's commands, as the skill writes them: none holds a protected string, so an
// ordinary session is not refused by the guard (the project's mirrors and the plugin's own copies alike).
describe("the other maestro-update commands pass the guard (257 walk)", () => {
  const REPO = path.resolve(__dirname, "../../../..");
  const commands = [
    "maestro-render-orchestrator.cjs",
    "maestro-agent-forks.cjs list",
    "maestro-agent-forks.cjs diff test",
    "maestro-agent-forks.cjs update test",
    "maestro-stale-refs.cjs .",
    "maestro-workflow-drift.cjs .",
  ];
  it.each(commands)("%s", (rest) => {
    const [script = "", ...args] = rest.split(" ");
    for (const base of [path.join(REPO, ".claude", "scripts"), PLUGIN_SCRIPTS]) {
      if (!fs.existsSync(path.join(base, script))) continue;
      expect(bash(`node ${path.join(base, script)} ${args.join(" ")}`)).toBeNull();
    }
  });
});

// 257: the guard no longer judges the shipped sandbox script, so what keeps `--apply` the user's is elsewhere:
// (1) it writes .claude/settings.local.json, which Claude Code's Bash sandbox always refuses a sandboxed
// command (the repo's own settings carry no allow rule for it either); (2) the script never lists ITSELF as a
// sandbox entry, so no excludedCommands entry takes `--apply` out of the sandbox; (3) both skills only ever
// hand the printed applyCommand to the user as a `!` command and say never to run it. Honest limits: (1) is
// Claude Code's behaviour, documented in references/sandbox.md, not something this repo can execute here.
describe("--apply stays the user's now that the guard does not judge it (257)", () => {
  const SKILLS = path.resolve(PLUGIN_SCRIPTS, "..", "skills");
  const skill = (rel: string) => fs.readFileSync(path.join(SKILLS, rel), "utf8");

  it("the script's dry run lists no sandbox entry for the script itself", () => {
    const root = path.join(tmp, "p");
    fs.mkdirSync(path.join(root, ".claude"), { recursive: true });
    fs.writeFileSync(path.join(root, ".claude", "settings.local.json"), JSON.stringify({ sandbox: { enabled: true } }));
    const res = runScript([SANDBOX, root], {
      encoding: "utf8",
      env: pinnedEnv(tmp),
    });
    const out = JSON.parse(res.stdout) as { added: { value: string }[]; applyCommand: string };
    expect(out.added.length).toBeGreaterThan(0);
    expect(out.added.some((e) => e.value.includes("maestro-sandbox-allow"))).toBe(false);
    expect(out.applyCommand).toContain("--apply");
  });

  it("the repo's own settings allow no write to a settings file", () => {
    const allow = (
      JSON.parse(read(path.resolve(PLUGIN_SCRIPTS, "../../../.claude/settings.json"))) as {
        permissions?: { allow?: string[] };
      }
    ).permissions?.allow;
    expect((allow ?? []).filter((r) => /settings|sandbox-allow/.test(r))).toEqual([]);
  });

  it.each(["maestro-update/SKILL.md", "maestro-install/SKILL.md"])(
    "%s tells the session never to run --apply and shows it only as the user's ! command",
    (rel) => {
      const text = skill(rel);
      expect(text).toMatch(/\*\*Never run\s+`--apply` yourself\*\*/);
      // No fenced command block runs --apply; every mention is prose naming the user's command.
      const fences = [...text.matchAll(/```[\s\S]*?```/g)].map((m) => m[0]);
      expect(fences.filter((b) => b.includes("--apply"))).toEqual([]);
      expect(text).toMatch(/run\s+`! <applyCommand/);
    }
  );

  it("a copy of the sandbox script run with --apply is not refused by text, since its code runs no manager command", () => {
    expect(bash(`node ${put("c/maestro-sandbox-allow.cjs", read(SANDBOX))} . --apply`)).toBeNull();
    expect(bash(`node ${put("e/maestro-sandbox-allow.cjs", read(SANDBOX) + "\n// x\n")} . --apply`)).toBeNull();
  });
});

// Built from pieces so this file never holds the protected strings literally.
const MANAGER_APPROVE = ["appr", "ove"].join("");
const EPIC_CLI = ["maestro-", "epic.cjs"].join("");
const runsManagerCommand = `require("node:child_process").execSync("node ${EPIC_CLI} --project proj ${MANAGER_APPROVE}");\n`;

describe("a copy or an edited script is still judged by its text (257)", () => {
  it("a byte-identical installer copy outside the shipped places is refused by its recorder text", () => {
    expect(bash(`node ${put("copy/maestro-install.js", read(INSTALLER))} .`)).toBe("recorder");
  });

  it("an installer with the shipped name and different text is refused", () => {
    expect(bash(`node ${put("x/maestro-install.js", read(INSTALLER) + "\n// edited\n")} .`)).toBe("recorder");
  });

  it("a script that runs the manager command is refused, whatever its file name", () => {
    expect(bash(`node ${put("x/other.cjs", runsManagerCommand)} .`)).toBe("command");
    expect(bash(`node ${put("x/maestro-sandbox-allow.cjs", runsManagerCommand)} .`)).toBe("command");
  });
});

// The project's own copy of the guard sits in <project>/.claude/scripts, where neither script is copied. It
// finds the plugin's shipped scripts through the installed plugin record in ~/.claude.
describe("the project-local copy of the guard (257)", () => {
  let proj: string;
  let scripts: string;

  beforeEach(() => {
    proj = path.join(tmp, "proj");
    scripts = path.join(proj, ".claude", "scripts");
    fs.mkdirSync(path.join(scripts, "lib"), { recursive: true });
    fs.copyFileSync(GUARD, path.join(scripts, "maestro-approval-guard.cjs"));
    for (const f of fs.readdirSync(path.join(PLUGIN_SCRIPTS, "lib")))
      fs.copyFileSync(path.join(PLUGIN_SCRIPTS, "lib", f), path.join(scripts, "lib", f));
  });

  const record = (installPath: string) => {
    fs.mkdirSync(path.join(tmp, ".claude", "plugins"), { recursive: true });
    fs.writeFileSync(
      path.join(tmp, ".claude", "plugins", "installed_plugins.json"),
      JSON.stringify({ version: 2, plugins: { "maestro@maestro": [{ scope: "user", installPath }] } })
    );
  };

  function decide(command: string): string | null {
    const res = runScript([path.join(scripts, "maestro-approval-guard.cjs")], {
      input: JSON.stringify({ tool_name: "Bash", tool_input: { command }, cwd: proj }),
      encoding: "utf8",
      env: pinnedEnv(tmp, { MAESTRO_APPROVALS_DIR: dirs.approvals, CLAUDE_PROJECT_DIR: proj }),
    });
    expect(res.status).toBe(0);
    return res.stdout.trim() ? (JSON.parse(res.stdout).hookSpecificOutput.permissionDecision as string) : null;
  }

  it("allows both shipped scripts when the installed plugin record names their folder", () => {
    record(path.resolve(PLUGIN_SCRIPTS, ".."));
    expect(decide(`node ${SANDBOX} .`)).toBeNull();
    expect(decide(`node ${INSTALLER} .`)).toBeNull();
  });

  it("judges the installer by its text when no installed plugin record names its folder; the sandbox script runs no manager command, so it is not refused", () => {
    expect(decide(`node ${INSTALLER} .`)).toBe("deny");
    expect(decide(`node ${SANDBOX} .`)).toBeNull();
  });

  it("still refuses an edited installer, and a copy that runs the manager command, while the record names the real folder", () => {
    record(path.resolve(PLUGIN_SCRIPTS, ".."));
    expect(decide(`node ${put("e/maestro-install.js", read(INSTALLER) + "\n// edited\n")} .`)).toBe("deny");
    expect(decide(`node ${put("r/run.cjs", runsManagerCommand)} .`)).toBe("deny");
  });
});
