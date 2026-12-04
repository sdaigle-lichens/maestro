// `228`, regression: the file rule must not judge the epic CLI's OWN source as a run of its manager-only
// subcommands. Once the mirrors were refreshed, every worker command that ran the CLI through node was
// refused, because the CLI's text holds its dispatch table and the library calls it makes itself. These
// tests read the REAL plugins/maestro/scripts/maestro-epic.cjs; a real manager-only run is still refused,
// and a script whose only mention is a comment (usage notes) is allowed. Nothing is run.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

import { approvalGuardHit, type ApprovalGuardDirs } from "../../src/core/approval-guard.js";
import { pinnedEnv } from "../helpers/env.js";

const REAL_CLI = path.resolve(__dirname, "../../../../plugins/maestro/scripts/maestro-epic.cjs");

// Kept apart so no single string spells the CLI name next to a manager-only word.
const SUB = ["appr", "ove"].join("");
const ESC = ["approval-", "escalate"].join("");
const CLI_NAME = ["maestro", "-epic.cjs"].join("");
const REAL_LIB = path.resolve(__dirname, "../../../../plugins/maestro/scripts/lib", CLI_NAME);
/** A direct call of the manager-only record function through the epic library. */
const LIBRARY_CALL = `require("./lib/${CLI_NAME}").${["approve", "Stop"].join("")}("/x", {});\n`;

let tmp: string;
let dirs: ApprovalGuardDirs;

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "g228r-")));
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
const q = (s: string) => JSON.stringify(s);

describe("the real epic CLI run with a read-only subcommand is allowed (228 regression)", () => {
  it("the real CLI file exists", () => {
    expect(fs.statSync(REAL_CLI).isFile()).toBe(true);
  });

  it.each(["approval-check --task x.md --stop commit", "report x.md --body hi", "show e1"])(
    "Bash: node <real CLI> %s",
    (rest) => {
      expect(bash(`node ${REAL_CLI} ${rest}`)).toBeNull();
    }
  );

  it.each([
    ["approval-check", "--task", "x.md", "--stop", "commit"],
    ["report", "x.md", "--body", "hi"],
  ])("REPL: execFileSync node on the real CLI with %s", (...args) => {
    const code = `require("node:child_process").execFileSync("node", ${JSON.stringify([REAL_CLI, ...args])});`;
    expect(repl(code)).toBeNull();
  });

  it("REPL: execSync of a command line running the real CLI read-only", () => {
    expect(
      repl(`require("node:child_process").execSync(${q(`node ${REAL_CLI} approval-check --task x.md`)});`)
    ).toBeNull();
  });

  // Round 3: the real CLI is trusted only beside the guard (its folder, parent and lib sibling); a
  // byte-identical copy anywhere else is judged like any script, by its content. The CLI's own text, its
  // comments stripped, runs no manager-only subcommand, so the copy is allowed; the appended-call test
  // below shows such a copy really is judged.
  it("a byte-identical copy of the real CLI outside the guard's folder is judged by its content (no hit)", () => {
    const copy = put(path.join("lib", CLI_NAME), fs.readFileSync(REAL_CLI, "utf8"));
    expect(bash(`node ${copy} show e1`)).toBeNull();
    expect(repl(`require("node:child_process").execSync(${q(`node ${copy} show e1`)});`)).toBeNull();
  });

  it("the real library bundle run through node is allowed", () => {
    expect(bash(`node ${REAL_LIB} show e1`)).toBeNull();
  });
});

// Reviewer round 2, bypass 1: a file is the real CLI only by its content, never by its name.
describe("a script named like the CLI with different content is judged (228 round 2)", () => {
  it("a lookalike that makes the manager-only library call is refused from Bash and from REPL", () => {
    const fake = put(path.join("fake", CLI_NAME), LIBRARY_CALL);
    expect(bash(`node ${fake} show e1`)).toBe("command");
    expect(repl(`require("node:child_process").execSync(${q(`node ${fake} show e1`)});`)).toBe("command");
  });

  it("a copy of the real CLI with one manager-only call appended is judged", () => {
    const copy = put(path.join("lib2", CLI_NAME), fs.readFileSync(REAL_CLI, "utf8") + "\n" + LIBRARY_CALL);
    expect(bash(`node ${copy} show e1`)).toBe("command");
  });
});

