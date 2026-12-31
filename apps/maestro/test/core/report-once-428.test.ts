// `428`: the reply formats drop the standing `more:` field and say when to add it; the test and builder agent files
// state the reply limit and fields in one short line; scribe lists no unchanged files; a Docker worker sends one done
// report after its commit (host text unchanged); the container landing reference groups read-only git checks.

import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { seededReportDefault } from "../../src/core/report-defaults.js";
import { renderRuntime } from "../../src/core/runtime-instructions.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(here, "../../../..");
const read = (rel: string) => fs.readFileSync(path.join(REPO, rel), "utf8");

const MORE_SENTENCE =
  "Add `more: <receiver>/<file>` (your handoff file, under the task's channel scope, then its `.consumed/` folder once delivered) only when a fact that could change a decision is missing from the reply.";
const SEEDED = ["backend", "frontend", "mobile", "infra", "test", "scribe"];
const SHORT_LINE_FIELDS = ["verdict:", "result:", "checks:", "not run or failed:", "doubts:", "HANDOFF:"];

describe("reply formats: more: is no standing field (428)", () => {
  const FILES = [
    "plugins/maestro/agents/reviewer.md",
    "plugins/maestro/agents/refactor.md",
    ".claude/agents/reviewer--cold-review.md",
  ];

  it.each(SEEDED)("seeded %s body: no standing more: line, and the when-to-add sentence", (agent) => {
    const body = seededReportDefault(agent);
    expect(body).not.toContain("more: <handoff file path");
    expect(body).toContain(MORE_SENTENCE);
  });

  it.each(FILES)("%s: no standing more: line, and the when-to-add sentence", (rel) => {
    const text = read(rel);
    expect(text).not.toMatch(/^more: </m);
    expect(text).toContain(MORE_SENTENCE);
  });

  it("the orchestrator template and rendered SKILL.md name the more: form and its channel scope", () => {
    for (const rel of ["plugins/maestro/templates/maestro/SKILL.md", ".claude/skills/maestro/SKILL.md"]) {
      const text = read(rel);
      expect(text, rel).toContain(
        "a handoff file only on a reply's `more: <receiver>/<file>` line, in the channel scope, then `.consumed/`"
      );
      expect(text, rel).not.toContain("opens a handoff file only on a `more:` line");
    }
  });
});

describe("test and builder agent files: one short reply line (428)", () => {
  const FILES = [
    "plugins/maestro/agents/backend.md",
    "plugins/maestro/agents/frontend.md",
    "plugins/maestro/agents/mobile.md",
    "plugins/maestro/agents/infra.md",
    "plugins/maestro/agents/test.md",
    ".claude/agents/test.md",
  ];

  it.each(FILES)("%s: states the limit and the fields in at most 200 added characters", (rel) => {
    const line = read(rel)
      .split("\n")
      .find((l) => l.startsWith("Final reply, resumed runs too: at most 500 characters"));
    expect(line, rel).toBeDefined();
    expect(line!.length, rel).toBeLessThanOrEqual(200);
    expect(line, rel).toContain("at most 500 characters plus doubts, failures, failed or skipped checks");
    for (const field of SHORT_LINE_FIELDS) expect(line, `${rel} ${field}`).toContain(field);
    expect(line, rel).toContain("never drop a fact to fit");
  });

  it.each(["plugins/maestro/agents/scribe.md", ".claude/agents/scribe.md"])(
    "%s: says not to list files checked and left unchanged",
    (rel) => {
      expect(read(rel)).toContain("never lists files you checked and left unchanged");
    }
  );
});

describe("Docker worker report: one done report after the commit (428)", () => {
  const docker = renderRuntime("report", true);
  const host = renderRuntime("report", false);

  it("with an end skill that commits: no report on uncommitted work, one done report after the commit", () => {
    const endSkillBranch = docker.split("**No end skill commits:**")[0];
    expect(endSkillBranch).toContain("An end skill (Step 7) commits the work");
    expect(endSkillBranch).toContain("run no report now, on uncommitted work");
    expect(endSkillBranch).not.toContain("Run the exact command");
    expect(endSkillBranch).toContain("writes the done report once, after its commit, naming that commit");
    expect(endSkillBranch).toContain("the mark-task-done task completes after that report");
  });

  it("keeps the merge request report and says what to send when the commit is refused", () => {
    expect(docker).toContain("The later `Merge request:` report still goes");
    expect(docker).toContain("A commit refused or impossible: send a blocked report instead (no `Outcome: done` line)");
  });

  it("the post-mortem still runs before the done report", () => {
    expect(docker).toContain("Step 5's post-mortem still runs first");
  });

  it("with no end skill commit, the docker worker still sends the done report as the host does", () => {
    expect(docker).toContain("**No end skill commits:** Run the exact command `done` printed");
  });

  it("host (452): the same one-report rule, so an end skill that will commit gets no report before its commit", () => {
    const endSkillBranch = host.split("**No end skill commits:**")[0];
    expect(endSkillBranch).toContain("An end skill (Step 7) commits the work");
    expect(endSkillBranch).toContain("run no report now, on uncommitted work");
    expect(endSkillBranch).not.toContain("Run the exact command");
    expect(host).toContain("**No end skill commits:** Run the exact command `done` printed");
    expect(host).toContain("Then complete the mark-task-done task.");
    expect(host).toContain("**On `report REFUSED` for naming no commit on the task branch**");
    expect(host).not.toContain("leave the report and the mark-task-done task to it");
    expect(docker.startsWith(host)).toBe(true);
  });

  it("a Docker worker's pull request also reports once, after the commit (container landing reference)", () => {
    const ref = read("plugins/maestro/skills/land-the-task/references/containerized-worker.md");
    expect(ref).toContain("The done report goes out once, after step 2's commit, naming it");
    expect(ref).toContain("A pull request also reports once, after the commit");
    expect(ref).toContain("A commit refused or impossible: a blocked report (no `Outcome: done` line)");
  });
});

describe("container landing reference: fewer round trips (428)", () => {
  it("groups read-only git checks in one call and forbids re-running a checked result", () => {
    const ref = read("plugins/maestro/skills/land-the-task/references/containerized-worker.md").replace(/\s+/g, " ");
    expect(ref).toContain("## Fewer calls");
    expect(ref).toContain("Group read-only git checks");
    expect(ref).toContain("never run again a check whose result is already in the conversation");
    expect(ref).toContain("Approval checks and requests, commits and merges stay separate calls");
  });
});
