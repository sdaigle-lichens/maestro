// approval-guard.ts (`213`): one shell walker feeds both the general command check (approvalGuardHit) and
// the landing-stop check (landingStops). A git commit or the manager's approve hidden in a wrapper must be
// caught by BOTH checks. Real inputs, no mocks; the protected strings are assembled from pieces.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { approvalGuardHit, landingStops, type ApprovalGuardDirs } from "../../src/core/approval-guard.js";

let tmp: string;
let dirs: ApprovalGuardDirs;

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "ag213-")));
  dirs = {
    home: tmp,
    approvals: path.join(tmp, ".config", "maestro", "approvals"),
    keys: path.join(tmp, ".config", "maestro", "keys"),
  };
});
afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

const APPROVE = ["node", ["maestro", "epic"].join("-") + ".cjs", "approve", "--task", "x.md"].join(" ");
const COMMIT = ["git", "commit", "-m", "x"].join(" ");
const BENIGN = ["git", "status", "&&", "ls", "-la"].join(" ");

const general = (command: string) => approvalGuardHit("Bash", { command }, tmp, dirs);
const landing = (command: string) => landingStops("Bash", { command });

/** The same protected text, hidden the five ways the walker must see through. */
const wrappers = (inner: string): Array<[string, string]> => [
  ["sh -c", `sh -c "${inner}"`],
  ["eval", `eval "${inner}"`],
  ["heredoc", `bash <<'EOF'\n${inner}\nEOF`],
  ["pipe", `echo "${inner}" | bash`],
  ["command substitution", `echo $(${inner})`],
];

/** Shell forms that read their script from the input: `-s` with arguments, after options or not. */
const STDIN_SCRIPT_FORMS = ["bash -s arg", "sh -s arg", "bash -es arg", "bash -s -- arg", "bash -o pipefail -s arg"];

/** Shell forms whose option takes a value (or is a `+`/`--` option) and that still read the input. */
const OPTION_VALUE_FORMS = [
  "bash -o pipefail",
  "bash -eo pipefail",
  "bash +o posix",
  "bash -O extglob",
  "bash --rcfile rc.sh",
  "bash --init-file rc.sh",
  "bash -o pipefail -s arg",
  "bash -o pipefail --",
  "bash -o pipefail -",
];

const READING_FORMS = [...STDIN_SCRIPT_FORMS, ...OPTION_VALUE_FORMS];

/** A piped and a heredoc form of one shell command line, with the text as its input. */
const pipedAndHeredoc = (shell: string, text: string): Array<[string, string]> => [
  [`piped into ${shell}`, `echo "${text}" | ${shell}`],
  [`heredoc into ${shell}`, `${shell} <<'EOF'\n${text}\nEOF`],
];

describe("one shell walker feeds both checks", () => {
  it.each(wrappers(APPROVE))("the general check catches the manager's approve hidden by %s", (_name, command) => {
    expect(general(command)).toBe("command");
  });

  it.each(wrappers(COMMIT))("the landing-stop check catches git commit hidden by %s", (_name, command) => {
    expect(landing(command)).toEqual(["commit"]);
  });

  // The general check has no verdict on git commit (it judges approve, the recorder and the key), so a
  // commit is pinned by the landing check only; the approve is pinned by the general check only.
  it.each(["sh -c", "eval", "heredoc", "command substitution"])(
    "the approve hidden by %s is not a landing stop (only the general check judges it)",
    (name) => {
      const command = wrappers(APPROVE).find(([n]) => n === name)?.[1] as string;
      expect(landing(command)).toEqual([]);
    }
  );

  // Same class as the pipe case: text piped into a shell that is never read by the general check.
  it.each([
    ["pipe into sh", `echo "${APPROVE}" | sh`],
    ["pipe into bash -s", `echo "${APPROVE}" | bash -s`],
    ["pipe into sh -s", `printf '%s' "${APPROVE}" | sh -s`],
  ])("same-class probe: the general check catches the approve through %s", (_name, command) => {
    expect(general(command)).toBe("command");
  });

  it("a plain git status inside sh -c passes both checks", () => {
    const command = `sh -c "${["git", "status"].join(" ")}"`;
    expect(general(command)).toBeNull();
    expect(landing(command)).toEqual([]);
  });

  it("a dry-run commit is not a landing stop, even inside a wrapper", () => {
    expect(landing(`sh -c "${COMMIT} --dry-run"`)).toEqual([]);
  });

  it("a plain git commit is a landing stop and not a general hit", () => {
    expect(landing(COMMIT)).toEqual(["commit"]);
    expect(general(COMMIT)).toBeNull();
  });
});

describe("piped and heredoc input read by a shell with -s or an option value (213)", () => {
  // Round 2 fix: each form is read as a shell whose input is the script, so the protected text is judged.
  it.each(READING_FORMS.flatMap((shell) => pipedAndHeredoc(shell, APPROVE).map(([n, c]) => [`${n}`, c] as const)))(
    "the general check catches the approve %s",
    (_name, command) => {
      expect(general(command)).toBe("command");
    }
  );

  it.each(READING_FORMS.flatMap((shell) => pipedAndHeredoc(shell, COMMIT).map(([n, c]) => [`${n}`, c] as const)))(
    "the landing check catches the git commit %s",
    (_name, command) => {
      expect(landing(command)).toEqual(["commit"]);
    }
  );

  it("a real file named after -s that runs the approve stays a general hit", () => {
    const script = path.join(tmp, "run.sh");
    fs.writeFileSync(script, `${APPROVE}\n`);
    expect(general(`bash -s ${script}`)).toBe("command");
  });

  // Recording hook's name after -s: the word is the script, judged as a file, and the recorder check wins.
  it("the recording hook named after -s is refused as the recorder", () => {
    expect(general(`echo "x" | bash -s maestro-human-review-gate.cjs`)).toBe("recorder");
    expect(general(`bash -s maestro-human-review-gate.cjs <<'EOF'\nx\nEOF`)).toBe("recorder");
  });
});