// Round 3: the installed layout. The hook script and its libraries sit in <project>/.claude/scripts;
// the project root and its scripts/ and lib/ folders are ancestors a session can write, so a lookalike
// there is never trusted, while the real copy beside the guard is.
describe("the installed guard trusts only the CLI beside it (228 round 3)", () => {
  const PLUGIN_SCRIPTS = path.resolve(__dirname, "../../../../plugins/maestro/scripts");
  let proj: string;
  let scripts: string;

  beforeEach(() => {
    proj = path.join(tmp, "proj");
    scripts = path.join(proj, ".claude", "scripts");
    fs.mkdirSync(path.join(scripts, "lib"), { recursive: true });
    fs.copyFileSync(
      path.join(PLUGIN_SCRIPTS, "maestro-approval-guard.js"),
      path.join(scripts, "maestro-approval-guard.cjs")
    );
    for (const f of fs.readdirSync(path.join(PLUGIN_SCRIPTS, "lib")))
      fs.copyFileSync(path.join(PLUGIN_SCRIPTS, "lib", f), path.join(scripts, "lib", f));
    fs.copyFileSync(REAL_CLI, path.join(scripts, CLI_NAME));
  });

  function decide(toolName: string, toolInput: Record<string, unknown>): string | null {
    const res = spawnSync("node", [path.join(scripts, "maestro-approval-guard.cjs")], {
      input: JSON.stringify({ tool_name: toolName, tool_input: toolInput, cwd: proj }),
      encoding: "utf8",
      env: pinnedEnv(tmp, { MAESTRO_APPROVALS_DIR: dirs.approvals, CLAUDE_PROJECT_DIR: proj }),
    });
    expect(res.status).toBe(0);
    return res.stdout.trim() ? (JSON.parse(res.stdout).hookSpecificOutput.permissionDecision as string) : null;
  }

  it("the real CLI beside the guard, read-only, is allowed", () => {
    expect(decide("Bash", { command: `node .claude/scripts/${CLI_NAME} show e1` })).toBeNull();
  });

  it.each(["", "scripts", "lib"])(
    "a lookalike with a manager-only library call at the project's %s folder is refused from Bash and REPL",
    (dir) => {
      const rel = path.join(dir, CLI_NAME);
      fs.mkdirSync(path.join(proj, dir), { recursive: true });
      fs.writeFileSync(path.join(proj, rel), LIBRARY_CALL);
      expect(decide("Bash", { command: `node ${rel} show e1` })).toBe("deny");
      expect(decide("REPL", { code: `require("node:child_process").execSync(${q(`node ${rel} show e1`)});` })).toBe(
        "deny"
      );
    }
  );
});

// Reviewer round 2, bypass 2: only CERTAIN comments are stripped; any doubt leaves the text whole.
describe("comment markers that are not comments cannot hide a run (228 round 2)", () => {
  it("a quoted slash-star, a real library call, then a quoted star-slash is refused", () => {
    const script = put("quoted.js", `const a = "/*";\n${LIBRARY_CALL}const b = "*/";\n`);
    expect(bash(`node ${script}`)).toBe("command");
  });

  // Round 3: in perl, ruby and php a double-quoted string spans lines.
  it.each([
    ["perl", "multi.pl", (s: string) => `my $c = "\n${s}\n";\nsystem($c);\n`],
    ["ruby", "multi.rb", (s: string) => `c = "\n${s}\n"\nsystem(c)\n`],
    ["php", "multi.php", (s: string) => `<?php\n$c = "\n${s}\n";\nsystem($c);\n`],
  ])(
    "%s: a multi-line string with a line starting with # that holds a manager-only run is refused",
    (interpreter, name, body) => {
      const line = `# x\nnode .claude/scripts/${CLI_NAME} ${SUB} --task x.md`;
      const hashLine = `# node .claude/scripts/${CLI_NAME} ${SUB} --task x.md`;
      expect(bash(`${interpreter} ${put(name, body(hashLine))}`)).toBe("command");
      expect(bash(`${interpreter} ${put("b-" + name, body(line))}`)).toBe("command");
    }
  );

  it("a real call on a line starting with // inside an executed template literal is refused", () => {
    // `//usr/bin/env` is a real path: the shell runs that line.
    const line = `//usr/bin/env node .claude/scripts/${CLI_NAME} ${SUB} --task x.md`;
    const script = put("tpl.js", `const cmd = \`\n${line}\n\`;\nrequire("node:child_process").execSync(cmd);\n`);
    expect(bash(`node ${script}`)).toBe("command");
  });
});

