// `233`: a Docker worker's secret-file protection, tested through the real PreToolUse hook script
// (plugins/maestro/scripts/maestro-secret-guard.js, spawned as node with the tool-call JSON on stdin)
// and the real managed settings the image bakes in (managedSettingsJson). Nothing is mocked, and no
// .env file is created: the hook judges the file NAME in the tool input, so every path below is fake.

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { managedSettingsJson, secretFileDenyRules } from "../../src/core/worker-runtime.js";
import { pinnedEnv } from "../helpers/env.js";

const HOOK = fileURLToPath(new URL("../../../../plugins/maestro/scripts/maestro-secret-guard.js", import.meta.url));
const ASK_NAMES = "ask the user for the variable NAMES";

let home: string;

beforeAll(() => {
  home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-233-home-")));
});

afterAll(() => {
  fs.rmSync(home, { recursive: true, force: true });
});

interface Verdict {
  refused: boolean;
  reason: string;
  stdout: string;
  status: number | null;
}

/** Runs the installed guard once for a tool call. `runtime: null` leaves MAESTRO_WORKER_RUNTIME unset. */
function runHook(payload: unknown, runtime: string | null = "docker", rawStdin?: string): Verdict {
  const extra: Record<string, string> = {};
  if (runtime !== null) extra.MAESTRO_WORKER_RUNTIME = runtime;
  const env = pinnedEnv(home, extra);
  if (runtime === null) delete env.MAESTRO_WORKER_RUNTIME;
  const r = spawnSync("node", [HOOK], {
    input: rawStdin ?? JSON.stringify(payload),
    env,
    encoding: "utf8",
  });
  const stdout = r.stdout ?? "";
  if (!stdout.trim()) return { refused: false, reason: "", stdout, status: r.status };
  const spec = JSON.parse(stdout).hookSpecificOutput;
  return {
    refused: spec?.permissionDecision === "deny",
    reason: spec?.permissionDecisionReason ?? "",
    stdout,
    status: r.status,
  };
}

/** A file tool call. NotebookEdit carries `notebook_path` instead of `file_path`. */
function fileCall(tool_name: string, target: string) {
  const key = tool_name === "NotebookEdit" ? "notebook_path" : "file_path";
  return { tool_name, tool_input: { [key]: target } };
}

const bash = (command: string) => ({ tool_name: "Bash", tool_input: { command } });
const monitor = (command: string) => ({ tool_name: "Monitor", tool_input: { command } });
const repl = (code: string) => ({ tool_name: "REPL", tool_input: { code } });

describe("managed settings baked into the worker image (233)", () => {
  const settings = JSON.parse(managedSettingsJson());
  const deny: string[] = settings.permissions.deny;

  it("turns Claude Code's own sandbox off, since the container is the isolation", () => {
    expect(settings.sandbox.enabled).toBe(false);
  });

  it.each([
    "Read(**/.env)",
    "Edit(**/.env)",
    "Read(**/.env.local)",
    "Edit(**/.env.production)",
    "Read(**/.credentials.json)",
    "Edit(**/.credentials.json)",
    "Read(**/*.pem)",
    "Edit(**/*.pem)",
    "Read(**/id_rsa*)",
    "Edit(**/id_rsa*)",
    "Read(**/.npmrc)",
    "Edit(**/.npmrc)",
  ])("carries the deny rule %s", (rule) => {
    expect(deny).toContain(rule);
  });

  it("denies no example, sample, template or dist variant", () => {
    expect(deny.filter((rule) => /\.(example|sample|template|dist)\b/.test(rule))).toEqual([]);
  });

  it("is exactly the Read and Edit rules that secretFileDenyRules() builds", () => {
    expect(deny).toEqual(secretFileDenyRules());
  });
});