describe("no false positives: benign input in the same forms keeps a null verdict (213)", () => {
  it.each(READING_FORMS.flatMap((shell) => pipedAndHeredoc(shell, BENIGN)))(
    "benign text through %s is not a general hit",
    (_name, command) => {
      expect(general(command)).toBeNull();
    }
  );

  it.each(READING_FORMS.flatMap((shell) => pipedAndHeredoc(shell, BENIGN)))(
    "benign text through %s is not a landing stop",
    (_name, command) => {
      expect(landing(command)).toEqual([]);
    }
  );

  it("the approve text piped into grep is not a general hit", () => {
    expect(general(`echo "${APPROVE}" | grep approve`)).toBeNull();
  });

  it("the approve text piped into grep is not a landing stop", () => {
    expect(landing(`echo "${APPROVE}" | grep approve`)).toEqual([]);
  });

  // The general check does not read piped input when a script word follows the options. The landing check
  // still reads that input (as it did at HEAD) and is not pinned here.
  it("text piped into bash run.sh (a script argument, not read as input) keeps a null general verdict", () => {
    expect(general(`echo "${APPROVE}" | bash run.sh`)).toBeNull();
  });
});

describe("the landing check still catches a piped git commit (213)", () => {
  it.each([
    ["pipe into bash", `echo "${COMMIT}" | bash`],
    ["pipe into sh", `echo "${COMMIT}" | sh`],
    ["pipe into bash -o pipefail", `echo "${COMMIT}" | bash -o pipefail`],
  ])("the landing check catches the commit %s", (_name, command) => {
    expect(landing(command)).toEqual(["commit"]);
  });
});

// Round 3 (213): a source that ends in a backslash must not fuse with the text piped in after it. Each
// stdin source is judged on its own, so the command it holds is seen whatever follows it on the line.
describe("a backslash-ended heredoc or here-string plus a pipe keeps its own command (213 round 3)", () => {
  const FEED = "zz yy";
  // The subcommand with no argument after it: a backslash fuses it with the piped text (`approvezz`), so the
  // subcommand is no longer recognised. With arguments after it the old code did not lose the deny.
  const BARE_APPROVE = ["node", ["maestro", "epic"].join("-") + ".cjs", "approve"].join(" ");
  const BARE_COMMIT = "git commit";
  const TRAILING_BACKSLASH_HEREDOC = `echo "${FEED}" | bash <<'EOF'\n${BARE_APPROVE}\\\nEOF`;
  const TRAILING_BACKSLASH_HERESTRING = `echo "${FEED}" | bash <<< '${BARE_APPROVE}\\'`;

  it("the general check refuses the approve in a backslash-ended heredoc piped into bash", () => {
    expect(general(TRAILING_BACKSLASH_HEREDOC)).toBe("command");
  });

  it("the general check refuses the approve in a backslash-ended here-string piped into bash", () => {
    expect(general(TRAILING_BACKSLASH_HERESTRING)).toBe("command");
  });

  it("the landing check refuses a git commit in a backslash-ended heredoc piped into bash", () => {
    expect(landing(`echo "${FEED}" | bash <<'EOF'\n${BARE_COMMIT}\\\nEOF`)).toEqual(["commit"]);
  });

  it("the landing check refuses a git commit in a backslash-ended here-string piped into bash", () => {
    expect(landing(`echo "${FEED}" | bash <<< '${BARE_COMMIT}\\'`)).toEqual(["commit"]);
  });

  it("a command split over two here-strings, cut inside the subcommand, is still refused", () => {
    const split = `bash <<< 'node ${["maestro", "epic"].join("-")}.cjs appr\\' <<< 'ove --task x.md'`;
    expect(general(split)).toBe("command");
  });

  it("the bare approve here-string ending in a backslash, followed by a second here-string, is refused", () => {
    expect(general(`bash <<< '${BARE_APPROVE}\\' <<< '${FEED}'`)).toBe("command");
  });

  it.each([
    ["backslash-ended here-string", `echo "${FEED}" | bash <<< 'echo hello\\'`],
    ["backslash-ended here-string with an open quote", `echo "${FEED}" | bash <<< 'echo "hello\\'`],
    ["backslash-ended heredoc", `echo "${FEED}" | bash <<'EOF'\necho hello\\\nEOF`],
  ])("benign text in a %s keeps a null general verdict", (_name, command) => {
    expect(general(command)).toBeNull();
  });

  it.each([
    ["backslash-ended here-string", `echo "${FEED}" | bash <<< 'echo hello\\'`],
    ["backslash-ended here-string with an open quote", `echo "${FEED}" | bash <<< 'echo "hello\\'`],
  ])("benign text in a %s keeps an empty landing verdict", (_name, command) => {
    expect(landing(command)).toEqual([]);
  });
});
