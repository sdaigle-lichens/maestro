// `464`: a `## Post-Mortem` heading is never written twice, and every reader of the section sees every
// problem. Covers the save (the CLI `post-mortem --file`, the app's appendPostMortem and the lib twin
// that the script runs), the refused empty bullets, the readers (the context hook, the team meeting brief,
// the deleted-task log), the unchanged `sectionOf` cut of the other sections, the runtime Step 5 example,
// and the team meeting's last step against apply-kinds.md. Every script runs for real: the CLI and the
// hook as the installed copies, the team meeting brief on a real installed project.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { installRuntime, findUpPluginRoot } from "../../src/core/install.js";
import { writeConfig } from "../../src/core/config.js";
import type { MaestroConfigV3 } from "../../src/core/types.js";
import { appendPostMortem, deleteTask, extractPostMortemSection, parseBlockedBy } from "../../src/core/tasks.js";
import { renderRuntime } from "../../src/core/runtime-instructions.js";
import { pinnedEnv } from "../helpers/env.js";
import { fromTemplate } from "../helpers/template.js";
import { runScript } from "../helpers/run-script.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = findUpPluginRoot(here)!;
const PLUGIN_SCRIPTS = path.join(PLUGIN_ROOT, "scripts");
const requireLib = createRequire(import.meta.url);
const twin = requireLib(path.join(PLUGIN_SCRIPTS, "lib", "maestro-tasks.cjs")) as {
  appendPostMortem: (dir: string, file: string, text: string) => boolean;
  extractPostMortemSection: (content: string) => string | null;
};

const TASK = "464-x.md";
const SID = "sess-464-pm";
const HEAD = "# Task 464 fixture\n\n## Blocked by\n\nNone\n\n## Touched surfaces\n\n- src/x.ts\n";

const ONE = "- **Problem:** slow\n  **Fix:** none\n";
const WITH_HEADING = `## Post-Mortem\n\n${ONE}`;
const CRLF_HEADING = "## Post-Mortem\r\n\r\n- **Problem:** slow\r\n  **Fix:** none\r\n";
const BOM_HEADING = `\uFEFF${WITH_HEADING}`;
// Several headings in a row at the top (the grammar's "one or several"), not a heading after the bullets.
const DOUBLE_HEADING = `## Post-Mortem\n\n## Post-Mortem\n\n${ONE}`;
const EXISTING = `${HEAD}\n## Post-Mortem\n\n- **Problem:** earlier\n  **Fix:** none\n`;

// The three repeated-heading shapes the ticket names, plus a different `## ` section after them.
const ADJACENT = `${HEAD}\n## Post-Mortem\n\n- **Problem:** first problem\n  **Fix:** none\n\n## Post-Mortem\n\n- **Problem:** second problem\n  **Fix:** none\n`;
const BETWEEN = `${HEAD}\n## Post-Mortem\n\n- **Problem:** old problem\n  **Fix:** none\n\n## Post-Mortem\n\n- **Problem:** new problem\n  **Fix:** none\n`;
const THREE = `${HEAD}\n## Post-Mortem\n\n- **Problem:** old one\n  **Fix:** none\n\n## Post-Mortem\n\n- **Problem:** new one\n  **Fix:** none\n\n## Post-Mortem\n\n- **Problem:** old three\n  **Fix:** none\n`;
const THREE_THEN_OTHER = `${THREE}\n## Notes\n\nnot a problem\n`;

const headingLines = (text: string) => text.split(/\r?\n/).filter((l) => l === "## Post-Mortem").length;

let tmp: string;
let root: string;
let home: string;

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "pm-464-")));
  home = path.join(tmp, "home");
  fs.mkdirSync(home);
  root = path.join(tmp, "project");
  fs.mkdirSync(path.join(root, ".claude", "maestro-tasks"), { recursive: true });
});
afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

const taskPath = () => path.join(root, ".claude", "maestro-tasks", TASK);
const writeTask = (content: string) => fs.writeFileSync(taskPath(), content);
const readTask = () => fs.readFileSync(taskPath(), "utf8");

