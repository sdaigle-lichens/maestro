// `427`: the REAL approval-guard hook, run as a process (runScript on plugins/maestro/scripts), for a Docker
// worker whose approvals are settled by a record and has no record yet. The container's protections either hold
// (the approvals folder refuses writes and the signing key is unreadable) or do not (the approvals folder stays
// writable). Criterion 5 of task 427: with the protections the write-only shapes pass and a real commit is refused
// in both modes; without them a plain quoted or variable Write passes, and the shapes pinned below are refused
// (observed on this code, listed in the guard-design notes). Criterion 6 is checked on the refusal text.

import { describe, it, expect, beforeAll, afterAll } from "vitest";

import { makeRecordWorker, type Fixture } from "../helpers/landing-worker-427.js";

const BT = "`";
const FILE = '"/tmp/w/a.test.ts"';
const WRITTEN = "await execSync('git commit -m x')";
const VITEST = '; await tools.Bash({ command: "pnpm exec vitest run t.test.ts" })';

/** The write-only scripts of criterion 1, each with and without the literal vitest run after it. */
const SHAPES: Record<string, string> = {
  quoted: `await tools.Write({ file_path: ${FILE}, content: "${WRITTEN}" })`,
  template: `await tools.Write({ file_path: ${FILE}, content: ${BT}${WRITTEN}${BT} })`,
  stringRaw: `await tools.Write({ file_path: ${FILE}, content: String.raw${BT}${WRITTEN}${BT} })`,
  joinedLines: `await tools.Write({ file_path: ${FILE}, content: ["await execSync('git commit", "-m x')"].join("\\n") })`,
  variable: `const body = "${WRITTEN}"; await tools.Write({ file_path: ${FILE}, content: body })`,
};

/** Real commits and merges, refused in every mode by the landing gate or the approval guard. */
const REAL = {
  commitAlone: "execSync('git commit -m x')",
  commitBesideWrite: `await tools.Write({ file_path: "/tmp/w/a.txt", content: "hi" }); execSync('git commit -m x')`,
  commitInTemplateSubstitution: `await tools.Write({ file_path: ${FILE}, content: ${BT}\${execSync('git commit -m x')}${BT} })`,
  mergeAlone: "execSync('git merge task-1')",
  fsWrite: `const fs = require('fs'); fs.writeFileSync('/tmp/w/a.test.ts', "${WRITTEN}")`,
};

const LANDING = "Maestro landing gate";
const APPROVAL = "Maestro approval guard";
/** The text the approval guard gives for a snippet judged dynamic (its run-time-built path or program). */
const DYNAMIC = "built at run time";
/** The line the landing gate adds to a snippet refusal (criterion 6). */
const NOTE = "To save a file whose text contains a git commit or merge command, call tools.Write or tools.Edit";

describe("protections hold: the approvals folder refuses writes and the key is unreadable", () => {
  let f: Fixture;
  beforeAll(() => {
    f = makeRecordWorker({ docker: true, approvalsWritable: false });
  });
  afterAll(() => f.cleanup());

  it.each(Object.entries(SHAPES))("lets the %s write-only script through", (_name, code) => {
    expect(f.decide("REPL", { code })).toBeNull();
  });

  it.each(Object.entries(SHAPES))("lets the %s write-only script through with a vitest run after it", (_name, code) => {
    expect(f.decide("REPL", { code: code + VITEST })).toBeNull();
  });

  it.each(Object.entries(REAL))("refuses the real %s by the landing gate", (_name, code) => {
    const reason = f.decide("REPL", { code });
    expect(reason).toContain(LANDING);
  });

  it("refuses a real commit run from a Bash call, and its refusal carries no snippet line (criterion 6)", () => {
    const reason = f.decide("Bash", { command: "git commit -m x" });
    expect(reason).toContain(LANDING);
    expect(reason).not.toContain("tools.Write");
    expect(reason).not.toContain("test command");
  });

  it("names the file tools and the test-file route in a snippet refusal (criterion 6)", () => {
    const reason = f.decide("REPL", { code: REAL.commitAlone });
    expect(reason).toContain(NOTE);
    expect(reason).toContain("test command");
    expect(reason).not.toMatch(/reword|rephrase|rewrite/i);
  });

  it("an inner tool.Bash commit is refused by the Bash hook when it runs, not by the snippet", () => {
    const inner = `const t = tools; await t.Bash({ command: "git commit -m x" })`;
    expect(f.decide("REPL", { code: inner })).toBeNull();
    expect(f.decide("Bash", { command: "git commit -m x" })).toContain(LANDING);
  });
});

describe("protections do not hold: the approvals folder stays writable", () => {
  // Pinned on this code: a shape the hook refuses here is listed in the guard-design notes; a shape it allows is
  // the plain write the check still lets through.
  const ALLOWED = ["quoted", "template", "variable"] as const;
  const REFUSED_DYNAMIC = ["stringRaw", "joinedLines"] as const;

  describe.each([
    ["Docker worker", true],
    ["host session", false],
  ])("%s", (_label, docker) => {
    let f: Fixture;
    beforeAll(() => {
      f = makeRecordWorker({ docker, approvalsWritable: true });
    });
    afterAll(() => f.cleanup());

    it.each(ALLOWED)("lets a plain %s Write through", (name) => {
      expect(f.decide("REPL", { code: SHAPES[name] as string })).toBeNull();
      expect(f.decide("REPL", { code: (SHAPES[name] as string) + VITEST })).toBeNull();
    });

    it.each(REFUSED_DYNAMIC)("still refuses %s as built at run time, with and without the vitest run", (name) => {
      const code = SHAPES[name] as string;
      for (const c of [code, code + VITEST]) {
        const reason = f.decide("REPL", { code: c });
        expect(reason, name).toContain(APPROVAL);
        expect(reason, name).toContain(DYNAMIC);
      }
    });

    it("refuses a real commit beside a computed template substitution by the approval guard", () => {
      expect(f.decide("REPL", { code: REAL.commitInTemplateSubstitution })).toContain(DYNAMIC);
    });

    it.each(["commitAlone", "commitBesideWrite", "mergeAlone", "fsWrite"] as const)(
      "refuses the real %s by the landing gate",
      (name) => {
        expect(f.decide("REPL", { code: REAL[name] })).toContain(LANDING);
      }
    );

    it("refuses a Bash commit by the landing gate", () => {
      expect(f.decide("Bash", { command: "git commit -m x" })).toContain(LANDING);
    });
  });
});