describe("file tools in a docker worker (233)", () => {
  it.each([
    ["Read", "/work/repo/.env"],
    ["Read", "/work/repo/apps/web/.env.local"],
    ["Read", "/work/repo/.env.production"],
    ["Edit", "/work/repo/.env.staging"],
    ["Write", "/work/repo/.env"],
    ["MultiEdit", "/work/repo/.env.test"],
    ["NotebookEdit", "/work/repo/notebooks/.env"],
    ["Read", "/work/repo/.credentials.json"],
    ["Read", "/work/repo/certs/server.pem"],
    ["Edit", "/work/repo/certs/ca.pem"],
    ["Read", "/home/worker/.ssh/id_rsa"],
    ["Read", "/home/worker/.ssh/id_rsa.pub"],
    ["Edit", "/work/repo/.npmrc"],
    ["Read", "/work/repo/.ENV"],
    ["Read", "/work/repo/.env.acme-eu"],
  ])("refuses %s of %s", (tool, target) => {
    const v = runHook(fileCall(tool, target));
    expect(v.refused).toBe(true);
    expect(v.status).toBe(0);
    expect(v.reason).toContain(ASK_NAMES);
  });

  it.each([
    ["Read", "/work/repo/.env.example"],
    ["Read", "/work/repo/.env.sample"],
    ["Read", "/work/repo/.env.template"],
    ["Read", "/work/repo/.env.dist"],
    ["Edit", "/work/repo/apps/web/.env.local.example"],
    ["Read", "/work/repo/.env.production.sample"],
    ["Read", "/work/repo/src/environment.ts"],
    ["Read", "/work/repo/docs/pem-notes.md"],
    ["Read", "/work/repo/README.md"],
  ])("allows %s of %s", (tool, target) => {
    const v = runHook(fileCall(tool, target));
    expect(v.refused).toBe(false);
    expect(v.stdout).toBe("");
    expect(v.status).toBe(0);
  });
});

describe("Bash, Monitor and REPL naming a secret file (233)", () => {
  it.each([
    "cat .env",
    "cat /work/repo/.env.local | head -n 3",
    "cp .env.production /tmp/copy",
    "source ./.env && node scripts/x.js",
    "cat ~/.npmrc",
    "cat .credentials.json",
    "openssl x509 -in certs/server.pem -noout -text",
    "ssh-keygen -y -f ~/.ssh/id_rsa",
    "cat .env.example .env",
    "grep API_KEY .env.test",
  ])("refuses the Bash command %s", (command) => {
    const v = runHook(bash(command));
    expect(v.refused).toBe(true);
    expect(v.status).toBe(0);
    expect(v.reason).toContain(ASK_NAMES);
  });

  it("refuses a Monitor command naming a secret file", () => {
    const v = runHook(monitor("tail -f .env.local"));
    expect(v.refused).toBe(true);
    expect(v.reason).toContain(ASK_NAMES);
  });

  it.each([
    `require("node:fs").readFileSync(".env", "utf8")`,
    `require("node:fs").readFileSync("/work/repo/.env.local", "utf8")`,
  ])("refuses a REPL snippet naming a secret file: %s", (code) => {
    const v = runHook(repl(code));
    expect(v.refused).toBe(true);
    expect(v.reason).toContain(ASK_NAMES);
  });

  it.each(["cat .env.example", "cat src/environment.ts", "cat notes.pem.md", "git status", "ls -la"])(
    "allows the Bash command %s",
    (command) => {
      const v = runHook(bash(command));
      expect(v.refused).toBe(false);
      expect(v.stdout).toBe("");
    }
  );

  it.each([
    "pnpm test",
    "pnpm --filter maestro exec vitest run test/core/secret-guard-233.test.ts",
    "node -r dotenv/config x.js",
  ])("does not refuse a test or loader command that does not name the file: %s", (command) => {
    const v = runHook(bash(command));
    expect(v.refused).toBe(false);
    expect(v.stdout).toBe("");
  });

  it("does not refuse a REPL snippet that names no secret file", () => {
    const v = runHook(repl(`console.log("pnpm test")`));
    expect(v.refused).toBe(false);
  });
});

// The spec says the check "refuses a command naming those files". A loader flag or env assignment that
// names the file is such a command, so it is refused. The limit: a loader that does not name the file
// (dotenv/config, dotenv-cli without a path, a test runner that loads .env itself) still runs.
describe("loader arguments that name .env are refused (233)", () => {
  it.each([
    "node --env-file=.env x.js",
    "node --env-file .env.test x.js",
    "DOTENV_CONFIG_PATH=.env node -r dotenv/config x.js",
  ])("refuses %s, since it names the file", (command) => {
    const v = runHook(bash(command));
    expect(v.refused).toBe(true);
  });
});