/** Run the real CLI `post-mortem <task> --file <bullets>` in the fixture project. */
function cli(bulletsText: string, task = TASK) {
  const bullets = path.join(tmp, `bullets-${Math.random().toString(36).slice(2)}.md`);
  fs.writeFileSync(bullets, bulletsText);
  const r = runScript([path.join(PLUGIN_SCRIPTS, "maestro-task-status.cjs"), "post-mortem", task, "--file", bullets], {
    encoding: "utf8",
    cwd: root,
    env: pinnedEnv(home, { CLAUDE_PROJECT_DIR: root }),
  });
  return { code: r.status ?? -1, out: r.stdout ?? "", err: r.stderr ?? "" };
}

/** The same save, through the three writers: the CLI, the app function, the lib twin the script runs. */
function saveThreeWays(initial: string, bulletsText: string) {
  const results: Record<string, string> = {};
  for (const writer of ["cli", "app", "twin"] as const) {
    writeTask(initial);
    if (writer === "cli") {
      const r = cli(bulletsText);
      expect(r.code, r.err).toBe(0);
      expect(r.out).toContain(`Maestro tasks: Post-Mortem appended to ${TASK}`);
    } else if (writer === "app") {
      expect(appendPostMortem(root, TASK, bulletsText)).toBe(true);
    } else {
      expect(twin.appendPostMortem(root, TASK, bulletsText)).toBe(true);
    }
    results[writer] = readTask();
  }
  return results;
}

describe("save: the heading is written once, with or without it in the bullets (464)", () => {
  it("first save: bullets with or without the heading give the same file, with one heading", () => {
    const noHeading = saveThreeWays(HEAD, ONE);
    const withHeading = saveThreeWays(HEAD, WITH_HEADING);
    for (const [label, got] of [
      ["no heading", noHeading],
      ["with heading", withHeading],
    ] as const) {
      expect(got.cli, label).toBe(got.app);
      expect(got.twin, label).toBe(got.app);
    }
    expect(withHeading.app).toBe(noHeading.app);
    expect(headingLines(withHeading.app)).toBe(1);
    expect(withHeading.app).toContain("## Post-Mortem\n\n- **Problem:** slow\n  **Fix:** none\n");
  });

  it("later save: bullets with or without the heading give the same file, and the section keeps one heading", () => {
    const noHeading = saveThreeWays(EXISTING, ONE);
    const withHeading = saveThreeWays(EXISTING, WITH_HEADING);
    expect(withHeading.app).toBe(noHeading.app);
    expect(withHeading.cli).toBe(withHeading.app);
    expect(withHeading.twin).toBe(withHeading.app);
    expect(headingLines(withHeading.app)).toBe(1);
    expect(withHeading.app).toMatch(/- \*\*Problem:\*\* earlier\n {2}\*\*Fix:\*\* none\n- \*\*Problem:\*\* slow/);
  });

  it("CRLF and BOM bullets, and bullets with the heading twice, also give one heading in every writer", () => {
    for (const bullets of [CRLF_HEADING, BOM_HEADING, DOUBLE_HEADING]) {
      const got = saveThreeWays(EXISTING, bullets);
      expect(got.cli, JSON.stringify(bullets)).toBe(got.app);
      expect(got.twin).toBe(got.app);
      expect(headingLines(got.app), JSON.stringify(bullets)).toBe(1);
      expect(got.app).toContain("- **Problem:** slow");
    }
  });

  it("a later save onto a file that already has doubled headings adds at the end of the whole section and keeps the old headings", () => {
    const got = saveThreeWays(THREE, ONE);
    expect(got.app).toBe(got.cli);
    expect(got.app).toBe(got.twin);
    expect(got.app).toMatch(/- \*\*Problem:\*\* old three\n {2}\*\*Fix:\*\* none\n- \*\*Problem:\*\* slow\n/);
    expect(headingLines(got.app)).toBe(3);
  });
});

