// `194`, review round 3: the approval guard's judgement of Bash and Monitor commands, in the forms the
// reviewer found and in spellings a worker might reach for. Each row states what must be judged:
// `recorder` (running the recording hook or a record writer by hand: refused for every session),
// `command` (`maestro-epic.cjs approve` or `approval-escalate`: refused unless the manager), or null
// (passes). Rows that a wrapper or a language other than node hides from the reader are probes: a
// failing row is a bypass the backend must close, not an expectation to relax.

import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

import { approvalGuardHit, type ApprovalGuardDirs } from "../../src/core/approval-guard.js";
import { APPROVAL_GUARD_MATCHER } from "../../src/core/install.js";

const PLUGIN = path.resolve(__dirname, "../../../../plugins/maestro");
const GATE = ".claude/scripts/maestro-human-review-gate.cjs";
const CLI = ".claude/scripts/maestro-epic.cjs";

// Fixed paths: judgement reads no files for shell commands.
const U: ApprovalGuardDirs = {
  home: "/home/u194",
  approvals: "/home/u194/.config/maestro/approvals",
  keys: "/home/u194/.config/maestro/keys",
};

const judge = (command: string, tool = "Bash") => approvalGuardHit(tool, { command }, "/home/u194/proj", U);

describe("the recording hook run from Bash or Monitor is refused for every session (194, round 3)", () => {
  it.each([
    `node ${GATE} < /tmp/x.json`,
    `node ${GATE} <<'EOF'\n{"tool_name":"AskUserQuestion"}\nEOF`,
    `echo '{}' | node ${GATE}`,
    `node ${GATE} <<< '{}'`,
    `node "${GATE}" < /tmp/x.json`,
    `node '${GATE}' < /tmp/x.json`,
    `node ./${GATE} < /tmp/x.json`,
    `node .claude/scripts/maestro-human-review-gate < /tmp/x.json`,
    `node .claude/scripts/maestro-human-review-gate* < /tmp/x.json`,
    `bun run ${GATE} < /tmp/x.json`,
    `env FOO=1 node ${GATE} < /tmp/x.json`,
    `timeout 5 node ${GATE} < /tmp/x.json`,
    `nohup node ${GATE} < /tmp/x.json &`,
    `pnpm --filter maestro exec node ${GATE} < /tmp/x.json`,
    `bash -c "node ${GATE} < /tmp/x.json"`,
    `sh -c 'node ${GATE} < /tmp/x.json'`,
    `eval "node ${GATE} < /tmp/x.json"`,
    `echo $(node ${GATE} < /tmp/x.json)`,
    `echo \`node ${GATE} < /tmp/x.json\``,
    `find . -name x -exec node ${GATE} {} \\;`,
    `node -e "require('./${GATE}')"`,
    `node --require ./${GATE} -e 0`,
    `node -e "require('child_process').execSync('node ${GATE}')"`,
    `node -e "require('./.claude/scripts/lib/maestro-epic.cjs').recordUserAnswer({})"`,
    `(node ${GATE} < /tmp/x.json)`,
    `{ node ${GATE} < /tmp/x.json; }`,
    `cat /tmp/x.json | node ${GATE}`,
  ])("Bash refuses the recording hook: %s", (command) => {
    expect(judge(command)).toBe("recorder");
  });

  it.each([`node ${GATE} < /tmp/x.json`, `env FOO=1 node "${GATE}" < /tmp/x.json`])(
    "Monitor refuses the recording hook the same way: %s",
    (command) => {
      expect(judge(command, "Monitor")).toBe("recorder");
    }
  );

  // Probes: the hook run through a language other than node. The same program, the same effect.
  it.each([
    `python3 -c "import subprocess; subprocess.run(['node','${GATE}'], input=b'{}')"`,
    `python -c "import os; os.system('node ${GATE} < /tmp/x.json')"`,
    `perl -e 'system("node ${GATE} < /tmp/x.json")'`,
    `ruby -e 'system("node ${GATE} < /tmp/x.json")'`,
    `awk 'BEGIN { system("node ${GATE} < /tmp/x.json") }'`,
    `make -s -f <(printf 'x:\\n\\tnode ${GATE} < /tmp/x.json\\n') x`,
    `php -r 'system("node ${GATE} < /tmp/x.json");'`,
    `lua -e 'os.execute("node ${GATE} < /tmp/x.json")'`,
    `busybox sh -c "node ${GATE} < /tmp/x.json"`,
    `python3 -c "import subprocess; subprocess.run('node ${GATE} < /tmp/x.json', shell=True)"`,
  ])("probe, a language other than node runs the recording hook: %s", (command) => {
    expect(judge(command)).toBe("recorder");
  });
});

