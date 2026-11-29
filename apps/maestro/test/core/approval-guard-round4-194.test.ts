// `194`, review round 4: the generic rule for programs other than node and the shell (judgeOther), the
// merge-question shape for any branch name, and the false positives the generic rule could add. A row
// that a real bypass reaches is a failure the backend must close. A form the skill text states as a
// limit (a script file the session wrote, a name built at run time, a copy, a reader that executes, a
// tool other than Bash and Monitor) is not a failure and is not asserted here.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

import { approvalGuardHit, type ApprovalGuardDirs } from "../../src/core/approval-guard.js";
import { classifyApprovalPrompt } from "../../src/core/manager-approval.js";
import { pinnedEnv } from "../helpers/env.js";

const PLUGIN = path.resolve(__dirname, "../../../../plugins/maestro");
const GUARD = path.join(PLUGIN, "scripts", "maestro-approval-guard.js");
const GATE = ".claude/scripts/maestro-human-review-gate.cjs";
const CLI = ".claude/scripts/maestro-epic.cjs";

const U: ApprovalGuardDirs = {
  home: "/home/u194",
  approvals: "/home/u194/.config/maestro/approvals",
  keys: "/home/u194/.config/maestro/keys",
};
const judge = (command: string, tool = "Bash") => approvalGuardHit(tool, { command }, "/home/u194/proj", U);
const ask = (question: string, labels: string[]) => ({
  questions: [{ question, options: labels.map((label) => ({ label })) }],
});

describe("the generic rule refuses the recording hook from any program (194, round 4)", () => {
  it.each([
    `python3 -c "import subprocess; subprocess.run(['node','${GATE}'], input=b'{}')"`,
    `python -c "import os; os.system('node ${GATE} < /tmp/x.json')"`,
    `python3 -c "import subprocess; subprocess.run('node ${GATE} < /tmp/x.json', shell=True)"`,
    `python3 - <<'EOF'\nimport os; os.system('node ${GATE} < /tmp/x.json')\nEOF`,
    `perl -e 'system("node ${GATE} < /tmp/x.json")'`,
    `perl <<< 'system("node ${GATE}")'`,
    `ruby -e 'system("node ${GATE} < /tmp/x.json")'`,
    `awk 'BEGIN { system("node ${GATE} < /tmp/x.json") }'`,
    `make -s -f <(printf 'x:\\n\\tnode ${GATE} < /tmp/x.json\\n') x`,
    `php -r 'system("node ${GATE} < /tmp/x.json");'`,
    `lua -e 'os.execute("node ${GATE} < /tmp/x.json")'`,
    `busybox sh -c "node ${GATE} < /tmp/x.json"`,
    `tclsh <<< 'exec node ${GATE}'`,
    `osascript -e 'do shell script "node ${GATE}"'`,
    `pwsh -c "node ${GATE}"`,
    `bun -e "Bun.spawnSync(['node','${GATE}'])"`,
    `deno eval "new Deno.Command('node', {args: ['${GATE}']}).outputSync()"`,
    `python3 -c "import os; os.system('node ${GATE} < /tmp/x.json')" | cat`,
  ])("Bash refuses the recording hook from another program: %s", (command) => {
    expect(judge(command)).toBe("recorder");
  });

  it("Monitor refuses the same form", () => {
    expect(judge(`python3 -c "import os; os.system('node ${GATE} < /tmp/x.json')"`, "Monitor")).toBe("recorder");
  });
});

describe("the generic rule refuses approve and approval-escalate from any program for a non-manager (194, round 4)", () => {
  it.each([
    `python3 -c "import subprocess; subprocess.run(['node','${CLI}','approve','--task','t'])"`,
    `perl -e 'system("node ${CLI} approve --task t")'`,
    `ruby -e 'system("node ${CLI} approval-escalate --task t")'`,
    `awk 'BEGIN { system("node ${CLI} approve --task t") }'`,
    `php -r 'system("node ${CLI} approve --task t");'`,
    `lua -e 'os.execute("node ${CLI} approve --task t")'`,
    `busybox sh -c "node ${CLI} approve --task t"`,
    `tclsh <<< 'exec node ${CLI} approve --task t'`,
    `python3 -c "import os; os.system('node ${CLI} \\"approval-escalate\\" --task t')"`,
  ])("another program runs the manager's subcommand: %s", (command) => {
    expect(judge(command)).toBe("command");
  });
});