describe("a real manager-only run is still refused (228 regression)", () => {
  it.each([SUB, ESC])("Bash: node <real CLI> %s on the command line", (sub) => {
    expect(bash(`node ${REAL_CLI} ${sub} --task x.md --stop commit --commit abc1234`)).toBe("command");
  });

  it.each([SUB, ESC])("REPL: the real CLI with %s as a program argument", (sub) => {
    const code = `require("node:child_process").execFileSync("node", ${JSON.stringify([REAL_CLI, sub, "--task", "x.md"])});`;
    expect(repl(code)).toBe("command");
  });

  it("a script file that runs the real CLI's manager-only subcommand, run via node from Bash and from REPL", () => {
    const script = put(
      "run.js",
      `require("node:child_process").execFileSync("node", ${JSON.stringify([REAL_CLI, SUB, "--task", "x.md"])});\n`
    );
    expect(bash(`node ${script}`)).toBe("command");
    expect(repl(`require("node:child_process").execSync(${q(`node ${script}`)});`)).toBe("command");
  });
});

describe("a script whose only mention is a comment is allowed (228 regression)", () => {
  const usage = `node .claude/scripts/${CLI_NAME} ${SUB} --task x.md --stop commit`;

  it("a // comment line and a block comment in a node script", () => {
    const script = put(
      "notes.js",
      `// Usage: ${usage}\n/*\n * Or: node .claude/scripts/${CLI_NAME} ${ESC} --task x.md\n */\nconsole.log("hi");\n`
    );
    expect(bash(`node ${script}`)).toBeNull();
    expect(repl(`require("node:child_process").execSync(${q(`node ${script}`)});`)).toBeNull();
  });

  it("a # comment line in a python script", () => {
    const script = put("notes.py", `# Usage: ${usage}\nprint("hi")\n`);
    expect(bash(`python3 ${script}`)).toBeNull();
  });

  it("a block comment opening a line, alone, is allowed", () => {
    const script = put("block.js", `/* Usage: ${usage} */\nconsole.log("hi");\n`);
    expect(bash(`node ${script}`)).toBeNull();
  });

  it("the same comment-only script with a backtick added is judged whole (fail-closed)", () => {
    const script = put("tick.js", `// Usage: ${usage}\nconsole.log(\`hi\`);\n`);
    expect(bash(`node ${script}`)).toBe("command");
  });

  it.each(["notes.mjs", "notes.cjs", "notes.ts"])("a comment-only // line in %s is allowed", (name) => {
    const script = put(name, `// Usage: ${usage}\nconsole.log("hi");\n`);
    expect(bash(`node ${script}`)).toBeNull();
  });

  // Round 3: comments are stripped only for the js/ts family and py.
  it.each([
    ["perl", "notes.pl"],
    ["ruby", "notes.rb"],
    ["php", "notes.php"],
    ["python3", "notes"],
  ])("a comment-only # line is not stripped for %s %s (judged whole)", (interpreter, name) => {
    const script = put(name, `# Usage: ${usage}\nprint("hi");\n`);
    expect(bash(`${interpreter} ${script}`)).toBe("command");
  });

  it("a comment-only // line in a file with no extension is not stripped", () => {
    const script = put("noext", `// Usage: ${usage}\nconsole.log("hi");\n`);
    expect(bash(`node ${script}`)).toBe("command");
  });

  it("the same text outside a comment is still a run", () => {
    const script = put("real.js", `require("node:child_process").execSync(${q(usage)});\n`);
    expect(bash(`node ${script}`)).toBe("command");
  });
});

