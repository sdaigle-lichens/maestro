// `326`: no published skill and no epic-script output tells the manager to run `herdr pane run` with a
// manager message (the approval guard refuses that quoted line every time). The launch and resume steps keep
// their `herdr pane run <launch command>`. The shared delivery's NOT-delivered hand-off is one `!` line for
// the user. Read from the plugin's own text, so a stale mirror cannot hide a change.

import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { deliveryReport, type DeliveryResult } from "../../src/core/worker-delivery.js";
import { findUpPluginRoot } from "../../src/core/install.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN = findUpPluginRoot(here)!;
const SKILL = path.join(PLUGIN, "skills", "maestro-manager", "SKILL.md");
// 374: replying to and resuming a Docker worker moved to this reference.
const CONTAINER = path.join(PLUGIN, "skills", "maestro-manager", "references", "containerized-worker.md");
const SPAWNING = path.join(PLUGIN, "skills", "maestro-manager", "references", "spawning.md");
const EPIC_SCRIPT = path.join(PLUGIN, "scripts", "maestro-epic.cjs");
const EPIC_LIB = path.join(PLUGIN, "scripts", "lib", "maestro-epic.cjs");

/** The lines that tell the manager to run `herdr pane run` together with a manager message. */
function messageRunLines(text: string): string[] {
  return text.split("\n").filter((l) => /herdr pane run/.test(l) && /manager message/i.test(l));
}

/** The published skills under plugins/maestro/skills, every SKILL.md and reference. */
function publishedSkillFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return publishedSkillFiles(p);
    return e.name.endsWith(".md") ? [p] : [];
  });
}

describe("no manager instruction runs herdr pane run with a manager message (326)", () => {
  it("no published skill file tells the manager to run it with a message", () => {
    const files = publishedSkillFiles(path.join(PLUGIN, "skills"));
    expect(files.length).toBeGreaterThan(0);
    for (const f of files) expect(messageRunLines(fs.readFileSync(f, "utf8")), f).toEqual([]);
  });

  it("the epic script and its generated lib print no such line", () => {
    expect(messageRunLines(fs.readFileSync(EPIC_SCRIPT, "utf8")), EPIC_SCRIPT).toEqual([]);
    expect(messageRunLines(fs.readFileSync(EPIC_LIB, "utf8")), EPIC_LIB).toEqual([]);
  });

  it("the replying section teaches send, and no longer the old herdr pane run text", () => {
    const skill = fs.readFileSync(CONTAINER, "utf8");
    const section = skill.slice(skill.indexOf("## Replying to a containerized worker"));
    const body = section.slice(0, section.indexOf("\n## ", 5));
    // 412: references write the epic CLI in the core's command form, never with the skill-folder variable.
    expect(body).toContain("`maestro-epic.cjs send --task <task.md> --file <message file>`");
    expect(skill).not.toContain("CLAUDE_SKILL_DIR");
    expect(body).toContain("Never run `herdr pane run` with a message yourself");
    expect(body).not.toMatch(/herdr pane run <pane id> "\[manager message\]/);
  });

  it("the launch and resume steps keep their herdr pane run lines", () => {
    // 412: the launch steps moved to references/spawning.md, which the core's event table names.
    expect(fs.readFileSync(SKILL, "utf8")).toContain("| spawning.md;");
    const skill = fs.readFileSync(SPAWNING, "utf8") + fs.readFileSync(CONTAINER, "utf8");
    expect(skill).toContain('`herdr pane run <pane id> "<launch command>"`');
    expect(skill).toContain('`herdr pane run <pane id> "<resume command>"`');
  });

  it("the NOT-delivered hand-off is one ! line for the user, never a herdr pane run for the manager", () => {
    const failed: DeliveryResult = {
      status: "failed",
      reason: "unreachable",
      detail: "herdr is down",
      line: "[manager message] verdict on-track",
      pane: "wR:p1",
    };
    const out = deliveryReport(failed, "001-x.md");
    const lines = out.split("\n");
    expect(lines.some((l) => /^herdr pane run /.test(l))).toBe(false);
    expect(lines.filter((l) => l.startsWith("! herdr pane run "))).toHaveLength(1);
    expect(out).toContain("Do not retry");
  });

  it("without a pane the hand-off is the line for the user to type into the worker's pane, not herdr", () => {
    const failed: DeliveryResult = {
      status: "failed",
      reason: "no-pane",
      detail: 'no herdr pane is recorded for worker "w1"',
      line: "[manager message] verdict on-track",
    };
    const out = deliveryReport(failed, "001-x.md");
    expect(out).toContain("Give the user this line to type into the worker's own pane");
    expect(out).not.toContain("herdr pane run");
  });
});
