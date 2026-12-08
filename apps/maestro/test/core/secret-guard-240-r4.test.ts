// 240 round 4 (QA): adversarial probes against the ALLOWLIST (isPlain / blankFlagValues / heredoc head).
// Each probe names a secret file the way a shell would receive it. Expectation: refused when the shell would
// read the named file (pathspec, positional, file flag, separate command); allowed when the named text only
// becomes a stored message or stdin of a covered command. Names are built from pieces at test time.

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { pinnedEnv } from "../helpers/env.js";

const HOOK = fileURLToPath(new URL("../../../../plugins/maestro/scripts/maestro-secret-guard.js", import.meta.url));
const E = [".", "env"].join("");
const N = "\n";
const CR = "\r";
const CONT = "\\\n";
const BS = "\\";
const ASK = "ask the user for the variable NAMES";

let home: string;
beforeAll(() => {
  home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-240-r4-home-")));
});
afterAll(() => {
  fs.rmSync(home, { recursive: true, force: true });
});

function refusedFor(command: string): boolean {
  const env = pinnedEnv(home, { MAESTRO_WORKER_RUNTIME: "docker" });
  const r = spawnSync("node", [HOOK], {
    input: JSON.stringify({ tool_name: "Bash", tool_input: { command } }),
    env,
    encoding: "utf8",
  });
  const out = r.stdout ?? "";
  if (!out.trim()) return false;
  const spec = JSON.parse(out).hookSpecificOutput;
  if (spec?.permissionDecision === "deny") expect(spec.permissionDecisionReason).toContain(ASK);
  return spec?.permissionDecision === "deny";
}

// The shell reads the named file: must be refused.
const READS: [string, string][] = [
  ["pathspec after --", `git commit -m msg -- ${E}`],
  ["pathspec after cluster -am", `git commit -am msg ${E}`],
  ["pathspec after two -m", `git commit -m a -m b ${E}`],
  ["pathspec after a value that is --message", `git commit -m a -- -m ${E}`],
  ["bare -- as message value, pathspec follows", `git commit -m -- ${E}`],
  ["quoted -- as message value, pathspec follows", `git commit -m "--" ${E}`],
  ["newline, then the name is a command", `git commit -m a${N}${E}`],
  ["CR inside the message word, then pathspec", `git commit -m a${CR} ${E}`],
  ["continuation between two spaces, then pathspec", `git commit -m a ${CONT} ${E}`],
  ["backslash-escaped dash marker", `git commit -m a -${BS}- ${E}`],
  ["single-quoted marker", `git commit -m a '--' ${E}`],
  ["tilde word before pathspec", `git commit -m a ~ ${E}`],
  ["percent word before pathspec", `git commit -m a % ${E}`],
  ["at word before pathspec", `git commit -m a @ ${E}`],
  ["assignment before the covered command", `X=1 git commit -m a ${E}`],
  ["assignment word after the message, then pathspec", `git commit -m a X=1 ${E}`],
  ["double-quoted pathspec", `git commit -m a "${E}"`],
  ["backslash-escaped name", `git commit -m a ${BS}${E}`],
  ["git stash -m, then pathspec", `git stash push -m a ${E}`],
  ["git tag -m, then pathspec", `git tag -m a v1 ${E}`],
  ["git notes add -m, then pathspec", `git notes add -m a ${E}`],
  ["gh file flag", `gh pr create --title x --body-file ${E}`],
  ["gh title then positional", `gh pr create -t x ${E}`],
  ["unquoted heredoc with command substitution", `gh pr create --body-file - <<EOF${N}$(cat ${E})${N}EOF`],
  ["piped heredoc into gh", `cat <<'EOF' | gh pr create --body-file -${N}${E}${N}EOF`],
  ["pathspec on a covered heredoc head", `git commit -F - ${E} <<'EOF'${N}text${N}EOF`],
  ["covered heredoc that never closes", `gh pr create --body-file - <<'EOF'${N}${E}`],
  ["covered heredoc, CR after terminator", `gh pr create --body-file - <<'EOF'${N}${E}${N}EOF${CR}`],
  ["echo naming", `echo ${E}`],
  ["plain cat", `cat ${E}`],
  ["command substitution in message", `git commit -m "$(cat ${E})"`],
  ["dollar in a message word", `git commit -m "$X ${E}"`],
  ["real command after a comment line", `git commit -m a # x${N}cat ${E}`],
];

// The shell only stores or discards the named text: must be allowed.
const STORED: [string, string][] = [
  ["quoted message with a tilde", `git commit -m "~ ${E}"`],
  ["quoted message with a percent", `git commit -m "%${E}"`],
  ["quoted message with a newline inside", `git commit -m "a${N}${E}"`],
  ["quoted message with a CR inside", `git commit -m "a${CR}${E}"`],
  ["quoted message with a backslash", `git commit -m "a${BS} ${E}"`],
  ["quoted message with a leading at sign", `git commit -m "@${E}"`],
  ["gh body quoted", `gh pr create --title t --body "reads ${E}"`],
  ["gh short flag -b quoted", `gh pr create -b "x ${E}"`],
  ["covered heredoc to gh --body-file -", `gh pr create --body-file - <<'EOF'${N}reads ${E}${N}EOF`],
  ["covered heredoc to git commit -F -", `git commit -F - <<'EOF'${N}msg ${E}${N}EOF`],
  [
    "covered heredoc to epic report --file -",
    `node .claude/scripts/maestro-epic.cjs report e1 --file - <<'EOF'${N}${E}${N}EOF`,
  ],
  ["epic note subject quoted", `node .claude/scripts/maestro-epic.cjs note e1 --subject "about ${E}"`],
  ["name followed by percent is another path", `git commit -m a ${E}%`],
  ["name glued after a letter is another path", `git commit -m a x${E}`],
  ["glued -m value with the name (no file read)", `git commit -m.${E}`],
  ["covered heredoc with a dash-tab terminator", `git commit -F - <<-'EOF'${N}\tmsg ${E}${N}\tEOF`],
  ["covered heredoc on fd 3 (body never reaches stdin)", `gh pr create --body-file - 3<<'EOF'${N}${E}${N}EOF`],
];

describe("round 4 allowlist probes: the shell reads the named file, so it is refused", () => {
  it.each(READS)("refuses %s", (_label, command) => {
    expect(refusedFor(command)).toBe(true);
  });
});

describe("round 4 allowlist probes: the shell only stores the named text, so it is allowed", () => {
  it.each(STORED)("allows %s", (_label, command) => {
    expect(refusedFor(command)).toBe(false);
  });
});