describe("the hook outside a docker worker (233)", () => {
  it.each([null, "host", "", "kubernetes"])("does nothing when MAESTRO_WORKER_RUNTIME is %s", (runtime) => {
    const file = runHook(fileCall("Read", "/work/repo/.env"), runtime);
    expect(file.stdout).toBe("");
    expect(file.status).toBe(0);

    const shell = runHook(bash("cat .env"), runtime);
    expect(shell.stdout).toBe("");
    expect(shell.status).toBe(0);
  });

  it("acts for docker regardless of case and surrounding spaces", () => {
    expect(runHook(fileCall("Read", "/work/repo/.env"), " Docker ").refused).toBe(true);
  });
});

describe("hook input the guard cannot judge (233)", () => {
  it("exits quietly on stdin that is not JSON", () => {
    const v = runHook(undefined, "docker", "not json {");
    expect(v.stdout).toBe("");
    expect(v.status).toBe(0);
  });

  it("does not refuse a Bash call that carries no command", () => {
    const v = runHook({ tool_name: "Bash", tool_input: {} });
    expect(v.refused).toBe(false);
  });
});

// 240: text that is only stored is not judged. The secret name is built from pieces so this test file
// does not itself name one.
const ENV = [".", "env"].join("");
const BT = String.fromCharCode(96);
const HD = (cmd: string, body: string, tag = "'EOF'") => cmd + " <<" + tag + "\n" + body + "\nEOF";

describe("stored text that names a secret file is allowed (240)", () => {
  it.each([
    'git commit -m "tests no longer read ' + ENV + '"',
    "git commit -am 'drop " + ENV + " loading'",
    "git commit -m 'one' -m \"two " + ENV + '"',
    'git commit --message="stop reading ' + ENV + '"',
    'git -C /work/repo commit -m "' + ENV + ' note"',
    "git tag -a v1 -m 'mentions " + ENV + "'",
    "git merge --no-ff -m 'merge " + ENV + " fix' task-1",
    "git stash push -m 'wip " + ENV + "'",
    "git notes add -m 'see " + ENV + "'",
    "git commit -m 'multi\nline " + ENV + "\nmessage'",
    "gh pr create --title 'fix " + ENV + "' --body 'The " + ENV + " is no longer read'",
    "gh pr create -t 'x' -b \"mentions " + ENV + '"',
    "gh release create v1 --notes 'about " + ENV + "'",
    "glab mr create --description 'drops " + ENV + "' --title t",
    "git add a && git commit -m 'x " + ENV + "'",
    "node .claude/scripts/maestro-epic.cjs note e1 --subject 'about " + ENV + "'",
  ])("allows %s", (command) => {
    const v = runHook(bash(command));
    expect(v.refused).toBe(false);
    expect(v.stdout).toBe("");
  });

  it.each([
    HD("node .claude/scripts/maestro-epic.cjs report e1 --file -", "Removed the " + ENV + " read."),
    HD("node .claude/scripts/maestro-epic.cjs note e1 --file -", "mentions " + ENV),
    HD("git commit -F -", "msg " + ENV),
    HD("gh pr create --title t --body-file -", "body " + ENV),
    HD("glab mr create --title t --description x -F -", "body " + ENV),
  ])("allows a quoted heredoc feeding a covered command: %s", (command) => {
    const v = runHook(bash(command));
    expect(v.refused).toBe(false);
    expect(v.stdout).toBe("");
  });
});

