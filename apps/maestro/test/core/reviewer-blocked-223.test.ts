// 223 (manager point 2): the reviewer must still end BLOCKED when a required check could not run. The
// rule lives in plugins/maestro/agents/reviewer.md, so this pins the documented rule in the real file.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const REVIEWER = fileURLToPath(new URL("../../../../plugins/maestro/agents/reviewer.md", import.meta.url));
const text = readFileSync(REVIEWER, "utf8");

describe("the reviewer ends BLOCKED when a check could not run (223)", () => {
  it("the verdict set includes BLOCKED next to SUCCESS and FAIL", () => {
    expect(text).toContain("verdict: SUCCESS | FAIL | BLOCKED"); // `425`: the plain-text reply's verdict line
  });

  it("a BLOCKED verdict is defined as a check that could not run, and it ends with HANDOFF: blocked", () => {
    expect(text).toMatch(/A \*\*BLOCKED\*\* verdict means you could not run a check/);
    expect(text).toContain("end with `HANDOFF: blocked`");
  });

  it("the reviewer is told never to issue SUCCESS while a required check could not be run", () => {
    expect(text).toContain("Issue a SUCCESS verdict when a required check could not be run");
    expect(text).toMatch(/never a PASS and never `HANDOFF: success`/);
  });

  it("the checks are run as literal tools.Bash commands, so a refused call is visible rather than skipped", () => {
    expect(text).toContain("run each check as a literal `tools.Bash` command");
  });
});