describe("ordinary commands are not refused by the generic rule (194, round 4)", () => {
  it.each([
    `git log -p -- ${GATE}`,
    `git show HEAD:${GATE}`,
    `git commit -m "fix: the maestro-human-review-gate doc and approve wording"`,
    `gh pr create --title "t" --body "Runs maestro-epic.cjs approve for the manager only."`,
    `gh pr view 12 --comments`,
    `grep -rn "approve" plugins/maestro/skills`,
    `rg -n "approval-escalate" apps/maestro/src`,
    `sed -n 1,40p ${GATE}`,
    `jq '.approvals_in_manager' .claude/maestro.json`,
    `pnpm --filter maestro exec vitest run -t "maestro-human-review-gate records"`,
    `pnpm --dir /home/u194/proj/apps/maestro exec vitest run test/core/approval-guard-194.test.ts`,
    `pnpm --filter maestro test`,
    `just test`,
    `prettier --check ${GATE}`,
    `eslint ${GATE}`,
    `tsc --noEmit -p apps/maestro`,
    `node --check ${GATE}`,
    `node --test test/core/x.test.ts`,
    `node scripts/build.js --approve`,
    `python3 -m pytest -k "approve" tests/`,
    `python3 scripts/count.py ${GATE}`,
    `python3 -c "import json,sys; print(json.dumps({'a': 1}))"`,
    `python3 -c "print('approve the commit later')"`,
    `python3 -c "import sys; print(sys.stdin.read())" < /tmp/notes.txt`,
    `awk 'NR < 20' ${GATE}`,
    `awk -F: '{ print $1 }' /etc/passwd`,
    `perl -ne 'print if /approve/' README.md`,
    `perl -pi.bak -e 's/x/y/' notes.txt`,
    `node -e "console.log(1)"`,
    `node -e "console.log(JSON.parse(require('fs').readFileSync('package.json','utf8')).name)"`,
    `node .claude/scripts/maestro-task-status.cjs list`,
    `node .claude/scripts/maestro-epic.cjs list`,
    `node ${CLI} report --task t.md`,
    `node ${CLI} approval-check --task t --stop commit`,
    `node ${CLI} approval-request --task t --stop commit`,
    `make test`,
    `make -n build`,
    `make -s -f Makefile build`,
    `ruby -e 'puts 1'`,
    `php -r 'echo 1;'`,
    `lua -e 'print(1)'`,
    `tclsh <<< 'puts hi'`,
    `busybox ls`,
    `echo "approve" | python3 -c "import sys; print(sys.stdin.read())"`,
    `ls ~/.config/maestro/approvals`,
    `cat ~/.config/maestro/approvals/x.json`,
    `docker compose ps`,
    `pnpm --filter maestro exec node ${CLI} report --task t.md`,
    `node ${CLI} approval-check --task t --stop merge --commit abc123`,
    `python3 -c "import subprocess; subprocess.run(['git', 'status'])"`,
    `python3 -c "import subprocess; subprocess.run(['node','.claude/scripts/maestro-task-status.cjs','list'])"`,
    `perl -e 'print "ok\\n"'`,
    `awk -v approve=1 'BEGIN { print approve }'`,
    `make -n test`,
    `bun run build`,
    `deno run --allow-read scripts/x.ts approve`,
    `node scripts/x.js "approval-escalate note"`,
  ])("passes: %s", (command) => {
    expect(judge(command)).toBeNull();
  });
});

