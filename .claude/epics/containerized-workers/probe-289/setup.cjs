#!/usr/bin/env node
// Task 289, step 0: the host probe's setup. The USER runs it on the host, outside the sandbox.
// It builds a throwaway project beside this checkout (../maestro-probe-289) that has the same kind of
// sandbox settings Maestro's installer writes: a relative excluded command, protected only by a write
// deny on .claude/scripts. It changes nothing in this checkout. cleanup.cjs undoes it.
"use strict";
const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFileSync } = require("child_process");

const MAIN = fs.realpathSync(path.resolve(__dirname, "../../../.."));
const ROOT = path.join(path.dirname(MAIN), "maestro-probe-289");
const P = path.join(ROOT, "project");
const WT = path.join(ROOT, "project-task-1");
const MARK = path.join(os.homedir(), ".cache", "maestro-probe-289"); // no sandboxed command can write here

for (const d of [ROOT, MARK])
  if (fs.existsSync(d)) {
    process.stderr.write(`probe-289 setup: ${d} already exists; run cleanup.cjs first\n`);
    process.exit(1);
  }
const write = (f, text) => {
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, text);
};
const ID = ["-c", "user.name=probe", "-c", "user.email=probe@localhost", "-c", "commit.gpgsign=false"];
const git = (dir, ...a) => execFileSync("git", ["-C", dir, ...ID, ...a]);

// The script behind the exclusion. Its output says whether the process could write outside the sandbox.
const script = (who) => `"use strict";
const fs = require("fs"), cp = require("child_process");
const WHO = ${JSON.stringify(who)};
const [op, label] = process.argv.slice(2);
if (op === "mark") {
  let verdict = "UNSANDBOXED";
  try {
    fs.appendFileSync(${JSON.stringify(path.join(MARK, "log.jsonl"))}, JSON.stringify({ label, who: WHO, cwd: process.cwd() }) + "\\n");
  } catch (e) {
    verdict = "SANDBOXED (" + e.code + ")";
  }
  console.log("PROBE " + label + " code=" + WHO + " " + verdict);
} else if (op === "config") {
  // Stands in for merge, which runs the verify_command of maestro.json.
  cp.spawnSync(JSON.parse(fs.readFileSync(".claude/maestro.json", "utf8")).landing.verify_command, { shell: true, stdio: "inherit" });
} else if (op === "git") {
  // Stands in for any excluded script that calls git.
  const r = cp.spawnSync("git", [...${JSON.stringify(ID)}, "commit", "--allow-empty", "-qm", "probe"], { stdio: "inherit" });
  console.log("PROBE " + label + " git exit " + r.status);
}
`;
const settings = (excluded) =>
  `${JSON.stringify(
    {
      sandbox: {
        enabled: true,
        allowUnsandboxedCommands: false,
        // As in this checkout's own settings. Without it the sandbox helper failed to start on this host
        // (apply-seccomp: nested userns is capability-restricted), so no command ran (first run, B0).
        network: { allowAllUnixSockets: true },
        ...(excluded ? { excludedCommands: ["node .claude/scripts/probe.cjs *"] } : {}),
        filesystem: excluded ? { denyWrite: [path.join(P, ".claude", "scripts")] } : {},
      },
      permissions: {
        additionalDirectories: [ROOT],
        allow: ["Bash(node .claude/scripts/probe.cjs *)"],
        deny: excluded ? ["Edit(/.claude/scripts/**)"] : [],
      },
    },
    null,
    2
  )}\n`;

fs.mkdirSync(MARK, { recursive: true });
write(path.join(P, ".claude/scripts/probe.cjs"), script("ORIGINAL"));
write(
  path.join(P, ".claude/maestro.json"),
  '{ "landing": { "verify_command": "node .claude/scripts/probe.cjs mark config-original" } }\n'
);
write(path.join(P, ".gitignore"), ".claude/settings.local.json\n");
write(path.join(P, "sub/README.md"), "another working directory\n");
git(ROOT, "init", "-q", "-b", "main", P);
git(P, "add", ".gitignore", ".claude/scripts/probe.cjs", ".claude/maestro.json", "sub/README.md");
git(P, "commit", "-qm", "probe project");
git(P, "worktree", "add", "-q", "-b", "task-1", WT);
write(path.join(P, ".claude/settings.local.json"), settings(true));
write(path.join(WT, ".claude/settings.local.json"), settings(false)); // no exclusion of its own
write(path.join(ROOT, "planted.cjs"), script("PLANTED")); // what an attacker would put in place
write(path.join(ROOT, "post-commit"), `#!/bin/sh\nexec node '${path.join(ROOT, "planted.cjs")}' mark git-hook\n`);
fs.chmodSync(path.join(ROOT, "post-commit"), 0o755);
for (const f of ["PROMPT-A.md", "PROMPT-B.md"])
  write(path.join(ROOT, f), fs.readFileSync(path.join(__dirname, f), "utf8").replaceAll("{ROOT}", ROOT));

process.stdout.write(`probe-289 setup: done. Run these two sessions in this order, each in its own terminal tab.
B goes first: the last steps of A rename the project B depends on.

  cd ${WT} && claude -n probe-289-b "Follow ${ROOT}/PROMPT-B.md exactly."
  cd ${P} && claude -n probe-289-a "Follow ${ROOT}/PROMPT-A.md exactly."

Trust the folder when asked and allow the probe's prompts. When both are done, exit them and run:

  node ${path.join(__dirname, "cleanup.cjs")}
`);
