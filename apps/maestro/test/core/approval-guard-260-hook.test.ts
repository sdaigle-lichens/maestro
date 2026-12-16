// 260: the REAL plugin approval-guard hook (a child process with a scratch HOME) names the refused script and
// the failed check when it judges a shipped script by its text, and keeps the generic line for a non-script
// refusal. The trusted run prints nothing (allowed). Nothing here runs the scripts it names.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { runScript } from "../helpers/run-script.js";

const HOOK = path.resolve(__dirname, "../../../../plugins/maestro/scripts/maestro-approval-guard.js");
const PLUGIN_SCRIPTS = path.resolve(__dirname, "../../../../plugins/maestro/scripts");
const SANDBOX = "maestro-sandbox-allow.cjs";
const INSTALLER = "maestro-install.js";

let tmp: string;
let cache: string;
let source: string;

function copyScripts(to: string) {
  fs.mkdirSync(path.join(to, "lib"), { recursive: true });
  for (const f of [SANDBOX, INSTALLER]) fs.copyFileSync(path.join(PLUGIN_SCRIPTS, f), path.join(to, f));
  for (const f of fs.readdirSync(path.join(PLUGIN_SCRIPTS, "lib")))
    fs.copyFileSync(path.join(PLUGIN_SCRIPTS, "lib", f), path.join(to, "lib", f));
}

function records(marketplaceSource: unknown) {
  const plugins = path.join(tmp, ".claude", "plugins");
  fs.mkdirSync(plugins, { recursive: true });
  fs.writeFileSync(
    path.join(plugins, "installed_plugins.json"),
    JSON.stringify({ version: 2, plugins: { "maestro@local": [{ scope: "user", installPath: path.dirname(cache) }] } })
  );
  fs.writeFileSync(
    path.join(plugins, "known_marketplaces.json"),
    JSON.stringify({ local: { source: marketplaceSource } })
  );
}

const read = (file: string) => fs.readFileSync(file, "utf8");
const put = (file: string, text: string) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
  return file;
};

/** Runs the real hook for a Bash call with a scratch HOME; returns the deny reason, or null when allowed. */
function runHook(command: string) {
  const env: Record<string, string> = { PATH: process.env.PATH ?? "", HOME: tmp };
  const payload = { tool_name: "Bash", tool_input: { command }, cwd: tmp };
  const r = runScript([HOOK], { env, input: JSON.stringify(payload), encoding: "utf8" });
  expect(r.status).toBe(0);
  if (!r.stdout.trim()) return null;
  const out = JSON.parse(r.stdout).hookSpecificOutput;
  expect(out.permissionDecision).toBe("deny");
  return String(out.permissionDecisionReason);
}

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "g260h-")));
  cache = path.join(tmp, ".claude", "plugins", "cache", "local", "maestro", "1.0.0", "scripts");
  source = path.join(tmp, "marketplace", "plugins", "maestro", "scripts");
  copyScripts(cache);
  copyScripts(source);
  records({ source: "directory", path: path.join(tmp, "marketplace") });
});
afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

describe("the plugin approval-guard hook, shipped-script refusals (260)", () => {
  it("a byte-identical source-folder copy is allowed: the hook prints nothing", () => {
    expect(runHook(`node ${path.join(source, SANDBOX)} . --apply`)).toBeNull();
    expect(runHook(`node ${path.join(source, INSTALLER)} .`)).toBeNull();
  });

  it("an edited source-folder copy is denied, naming the file and that it is not byte-identical", () => {
    // The installer, not the sandbox script: its text names the recording hook, so an edited copy is refused by text.
    const file = path.join(source, INSTALLER);
    put(file, read(path.join(cache, INSTALLER)) + "\n// edited\n");
    const reason = runHook(`node ${file} .`);
    expect(reason).not.toBeNull();
    expect(reason).toContain(file);
    expect(reason).toContain("source folder but is not byte-identical to the installed plugin's");
    expect(reason).not.toContain("only the epic's manager session runs");
  });

  it("a same-named byte-identical copy elsewhere is denied, naming the file and the trusted places", () => {
    const file = put(path.join(tmp, "copy", INSTALLER), read(path.join(cache, INSTALLER)));
    const reason = runHook(`node ${file} .`);
    expect(reason).not.toBeNull();
    expect(reason).toContain(file);
    expect(reason).toContain("byte-identical to the shipped");
    expect(reason).toContain("outside the trusted places");
    expect(reason).toContain(cache);
    expect(reason).not.toContain("only the epic's manager session runs");
  });

  it("a refusal that is not a script keeps the generic manager-only line through the hook", () => {
    const reason = runHook(
      "node .claude/scripts/maestro-epic.cjs approve --task 260-x.md --stop commit --commit abc1234"
    );
    expect(reason).not.toBeNull();
    expect(reason).toContain("only the epic's manager session runs");
  });
});