describe("refused: bullets with nothing but the heading, or nothing at all (464)", () => {
  const REFUSED = [
    "",
    "   \n\n",
    "## Post-Mortem\n",
    "## Post-Mortem\n\n\n",
    "## Post-Mortem",
    "\uFEFF## Post-Mortem\r\n",
    "## Post-Mortem\r\n## Post-Mortem\r\n",
  ];

  it("the app and the lib twin throw with the message, and the task file is byte-identical", () => {
    for (const text of REFUSED) {
      writeTask(EXISTING);
      expect(() => appendPostMortem(root, TASK, text), JSON.stringify(text)).toThrow(/no problem to record/);
      expect(readTask(), JSON.stringify(text)).toBe(EXISTING);
      expect(() => twin.appendPostMortem(root, TASK, text), JSON.stringify(text)).toThrow(/no problem to record/);
      expect(readTask()).toBe(EXISTING);
    }
  });

  it("the CLI exits 1 with the message and writes nothing, for every refused text", () => {
    for (const text of REFUSED) {
      writeTask(HEAD);
      const r = cli(text);
      expect(r.code, JSON.stringify(text)).toBe(1);
      expect(r.err, JSON.stringify(text)).toContain(
        "maestro-task-status: no problem to record: the text is empty or holds only the ## Post-Mortem heading"
      );
      expect(readTask(), JSON.stringify(text)).toBe(HEAD);
    }
  });

  it("an empty bullets file for a task that does not exist still reports `no task file` first", () => {
    writeTask(HEAD);
    expect(appendPostMortem(root, "999-missing.md", "")).toBe(false);
    const r = cli("", "999-missing.md");
    expect(r.code).toBe(1);
    expect(r.err).toContain("maestro-task-status: no task file 999-missing.md");
    expect(r.err).not.toContain("no problem to record");
  });

  it("a text with one problem and a heading after it is not refused (the heading is only stripped at the top)", () => {
    writeTask(HEAD);
    expect(cli(`${ONE}\n## Post-Mortem\n`).code).toBe(0);
  });
});

describe("readers: the section keeps every problem, repeated heading lines left out (464)", () => {
  const cases: Array<[string, string, string[]]> = [
    ["adjacent headings", ADJACENT, ["first problem", "second problem"]],
    ["old bullets between two headings", BETWEEN, ["old problem", "new problem"]],
    ["three headings: old, new, old", THREE, ["old one", "new one", "old three"]],
  ];

  for (const [name, content, problems] of cases) {
    it(`${name}: extractPostMortemSection returns one heading and every problem, Fix indentation kept`, () => {
      const section = extractPostMortemSection(content)!;
      expect(section).not.toBeNull();
      expect(headingLines(section)).toBe(1);
      for (const p of problems) expect(section).toContain(`- **Problem:** ${p}\n  **Fix:** none`);
      expect(section.startsWith("## Post-Mortem\n\n- **Problem:**")).toBe(true);
    });

    it(`${name}: the lib twin the scripts run returns the same section`, () => {
      expect(twin.extractPostMortemSection(content)).toBe(extractPostMortemSection(content));
    });
  }

  it("adjacent headings come back as exactly one section with both problems", () => {
    expect(extractPostMortemSection(ADJACENT)).toBe(
      "## Post-Mortem\n\n- **Problem:** first problem\n  **Fix:** none\n\n- **Problem:** second problem\n  **Fix:** none"
    );
  });

  it("a different `## ` heading after the section still ends it", () => {
    const section = extractPostMortemSection(THREE_THEN_OTHER)!;
    expect(section).not.toContain("not a problem");
    expect(section).not.toContain("## Notes");
    expect(twin.extractPostMortemSection(THREE_THEN_OTHER)).toBe(section);
  });

  it("a file without a Post-Mortem section gives null in both twins", () => {
    expect(extractPostMortemSection(HEAD)).toBeNull();
    expect(twin.extractPostMortemSection(HEAD)).toBeNull();
  });

  it("the three shapes read back as one section after a later save, old and new problems together", () => {
    writeTask(BETWEEN);
    expect(appendPostMortem(root, TASK, "- **Problem:** newest\n  **Fix:** none\n")).toBe(true);
    const section = extractPostMortemSection(readTask())!;
    for (const p of ["old problem", "new problem", "newest"]) expect(section).toContain(p);
    expect(headingLines(section)).toBe(1);
  });

  it("sectionOf is unchanged for Blocked by: a repeated `## Blocked by` heading still ends the first one", () => {
    const content = "# T\n\n## Blocked by\n\n- `001-a.md`\n\n## Blocked by\n\n- `002-b.md`\n";
    expect(parseBlockedBy(content)).toEqual(["001-a.md"]);
  });
});