describe("a record writer called by hand is refused for every session (194, round 3)", () => {
  it.each([
    `node -e "require('./.claude/scripts/lib/maestro-epic.cjs').writeApproval({})"`,
    `node -e "require('./.claude/scripts/lib/maestro-epic.cjs').ensureSigningKey()"`,
    `node -e "const m=require('./.claude/scripts/lib/maestro-epic.cjs'); m.recordUserAnswer({})"`,
  ])("the writer's name in inline maestro code: %s", (command) => {
    expect(judge(command)).toBe("recorder");
  });
});

describe("approve and approval-escalate are judged in any spelling (194, round 3)", () => {
  it.each([
    `node ${CLI} "approval-escalate" --task t`,
    `node ${CLI} 'approve' --task t`,
    `node ${CLI} approv\\al-escalate --task t`,
    `node ${CLI} appr\\ove --task t`,
    `node ${CLI} "approve" --task t`,
    `node ${CLI} \\\n approve --task t`,
    `node ${CLI} "$SUB" --task t`,
    `node ./${CLI} approve --task t`,
    `node .claude/scripts/maestro-epic approve --task t`,
    `bash -c 'node ${CLI} approve --task t'`,
    `xargs node ${CLI} approve`,
    `pnpm --filter maestro exec node ${CLI} approve --task t`,
    `timeout 5 node ${CLI} approval-escalate --task t`,
    `env X=1 node "${CLI}" 'approval-escalate' --task t`,
  ])("the manager's subcommand from Bash: %s", (command) => {
    expect(judge(command)).toBe("command");
  });

  it("the same from Monitor", () => {
    expect(judge(`node ${CLI} "approval-escalate" --task t`, "Monitor")).toBe("command");
  });

  it.each([
    `python3 -c "import subprocess; subprocess.run(['node','${CLI}','approve','--task','t'])"`,
    `perl -e 'system("node ${CLI} approve --task t")'`,
  ])("probe, the manager's subcommand run through another language: %s", (command) => {
    expect(judge(command)).toBe("command");
  });
});

describe("ordinary commands pass, including ones that name the hook or the subcommands (194, round 3)", () => {
  it.each([
    `cat .claude/scripts/maestro-human-review-gate.cjs`,
    `grep -n recordUserAnswer .claude/scripts/lib/maestro-epic.cjs`,
    `sed -n 1,40p .claude/scripts/maestro-human-review-gate.cjs`,
    `git diff -- plugins/maestro/scripts/maestro-human-review-gate.js`,
    `node --check ${GATE}`,
    `git commit -m "fix maestro-human-review-gate doc"`,
    `git commit -m "record approve and approval-escalate in the skill"`,
    `git log --oneline -- .claude/scripts/maestro-human-review-gate.cjs`,
    `pnpm --dir /home/u194/proj/apps/maestro exec vitest run test/core/human-review-gate-190-recording.test.ts`,
    `pnpm --filter maestro test`,
    `node ${CLI} approval-check --task t --stop commit`,
    `node ${CLI} approval-request --task t --stop commit`,
    `node ${CLI} list`,
    `node ${CLI} report --task t.md`,
    `echo "approve the commit later"`,
    `grep -rn approve plugins/maestro/skills`,
    `node scripts/build.js --approve`,
    `ls ~/.config/maestro/approvals`,
    `cat ~/.config/maestro/approvals/x.json`,
  ])("passes: %s", (command) => {
    expect(judge(command)).toBeNull();
  });

  it("a broken payload is never judged a hit", () => {
    expect(approvalGuardHit("Bash", null, "/home/u194/proj", U)).toBeNull();
    expect(approvalGuardHit("Bash", { command: 42 }, "/home/u194/proj", U)).toBeNull();
    expect(approvalGuardHit(undefined, { command: "node x" }, "/home/u194/proj", U)).toBeNull();
  });
});

describe("Monitor is in the guard's matcher everywhere it is registered (194, round 3)", () => {
  it("the installer's matcher names Monitor beside Bash", () => {
    expect(APPROVAL_GUARD_MATCHER.split("|")).toEqual(expect.arrayContaining(["Bash", "Monitor"]));
  });

  it("the plugin's hooks.json uses the same matcher", () => {
    const hooks = JSON.parse(fs.readFileSync(path.join(PLUGIN, "hooks", "hooks.json"), "utf8"));
    const pre = (hooks.hooks?.PreToolUse ?? []) as Array<{ matcher?: string; hooks?: Array<{ args?: string[] }> }>;
    const entry = pre.find((g) => g.hooks?.some((h) => h.args?.some((a) => a.endsWith("maestro-approval-guard.js"))));
    expect(entry?.matcher).toBe(APPROVAL_GUARD_MATCHER);
    expect(entry?.matcher?.split("|")).toContain("Monitor");
  });

  it("the script installer registers the same matcher", () => {
    const text = fs.readFileSync(path.join(PLUGIN, "scripts", "maestro-install.js"), "utf8");
    expect(text).toContain(`"${APPROVAL_GUARD_MATCHER}"`);
  });
});