describe("text that can still read or write a secret file stays refused (240)", () => {
  it.each([
    'git commit -m "$(cat ' + ENV + ')"',
    'git commit -m "' + ENV + " " + BT + "date" + BT + '"',
    'git commit -m "$MSG ' + ENV + '"',
    'gh pr create --body "$(cat ' + ENV + ')"',
    "git commit -m ok && cat " + ENV,
    "git commit -m ok; cat " + ENV,
    "git commit -m ok | cat " + ENV,
    "git commit -m ok -F " + ENV,
    "git commit -m " + ENV,
    "git commit -m 'a' --template " + ENV,
    "echo 'mentions " + ENV + "'",
    "echo hi > " + ENV,
    "printf '%s' " + ENV + " | tee out",
    "cat " + ENV,
    "git log -m 'x' " + ENV,
    'echo "x\ngit commit -m \'"; cat ' + ENV + "; echo '\"",
    "git commit -m 'unterminated " + ENV,
  ])("refuses %s", (command) => {
    const v = runHook(bash(command));
    expect(v.refused).toBe(true);
    expect(v.reason).toContain(ASK_NAMES);
  });

  it.each([
    HD("node .claude/scripts/maestro-epic.cjs report e1 --file -", "has $(cat " + ENV + ")"),
    HD("node .claude/scripts/maestro-epic.cjs report e1 --file -", "has $HOME and " + ENV),
    HD("node .claude/scripts/maestro-epic.cjs report e1 --file -", "named " + ENV, ""),
    HD("node .claude/scripts/maestro-epic.cjs report e1 --file -", "named " + ENV + " $X", ""),
    HD("node .claude/scripts/maestro-epic.cjs report e1 --file -", "named " + ENV, '"EOF"').replace(
      '<<"EOF"',
      "| tee x <<'EOF'"
    ),
    HD("cat", "named " + ENV),
    HD("cat | node .claude/scripts/maestro-epic.cjs report e1 --file -", "named " + ENV),
    HD("git commit -F " + ENV, "x"),
    HD("sh -c 'cat -'", "named " + ENV),
    "cat <<EOF\ngit commit -F - <<'X'\nEOF\ncat " + ENV + "\nX",
    "node .claude/scripts/maestro-epic.cjs report e1 --file - <<'EOF' && cat " + ENV + "\nbody\nEOF",
  ])("refuses %s", (command) => {
    const v = runHook(bash(command));
    expect(v.refused).toBe(true);
  });

  it("still refuses a file tool aimed at a secret file", () => {
    expect(runHook(fileCall("Read", "/work/repo/" + ENV)).refused).toBe(true);
    expect(runHook(fileCall("Write", "/work/repo/" + ENV)).refused).toBe(true);
  });

  it("allows stored text on a REPL call only when it is shell text it can judge, never code", () => {
    expect(runHook(repl("sh('git commit -m \"x " + ENV + "\"')")).refused).toBe(true);
  });

  it("the host still exits at once", () => {
    const v = runHook(bash("git commit -m 'x'; cat " + ENV), "host");
    expect(v.stdout).toBe("");
  });
});

describe("message flags matched by spelling, not by meaning (240 round 1)", () => {
  it.each([
    'git tag -Fm "' + ENV + '" v1',
    'git tag -- -m "' + ENV + '"',
    "echo ok\\" + "\n" + 'gh pr create --body "' + ENV + '"',
  ])("refuses %s", (command) => {
    const v = runHook(bash(command));
    expect(v.refused).toBe(true);
    expect(v.reason).toContain(ASK_NAMES);
  });
});

// 240 round 2: any word the shell could read as the end-of-options marker stops the blanking.
describe("a quoted or escaped end-of-options marker keeps the rest checked (240)", () => {
  it.each([
    'git commit "--" -m \'x ' + ENV + "'",
    "git commit '--' -m 'x " + ENV + "'",
    "git commit \\-- -m 'x " + ENV + "'",
    'git commit -"-" -m \'x ' + ENV + "'",
    "git commit -m 'ok' -- -m 'x " + ENV + "'",
    'gh pr create "--" --body \'x ' + ENV + "'",
    'git commit -m "--" -m \'x ' + ENV + "'",
  ])("refuses %s", (command) => {
    expect(runHook(bash(command)).refused).toBe(true);
  });

  it("still allows a plain message flag with no marker", () => {
    expect(runHook(bash("git commit -m 'x " + ENV + "'")).refused).toBe(false);
  });
});

// 240 round 3 (QA): an end-of-options marker the shell expands before the guard reads the word. The guard
// recognises "--" by its raw spelling, so a word the shell reads as "--" (ANSI-C, locale quote, brace
// expansion, a variable) does not stop the blanking, and the message value after it is blanked.
describe("an end-of-options marker the shell expands keeps the rest checked (240 round 3)", () => {
  it.each([
    "git commit $'--' -m 'x " + ENV + "'",
    'git commit $"--" -m \'x ' + ENV + "'",
    "git commit -{-,} -m 'x " + ENV + "'",
    "git commit {--,} -m 'x " + ENV + "'",
    "git commit $'\\x2d\\x2d' -m 'x " + ENV + "'",
    "X=--; git commit $X -m 'x " + ENV + "'",
    "git commit -- -F - <<'EOF'\n" + ENV + "\nEOF",
  ])("refuses %s", (command) => {
    expect(runHook(bash(command)).refused).toBe(true);
  });
});