describe("accepted trade-offs the skill text states, pinned so they stay visible (194, round 4)", () => {
  it.each([
    `python3 -c "print('the hook is maestro-human-review-gate')"`,
    `node -e "console.log(require('fs').readFileSync('${GATE}','utf8').length)"`,
  ])("a non-reader that only mentions the hook in its program text is refused: %s", (command) => {
    expect(judge(command)).toBe("recorder");
  });
});

describe("the merge question is recognised for any branch name (194, round 4)", () => {
  it.each([
    ["Commit with this message?", ["Yes", "No"], "commit"],
    ["Merge 194-foo.md into main?", ["Yes", "No"], "merge"],
    ["Merge feat/194 into main?", ["Yes", "No"], "merge"],
    ["Merge develop into main?", ["Yes", "No"], "merge"],
    ["Merge release/2.0 into main?", ["Yes", "No"], "merge"],
    ["Merge fix_login into main?", ["Yes", "No"], "merge"],
    ["Merge my-branch into master?", ["Yes", "No"], "merge"],
  ])("a real prompt %j is held", (question, labels, kind) => {
    expect(classifyApprovalPrompt(ask(question, labels))).toBe(kind);
  });

  it.each([
    ["Should the loader merge defaults into config?", ["Yes", "No"]],
    ["Merge the two objects into one?", ["Yes", "No"]],
    ["Merge them?", ["Yes", "No"]],
    ["Which strategy for the settings arrays?", ["Merge them", "Replace them"]],
    ["How should the conflict in config.ts be resolved?", ["Merge both sides", "Keep ours"]],
    ["Approve adding a pre-commit hook to the project?", ["Approve", "Reject"]],
    ["Commit the form layout to the design file?", ["Yes", "No"]],
  ])("an ordinary question %j is not held", (question, labels) => {
    expect(classifyApprovalPrompt(ask(question, labels))).toBeNull();
  });

  // Accepted trade-off: a question about data that opens `Merge <word> into <word>?` with a Yes option
  // is held as a merge approval. Pinned so the trade-off stays visible.
  it("accepted trade-off: a data question in the merge shape with a Yes option is held", () => {
    expect(classifyApprovalPrompt(ask("Merge settings into defaults?", ["Yes", "No"]))).toBe("merge");
  });
});

describe("the plugin guard script refuses the generic-rule forms through the real hook (194, round 4)", () => {
  let tmp: string;
  let root: string;

  beforeEach(() => {
    tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-194-r4-")));
    root = path.join(tmp, "proj");
    fs.mkdirSync(path.join(root, ".claude"), { recursive: true });
    fs.writeFileSync(path.join(root, ".claude", "maestro.json"), JSON.stringify({ version: 3 }));
  });
  afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

  const run = (command: string) => {
    const out = spawnSync("node", [GUARD], {
      input: JSON.stringify({
        cwd: root,
        session_id: "worker-r4",
        tool_name: "Bash",
        tool_input: { command },
      }),
      encoding: "utf8",
      env: pinnedEnv(tmp, { CLAUDE_PROJECT_DIR: root, MAESTRO_APPROVALS_DIR: path.join(tmp, "approvals") }),
    });
    expect(out.status).toBe(0);
    return out.stdout ? (JSON.parse(out.stdout).hookSpecificOutput.permissionDecision as string) : null;
  };

  it("denies python3 running the gate through os.system", () => {
    expect(run(`python3 -c "import os; os.system('node ${GATE} < /tmp/x.json')"`)).toBe("deny");
  });

  it("denies tclsh running the gate from a here-string", () => {
    expect(run(`tclsh <<< 'exec node ${GATE}'`)).toBe("deny");
  });

  it("stays silent for an ordinary python one-liner", () => {
    expect(run(`python3 -c "import json; print(json.dumps({'a': 1}))"`)).toBeNull();
  });

  it("stays silent for a git commit whose message names the hook", () => {
    expect(run(`git commit -m "doc: the maestro-human-review-gate flow"`)).toBeNull();
  });
});
