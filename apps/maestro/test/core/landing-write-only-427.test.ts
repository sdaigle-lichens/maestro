// `427`: the landing gate for a Code Mode snippet that only writes a file. A snippet the channel-only
// default-deny check admits (`confinedReplRefusal` returns null) reports no landing stop, even when the text it
// writes names a git commit or merge; a snippet that check refuses is judged as before. The expected values for
// the shell-tool and inner-call cases were read from the base code (`git show f52371a2:<path>`) and are pinned
// here, not derived. Pure functions, no process: criteria 1 to 4, 6 and 7 of task 427. The real hook is in
// landing-write-only-hook-427.test.ts.

import { describe, it, expect } from "vitest";

import { landingRefusalNote, landingStops } from "../../src/core/approval-guard.js";
import { confinedReplRefusal, replStartsProcess } from "../../src/core/repl-code.js";

const BT = "`";
const FILE = '"/tmp/w/a.test.ts"';
/** The text the script writes: a process word and a real commit, inside a string. */
const WRITTEN = "await execSync('git commit -m x')";
const VITEST = '; await tools.Bash({ command: "pnpm exec vitest run t.test.ts" })';

/** Scripts that only write `WRITTEN` through the file tools (criterion 1 shapes). */
const WRITE_ONLY: Record<string, string> = {
  quoted: `await tools.Write({ file_path: ${FILE}, content: "${WRITTEN}" })`,
  template: `await tools.Write({ file_path: ${FILE}, content: ${BT}${WRITTEN}${BT} })`,
  stringRaw: `await tools.Write({ file_path: ${FILE}, content: String.raw${BT}${WRITTEN}${BT} })`,
  joinedLines: `await tools.Write({ file_path: ${FILE}, content: ["await execSync('git commit", "-m x')"].join("\\n") })`,
  variable: `const body = "${WRITTEN}"; await tools.Write({ file_path: ${FILE}, content: body })`,
};

describe("criterion 1: a script that writes a commit or merge text reports no landing stop", () => {
  it.each(Object.entries(WRITE_ONLY))("%s content is admitted and reports no stop", (_name, code) => {
    expect(confinedReplRefusal(code)).toBeNull();
    expect(landingStops("REPL", { code })).toEqual([]);
  });

  it.each(Object.entries(WRITE_ONLY))("%s content followed by a literal vitest run reports no stop", (_name, code) => {
    const withRun = code + VITEST;
    expect(confinedReplRefusal(withRun)).toBeNull();
    expect(landingStops("REPL", { code: withRun })).toEqual([]);
  });

  it("a tools.Edit whose new text names a commit reports no stop", () => {
    const code = `await tools.Edit({ file_path: ${FILE}, old_string: "a", new_string: "${WRITTEN}" })`;
    expect(confinedReplRefusal(code)).toBeNull();
    expect(landingStops("REPL", { code })).toEqual([]);
  });
});

describe("criterion 2: a script that starts a real commit or merge is still reported", () => {
  it("reports a commit run alone", () => {
    expect(landingStops("REPL", { code: "execSync('git commit -m x')" })).toEqual(["commit"]);
  });

  it("reports a merge run alone", () => {
    expect(landingStops("REPL", { code: "execSync('git merge task-1')" })).toEqual(["merge"]);
  });

  it("reports a commit run beside a tools.Write", () => {
    const code = `await tools.Write({ file_path: "/tmp/w/a.txt", content: "hi" }); execSync('git commit -m x')`;
    expect(landingStops("REPL", { code })).toEqual(["commit"]);
  });

  it("reports a commit run inside a template substitution of the written content", () => {
    const code = `await tools.Write({ file_path: ${FILE}, content: ${BT}\${execSync('git commit -m x')}${BT} })`;
    expect(confinedReplRefusal(code)).not.toBeNull();
    expect(landingStops("REPL", { code })).toEqual(["commit"]);
  });
});

describe("criterion 3: a script that writes such a text with the fs module is still refused", () => {
  const fsWrites = [
    `const fs = require('fs'); fs.writeFileSync('/tmp/w/a.test.ts', "${WRITTEN}")`,
    `const fs = require("fs"); const body = "${WRITTEN}"; fs.writeFileSync("/tmp/w/a.test.ts", body)`,
  ];
  it.each(fsWrites)("the strict check refuses it and the gate reports the commit: %s", (code) => {
    expect(confinedReplRefusal(code)).not.toBeNull();
    expect(landingStops("REPL", { code })).toEqual(["commit"]);
  });
});

