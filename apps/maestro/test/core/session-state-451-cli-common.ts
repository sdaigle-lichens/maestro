import { beforeAll, afterAll } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { installRuntime, findUpPluginRoot } from "../../src/core/install.js";
import { writeConfig } from "../../src/core/config.js";
import { defaultish } from "./fixtures/configs.js";
import { fromTemplate } from "../helpers/template.js";

export const here = path.dirname(fileURLToPath(import.meta.url));
export const PLUGIN_ROOT = findUpPluginRoot(here)!;
export const SID = "sess-451-cli2";
export const FORBIDDEN = /no active task|not recorded|none recorded/;
export const DEAD_PIDNS = (() => {
  try {
    return fs.readlinkSync("/proc/self/ns/pid");
  } catch {
    return "";
  }
})();

export let tmp = "";
let repoTpl = "";
export let deadPid = 0;

export function setupTmp() {
  beforeAll(async () => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "maestro-451cli2-"));
    const child = spawnSync(process.execPath, ["-e", "0"]);
    deadPid = child.pid ?? 999999;
  });
  afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));
}

export function git(cwd: string, ...args: string[]): string {
  return execFileSync("git", ["-c", "user.email=t@t", "-c", "user.name=t", ...args], { cwd, encoding: "utf8" }).trim();
}

export async function repo(name: string): Promise<string> {
  if (!repoTpl) {
    repoTpl = await fromTemplate("installed-451-cli2", path.join(tmp, "tpl", "repo"), async (root) => {
      git(root, "init", "-q", "-b", "main");
      writeConfig(root, defaultish);
      await installRuntime(
        root,
        PLUGIN_ROOT,
        path.join(tmp, "r.sqlite"),
        path.join(tmp, "p.sqlite"),
        path.join(tmp, "h.sqlite")
      );
      fs.writeFileSync(path.join(root, "app.txt"), "main\n");
      const td = path.join(root, ".claude", "maestro-tasks");
      fs.mkdirSync(td, { recursive: true });
      fs.writeFileSync(path.join(td, "001-a.md"), "# A\n\n## Blocked by\n\nNone\n");
      fs.writeFileSync(path.join(td, "002-b.md"), "# B\n\n## Blocked by\n\nNone\n");
      git(root, "add", "-A");
      git(root, "commit", "-q", "-m", "init");
      git(root, "symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/main");
    });
  }
  const dest = path.join(tmp, name);
  fs.cpSync(repoTpl, dest, { recursive: true });
  return dest;
}

export const sessDir = (root: string) => path.join(root, ".claude", "maestro_sessions", SID);
export const stateFile = (root: string) => path.join(sessDir(root), "session.json");
export const script = (root: string, name: string) => path.join(root, ".claude", "scripts", name);
export const readState = (root: string) => JSON.parse(fs.readFileSync(stateFile(root), "utf8"));

export function envFor(root: string, sid: string | null = SID): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    CLAUDE_PROJECT_DIR: root,
    HOME: tmp,
    GIT_AUTHOR_NAME: "t",
    GIT_AUTHOR_EMAIL: "t@t",
    GIT_COMMITTER_NAME: "t",
    GIT_COMMITTER_EMAIL: "t@t",
  };
  if (sid === null) delete env.CLAUDE_CODE_SESSION_ID;
  else env.CLAUDE_CODE_SESSION_ID = sid;
  return env;
}

export function runAsync(
  file: string,
  args: string[],
  env: NodeJS.ProcessEnv,
  input = ""
): Promise<{ code: number; out: string; err: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [file, ...args], { env });
    let out = "";
    let err = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (err += d));
    child.on("error", reject);
    child.on("close", (code) => resolve({ code: code ?? -1, out, err }));
    child.stdin.end(input);
  });
}

export function runSync(file: string, args: string[], env: NodeJS.ProcessEnv, input = "") {
  const r = spawnSync(process.execPath, [file, ...args], { env, input, encoding: "utf8" });
  return { code: r.status ?? -1, out: r.stdout ?? "", err: r.stderr ?? "" };
}

export const stopPayload = (agentId: string, transcript: string) =>
  JSON.stringify({
    session_id: SID,
    hook_event_name: "SubagentStop",
    agent_type: "maestro:backend",
    agent_id: agentId,
    agent_transcript_path: transcript,
  });

/** A transcript whose last reply has no HANDOFF line. */
export function transcriptNoHandoff(file: string) {
  const ts = "2099-12-01T10:00:00.000Z";
  const lines = [
    { type: "user", promptId: "P1", timestamp: ts, message: { role: "user", content: "do the work" } },
    {
      type: "assistant",
      timestamp: ts,
      message: { content: [{ type: "tool_use", id: "h", name: "SubagentHandback", input: { message: "Finished." } }] },
    },
    {
      type: "user",
      promptId: "P1",
      timestamp: ts,
      message: { role: "user", content: [{ type: "tool_result", tool_use_id: "h", content: "Delivered." }] },
    },
  ];
  fs.writeFileSync(file, lines.map((x) => JSON.stringify(x)).join("\n") + "\n");
  return file;
}