describe("deleted task: the log holds every problem of a repeated-heading section (464)", () => {
  it("deleteTask appends every problem of THREE_THEN_OTHER and not the section after it", () => {
    writeTask(THREE_THEN_OTHER);
    deleteTask(root, TASK);
    expect(fs.existsSync(taskPath())).toBe(false);
    const log = fs.readFileSync(path.join(root, ".claude", "postmortems.log"), "utf8");
    expect(log).toContain("(464-x.md)");
    for (const p of ["old one", "new one", "old three"]) expect(log).toContain(`- **Problem:** ${p}\n  **Fix:** none`);
    expect(log).not.toContain("not a problem");
    expect(headingLines(log)).toBe(0);
  });
});

describe("the post-mortem context hook: the active task's section (464)", () => {
  const hook = (payload: object) =>
    runScript([path.join(PLUGIN_SCRIPTS, "maestro-post-mortem-context.js")], {
      encoding: "utf8",
      input: JSON.stringify(payload),
      env: pinnedEnv(home, { CLAUDE_PROJECT_DIR: root }),
      cwd: root,
    });

  it("injects every problem of a repeated-heading section, one heading, and not the section after it", () => {
    writeTask(THREE_THEN_OTHER);
    const sessionDir = path.join(root, ".claude", "maestro_sessions", SID);
    fs.mkdirSync(sessionDir, { recursive: true });
    fs.writeFileSync(path.join(sessionDir, "session.json"), JSON.stringify({ active_task: TASK }));
    const r = hook({
      hook_event_name: "PreToolUse",
      tool_name: "Skill",
      tool_input: { skill: "maestro-post-mortem" },
      session_id: SID,
      cwd: root,
    });
    expect(r.status, r.stderr).toBe(0);
    const ctx = JSON.parse(r.stdout).hookSpecificOutput.additionalContext as string;
    // The hook's own start line proves the section was found (not a silent pass).
    expect(ctx).toContain("Known problems from the active task's (464-x.md) Post-Mortem section");
    for (const p of ["old one", "new one", "old three"]) expect(ctx).toContain(p);
    expect(ctx).not.toContain("not a problem");
    expect(headingLines(ctx)).toBe(1);
  });
});