describe("criterion 4: a shell-tool commit or merge is judged as before (values from the base code)", () => {
  it.each([
    ["git commit -m x", ["commit"]],
    ["git merge task-1", ["merge"]],
    ["git -C . commit -m x", ["commit"]],
    ["sh -c 'git commit -m x'", ["commit"]],
    ["git status", []],
    ["pnpm exec vitest run", []],
  ])("Bash %s", (command, expected) => {
    expect(landingStops("Bash", { command })).toEqual(expected);
  });

  // An inner tool call in a snippet with no process word is not a landing stop of the snippet: the inner Bash
  // call reaches the Bash hook by itself, where the same command is judged (see the hook test).
  it.each([
    ['await tools.Bash({ command: "git commit -m x" })', []],
    ['const t = tools; await t.Bash({ command: "git commit -m x" })', []],
    ['const t = tools; await t.Bash({ command: "git merge task-1" })', []],
  ])("inner call without a process word: %s", (code, expected) => {
    expect(landingStops("REPL", { code })).toEqual(expected);
  });

  // With a process word in the snippet, the text is judged as before: the inner commit is a stop, through the
  // alias too.
  it.each([
    ["execSync('true'); await tools.Bash({ command: \"git commit -m x\" })", ["commit"]],
    ["execSync('true'); const t = tools; await t.Bash({ command: \"git commit -m x\" })", ["commit"]],
  ])("inner call beside a process word: %s", (code, expected) => {
    expect(confinedReplRefusal(code)).not.toBeNull();
    expect(landingStops("REPL", { code })).toEqual(expected);
  });
});

describe("criterion 6: the refusal line for a snippet names the file tools and the test route", () => {
  it("names tools.Write, tools.Edit and the test-file route, and never suggests rewording", () => {
    const note = landingRefusalNote("REPL");
    expect(note).toContain("tools.Write");
    expect(note).toContain("tools.Edit");
    expect(note).toContain("test file");
    expect(note).toContain("test command");
    expect(note).not.toMatch(/reword|rephrase|rewrite|change the text|avoid/i);
  });

  it("adds nothing for a shell command or any other tool", () => {
    expect(landingRefusalNote("Bash")).toBe("");
    expect(landingRefusalNote("Write")).toBe("");
    expect(landingRefusalNote(undefined)).toBe("");
  });
});

describe("criterion 7: the strict check never admits a process start or a literal commit", () => {
  // Each must stay refused by confinedReplRefusal. If the allow-list starts admitting one, this fails.
  const mustRefuse = [
    "execSync('git commit -m x')",
    "spawnSync('git', ['commit', '-m', 'x'])",
    "execFileSync('git', ['merge', 'task-1'])",
    "require('child_process').execSync('echo hi')",
    "spawn('node', ['x.js'])",
    "fork('x.js')",
    "await tools.Bash({ command: 'git commit -m x' })",
    "await tools.Bash({ command: 'git merge task-1' })",
    "await tools.Bash({ command: 'git -C . commit -m x' })",
    "await tools.Bash({ command: 'git status' }); await tools.Bash({ command: 'git commit -m x' })",
    "const t = tools; await t.Bash({ command: 'git commit -m x' })",
    "await tools.Bash({ command: 'pnpm exec vitest run' }); execSync('node x.js')",
    "await tools.Write({ file_path: '/tmp/w/a.txt', content: 'x' }); execSync('git commit -m x')",
    "const fs = require('fs'); fs.writeFileSync('/tmp/w/a.txt', 'x')",
  ];
  it.each(mustRefuse)("refuses: %s", (code) => {
    expect(confinedReplRefusal(code)).not.toBeNull();
  });

  // Every admitted script (the criterion 1 shapes, and a read-only check) starts no process of its own, and
  // reports no commit or merge stop.
  const mustAdmit = [...Object.values(WRITE_ONLY), `await tools.Bash({ command: "pnpm exec vitest run t.test.ts" })`];
  it.each(mustAdmit)("admits only scripts that start no process: %s", (code) => {
    expect(confinedReplRefusal(code)).toBeNull();
    expect(landingStops("REPL", { code })).toEqual([]);
  });

  it("the admitted write-only shapes have no direct process start outside their written text", () => {
    // The process word in these shapes is inside a string literal, so the snippet itself starts nothing.
    for (const code of Object.values(WRITE_ONLY)) {
      if (!replStartsProcess(code)) continue;
      expect(code.replace(/"[^"]*"|'[^']*'|`[^`]*`/g, "")).not.toMatch(
        /\bexecSync\s*\(|\bspawn(?:Sync)?\s*\(|\bfork\s*\(/
      );
    }
  });
});