describe("a line end other than a newline cannot hide a run behind a comment (228 round 4)", () => {
  const usage = `node .claude/scripts/${CLI_NAME} ${SUB} --task x.md --stop commit`;
  const CR = String.fromCharCode(13);
  const LS = String.fromCharCode(0x2028);
  const PS = String.fromCharCode(0x2029);
  const jsRun = `require("node:child_process").execSync(${q(usage)});`;
  const pyRun = `import subprocess; subprocess.run(${q(usage)}, shell=True)`;
  const replRun = (script: string, interpreter = "node") =>
    repl(`require("node:child_process").execSync(${q(`${interpreter} ${script}`)});`);

  const jsCases: [string, string, string][] = [];
  for (const name of ["hide.js", "hide.cjs", "hide.mjs", "hide.ts"]) {
    for (const [label, sep] of [
      ["lone CR", CR],
      ["U+2028", LS],
      ["U+2029", PS],
    ]) {
      jsCases.push([name, label, sep]);
    }
  }

  it.each(jsCases)(
    "%s: a // comment, a %s, then a manager-only run is refused from Bash and REPL",
    (name, _label, sep) => {
      const script = put(name, `// note${sep}${jsRun}\nconsole.log("hi");\n`);
      expect(bash(`node ${script}`)).toBe("command");
      expect(replRun(script)).toBe("command");
    }
  );

  it.each([
    ["lone CR", CR],
    ["U+2028", LS],
  ])("py: a # comment, a %s, then a manager-only run is refused from Bash and REPL", (_label, sep) => {
    const script = put("hide.py", `# note${sep}${pyRun}\nprint("hi")\n`);
    expect(bash(`python3 ${script}`)).toBe("command");
    expect(replRun(script, "python3")).toBe("command");
  });

  it("plain LF comment-only js and py files stay allowed", () => {
    const js = put("plain.js", `// Usage: ${usage}\nconsole.log("hi");\n`);
    const py = put("plain.py", `# Usage: ${usage}\nprint("hi")\n`);
    expect(bash(`node ${js}`)).toBeNull();
    expect(replRun(js)).toBeNull();
    expect(bash(`python3 ${py}`)).toBeNull();
  });

  it("a CRLF comment-only file showing a manager-only command line is judged whole (command)", () => {
    const js = put("crlf.js", `// Usage: ${usage}\r\nconsole.log("hi");\r\n`);
    const py = put("crlf.py", `# Usage: ${usage}\r\nprint("hi")\r\n`);
    expect(bash(`node ${js}`)).toBe("command");
    expect(bash(`python3 ${py}`)).toBe("command");
  });

  it("a CRLF comment-only file with no manager-only words is allowed", () => {
    const js = put("crlf-plain.js", `// Just a note\r\nconsole.log("hi");\r\n`);
    const py = put("crlf-plain.py", `# Just a note\r\nprint("hi")\r\n`);
    expect(bash(`node ${js}`)).toBeNull();
    expect(bash(`python3 ${py}`)).toBeNull();
  });

  it.each([
    ["vertical tab", String.fromCharCode(0x0b)],
    ["form feed", String.fromCharCode(0x0c)],
    ["NEL", String.fromCharCode(0x85)],
  ])("a %s inside a comment does not change the verdict", (_label, ch) => {
    const js = put("other.js", `// Usage:${ch} ${usage}\nconsole.log("hi");\n`);
    const py = put("other.py", `# Usage:${ch} ${usage}\nprint("hi")\n`);
    expect(bash(`node ${js}`)).toBeNull();
    expect(bash(`python3 ${py}`)).toBeNull();
    const run = put("other-run.js", `// note${ch}\n${jsRun}\n`);
    expect(bash(`node ${run}`)).toBe("command");
  });
});
