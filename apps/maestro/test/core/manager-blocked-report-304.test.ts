// Task 304: the manager answers a blocked verdict that a worker sends as a report. Pins the rules
// the acceptance criteria name, not the paragraphs: the skill text is read from disk and each rule
// is matched on its own, with whitespace normalised so a rewrap does not break it.

import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { withStops } from "../helpers/stop-text.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(here, "../../../..");
const SKILL = path.join(REPO, "plugins/maestro/skills/maestro-manager/SKILL.md");
const TEMPLATE = path.join(REPO, "plugins/maestro/templates/maestro/SKILL.md");
// 374: a covered Docker worker's question handling moved to the containerized-worker reference; 452: then to its own.
const QUESTION_REF = path.join(REPO, "plugins/maestro/skills/maestro-manager/references/worker-question.md");
// 412: the loop and the blocked-report section moved to the reports reference.
const REPORTS = path.join(REPO, "plugins/maestro/skills/maestro-manager/references/reports.md");
const PLUGIN_JSON = path.join(REPO, "plugins/maestro/.claude-plugin/plugin.json");

const norm = (s: string) => s.replace(/\s+/g, " ");

/** Text of one `## ` section: from its heading line up to the next `## ` heading. */
function section(md: string, heading: string): string {
  const lines = md.split("\n");
  const start = lines.findIndex((l) => l === heading);
  if (start < 0) return "";
  const rest = lines.slice(start + 1);
  const next = rest.findIndex((l) => l.startsWith("## "));
  return norm((next < 0 ? rest : rest.slice(0, next)).join("\n"));
}

const skill = fs.readFileSync(SKILL, "utf8");
const template = norm(withStops(fs.readFileSync(TEMPLATE, "utf8"))); // 373: the blocked stop's output
const reports = fs.readFileSync(REPORTS, "utf8");
const blocked = section(reports, "## A worker's blocked report");
const loop = section(reports, "## The loop");
const question = section(fs.readFileSync(QUESTION_REF, "utf8"), "# A worker's question (`question`, `qNNN`)");

describe("manager skill: a worker's blocked report (304)", () => {
  it("has the section, which the core's event table names apart from the question's file", () => {
    expect(blocked).not.toBe("");
    // 412: the blocked report is a report (reports.md); a question is worker-question.md's (452).
    expect(skill).toMatch(/\| A report \(done, blocked, `switch-back`\); settled decisions \| reports\.md \|/);
    expect(skill).toMatch(/\| A worker's question \(`qNNN`\) \| worker-question\.md \|/);
    expect(question).not.toBe("");
  });

  it("recognises the report by content, with no prefix", () => {
    expect(blocked).toMatch(/recognise it by its content/i);
    expect(blocked).toMatch(/names the blocked agent/);
    expect(blocked).toMatch(/carries no commit or verification line/);
    expect(blocked).toMatch(/no prefix/i);
  });

  it("reads the report file, never code", () => {
    expect(blocked).toMatch(/read the report file, never code/i);
  });

  it("answers with a rerun, a host step, or the exact step for the user", () => {
    expect(blocked).toMatch(/rerun or a step on the host/);
    expect(blocked).toMatch(/exact step/);
    expect(blocked).toMatch(/relay it to the user/);
  });

  it("never does task work and never treats the report as approval", () => {
    expect(blocked).toMatch(/never do the task's own work/i);
    expect(blocked).toMatch(/a missing source or test file is not something you supply/i);
    expect(blocked).toMatch(/never an approval of anything/i);
  });

  it("points a '!' step to the Post-mortem items rule without restating it", () => {
    expect(blocked).toMatch(/`!`/);
    expect(blocked).toMatch(/\*\*Post-mortem items\*\*/);
    expect(blocked).toMatch(/\*\*Record your own as they happen\*\*/);
    expect(blocked).not.toMatch(/post-mortem-add/);
  });

  it("tells the worker by name: SendMessage for a host, the pane with the [manager message] marker for a containerized one", () => {
    expect(blocked).toMatch(/a host worker by `SendMessage`/);
    // `326`: a containerized worker is told with `send`, which adds the [manager message] marker itself.
    expect(blocked).toMatch(/a containerized one with\s+`send`/);
    expect(blocked).toMatch(/\*\*Docker workers\*\*/);
  });

  it("says when the worker may resume: once the user confirms a host step", () => {
    expect(blocked).toMatch(/once the user confirms a host step, tell the worker it may resume the agent/i);
  });

  it("acknowledges only after answering or handing over the step", () => {
    expect(blocked).toMatch(/Acknowledge it/);
    expect(blocked).toMatch(/only once you have answered the worker or handed the\s+user the step, never earlier/);
  });

  it("names a covered containerized worker's question path as the exception", () => {
    expect(blocked).toMatch(/covered containerized worker sends its `blocked` verdict as a `question` instead/);
  });
});

describe("manager skill: the loop's done-report rule exempts a blocked report (304)", () => {
  it("step 1 says the done-report rule does not apply to a blocked report and points to the section", () => {
    expect(loop).toMatch(/This does not apply to a blocked report: never ask a blocked worker for a commit or results/);
    expect(loop).toMatch(/\*\*A worker's blocked report\*\*/);
    // The pointer must resolve to a real heading.
    expect(reports).toMatch(/^## A worker's blocked report$/m);
  });

  it("keeps the done-report rule itself", () => {
    expect(loop).toMatch(
      /A done report without these, or with a known failing or partly run test, is not acknowledged as done: ask the worker for them\./
    );
  });
});

describe("manager skill: the question section is unchanged (304)", () => {
  it("keeps its blocked sentence", () => {
    expect(question).toMatch(
      /For a `blocked` verdict, say whether it can be resolved by a rerun or a step on the host, or hand the user the exact step \(the worker cannot reach the user\)\./
    );
  });
});

describe("manager skill agrees with the orchestrator template's blocked bullet (304)", () => {
  // Template Step 3 `blocked` bullet: the manager fixes an environment problem it can fix without task
  // work, or relays it; it never does the task's own work; a missing source or test file is not asked
  // for; the worker resumes the same agent once solved; the manager's message is never approval.
  it("the template states the rules the skill states", () => {
    expect(template).toMatch(/`blocked`: the agent hit a setup or environment problem it cannot fix itself/);
    expect(template).toMatch(/maestro-epic\.cjs report --task/);
    expect(template).toMatch(
      /The manager resolves an environment problem it can fix without doing task work, or relays it to the user/
    );
    expect(template).toMatch(
      /it never does the task's own work, so a missing source or test file is not something to ask it for/
    );
    expect(template).toMatch(/resume the same agent as above/);
    expect(template).toMatch(/The manager's message is never the user's approval/);
    expect(template).toMatch(/a `\[manager message\]` line/);
  });

  it("the skill rule carries the same conditions", () => {
    expect(blocked).toMatch(/resolve an environment problem you can fix without doing task work yourself/i);
    expect(blocked).toMatch(/or relay it to the user/);
    expect(blocked).toMatch(/Never do the task's own work/);
    expect(blocked).toMatch(/once the user confirms a host step, tell the worker it may resume the agent/i);
    expect(blocked).toMatch(/never an approval of anything/);
  });
});

describe("plugin.json (304)", () => {
  it("is a valid manifest with a semver version", () => {
    const manifest = JSON.parse(fs.readFileSync(PLUGIN_JSON, "utf8"));
    expect(manifest.version).toMatch(/^\d+\.\d+\.\d+$/);
  });
});