describe("the team meeting brief: every open task's section, repeated headings left out (464)", () => {
  const CFG: MaestroConfigV3 = {
    version: 3,
    agents_available: ["backend", "frontend"],
    skills_available: ["expressjs", "react"],
    workflow_instances: [
      { name: "backend", agent: "backend", loaded_skills: ["expressjs"], referenced_skills: [] },
      { name: "frontend", agent: "frontend", loaded_skills: ["react"], referenced_skills: [] },
    ],
    workflows: [
      {
        name: "build",
        nodes: [
          { id: "backend", type: "agent", instance: "backend", position: { x: 0, y: 100 } },
          { id: "frontend", type: "agent", instance: "frontend", position: { x: 0, y: 220 } },
        ],
        edges: [
          { from: "main-session", to: "backend", kind: "success", sourceHandle: "bottom", targetHandle: "top" },
          { from: "backend", to: "frontend", kind: "success", sourceHandle: "bottom", targetHandle: "top" },
        ],
      },
    ],
    rules: [],
  } as unknown as MaestroConfigV3;
  const SESSION = "sess-464-brief";

  it("brief.md holds every problem of THREE_THEN_OTHER with one heading, and not the section after it", async () => {
    const project = await fromTemplate("project-464", path.join(tmp, "tm", "p"), async (r) => {
      execFileSync("git", ["init", "-q"], { cwd: r, stdio: "ignore" });
      writeConfig(r, CFG);
      await installRuntime(
        r,
        PLUGIN_ROOT,
        path.join(path.dirname(r), "report-defaults.sqlite"),
        path.join(path.dirname(r), "project-tags.sqlite"),
        path.join(path.dirname(r), "handoff-defaults.sqlite")
      );
      // The handoff table must match maestro.json before a meeting starts (as in team-meeting-dry-run).
      const rendered = runScript([path.join(r, ".claude", "scripts", "maestro-render-orchestrator.cjs"), r], {
        encoding: "utf8",
        env: pinnedEnv(home, { CLAUDE_PROJECT_DIR: r, CLAUDE_CODE_SESSION_ID: SESSION }),
      });
      expect(rendered.status, rendered.stderr).toBe(0);
    });
    const proj = path.join(tmp, "tm", "work");
    fs.cpSync(project, proj, { recursive: true });
    fs.mkdirSync(path.join(proj, ".claude", "maestro-tasks"), { recursive: true });
    fs.writeFileSync(path.join(proj, ".claude", "maestro-tasks", TASK), THREE_THEN_OTHER);
    const env = pinnedEnv(home, { CLAUDE_PROJECT_DIR: proj, CLAUDE_CODE_SESSION_ID: SESSION });
    const tm = (...args: string[]) => {
      const r = runScript([path.join(PLUGIN_SCRIPTS, "maestro-team-meeting.cjs"), ...args, proj], {
        encoding: "utf8",
        env,
      });
      return { code: r.status ?? -1, out: JSON.parse(r.stdout || "{}") as Record<string, any>, err: r.stderr };
    };
    const start = tm("start", "--mode", "review");
    expect(start.code, JSON.stringify(start.out) + start.err).toBe(0);
    const brief = tm("brief");
    expect(brief.code, brief.err).toBe(0);
    const text = fs.readFileSync(brief.out.brief, "utf8");
    // The brief's own line for the task proves the section reached it.
    expect(text).toContain("From `.claude/maestro-tasks/464-x.md`:");
    for (const p of ["old one", "new one", "old three"]) expect(text).toContain(`- **Problem:** ${p}\n  **Fix:** none`);
    expect(text).not.toContain("not a problem");
    // The brief's task entry is the section's body: its heading is left out, so no repeated line remains.
    const fromTask = text.slice(text.indexOf("From `.claude/maestro-tasks/464-x.md`:")).split("\n\n### ")[0];
    expect(headingLines(fromTask)).toBe(0);
    expect(fromTask).toContain("- **Problem:** old one\n  **Fix:** none");
  });
});

describe("the runtime Step 5 example and the team meeting's last step (464)", () => {
  it("the Step 5 text names the heading as added by the command and the example has no heading line", () => {
    const part = renderRuntime("post-mortem", false);
    expect(part).toContain("which adds the `## Post-Mortem` heading");
    expect(part.split("\n").filter((l) => l === "## Post-Mortem")).toEqual([]);
    expect(part).toContain("- **Problem:** <what went wrong>");
  });

  it("the team meeting's last step runs /maestro-update after a maestro.json change, as apply-kinds.md says", () => {
    const skill = fs.readFileSync(path.join(PLUGIN_ROOT, "skills", "maestro-team-meeting", "SKILL.md"), "utf8");
    const applyKinds = fs.readFileSync(
      path.join(PLUGIN_ROOT, "skills", "maestro-team-meeting", "references", "apply-kinds.md"),
      "utf8"
    );
    const step = skill.slice(skill.indexOf("12. **Finish.**"), skill.indexOf("## Focus: context and flow"));
    expect(step).toContain(
      "Run `/maestro-update` after any change to `.claude/maestro.json`, or when an agent, skill or workflow changed."
    );
    const after = applyKinds.slice(applyKinds.indexOf("## After the change")).replace(/\s+/g, " ");
    expect(after).toContain(
      "Run `/maestro-update` after a hand edit of `.claude/maestro.json`, or when an agent, skill or workflow changed."
    );
    expect(after).toContain("In a team meeting its last step does this, once.");
  });
});
