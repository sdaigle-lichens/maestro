// `460`: the fix-placement guide is the one place that orders where a fix goes. Its callers (post-mortem
// explore-fixes, manager post-mortem review, team meeting, update-workflow, create-workflow) point to it and
// do not copy the order; links resolve; the past-fix search runs as written; the team meeting says how a
// replacement is shown and applied; the post-mortem skill's task-file branch; an epic worker's post-mortem
// never reads the guide; the injected start text and the approval rules are unchanged. Reads the shipped
// files, and runs only the guide's two grep commands (in a temp folder and in a temp fixture project).

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { findUpPluginRoot } from "../../src/core/install.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = findUpPluginRoot(here)!;
const SKILLS = path.join(PLUGIN_ROOT, "skills");
const PM = path.join(SKILLS, "maestro-post-mortem");
const GUIDE = path.join(PM, "references", "fix-placement.md");
const CALLERS: Record<string, string> = {
  "explore-fixes": path.join(PM, "references", "explore-fixes.md"),
  "post-mortem-review": path.join(SKILLS, "maestro-manager", "references", "post-mortem-review.md"),
  "team-meeting": path.join(SKILLS, "maestro-team-meeting", "SKILL.md"),
  "update-workflow": path.join(SKILLS, "update-workflow", "SKILL.md"),
  "create-workflow": path.join(SKILLS, "create-workflow", "SKILL.md"),
};

const read = (f: string) => fs.readFileSync(f, "utf8");
const norm = (s: string) => s.replace(/\s+/g, " ");

/** Text of one `## ` section of a markdown file, from its heading line up to the next `## ` heading. */
function section(md: string, heading: string): string {
  const lines = md.split("\n");
  const start = lines.findIndex((l) => l === heading);
  if (start < 0) return "";
  const rest = lines.slice(start + 1);
  const next = rest.findIndex((l) => l.startsWith("## "));
  return norm((next < 0 ? rest : rest.slice(0, next)).join("\n"));
}

/** Relative link targets of a markdown body (no scheme, no pure anchor). */
function relativeLinks(md: string): string[] {
  const out: string[] = [];
  for (const m of md.matchAll(/\]\(([^)\s]+)\)/g)) {
    const t = m[1].split("#")[0];
    if (t && !/^[a-z]+:/i.test(t)) out.push(t);
  }
  return out;
}

const guideRaw = read(GUIDE);
const guide = norm(guideRaw);

describe("fix-placement guide (460): one file holds the order", () => {
  it("the guide has the six sections in order: start, past fixes, places, justification, traps, how to change", () => {
    const heads = guideRaw.split("\n").filter((l) => l.startsWith("## "));
    expect(heads).toEqual([
      "## 1. Start from the failure",
      "## 2. Look for past fixes",
      "## 3. Take the first place that works",
      "## 4. Justify it in one line",
      "## 5. Traps",
      "## 6. How to make the change",
    ]);
  });

  it("the starting question is asked first and names the agent, the step and the text it had", () => {
    expect(guide).toMatch(
      /which agent or session needed to know what, at which step, and did it already have that text\?/
    );
  });

  it("section 3 lists the eight places in the required order", () => {
    const s = section(guideRaw, "## 3. Take the first place that works");
    const names = [...s.matchAll(/(\d)\. \*\*(.+?)\*\*/g)].map((m) => `${m[1]}:${m[2]}`);
    expect(names).toEqual([
      "1:Nothing.",
      "2:A check that runs by itself, or a project command:",
      "3:One hand-off or report template.",
      "4:A skill loaded on demand.",
      "5:A skill always loaded for one agent, or that agent's prompt.",
      "6:A rule limited to a folder.",
      "7:A workflow step or route.",
      "8:A rule or orchestrator text loaded everywhere.",
    ]);
    expect(guide).toMatch(/editing an existing line comes before adding one/);
    expect(guide).toMatch(
      /A workflow change comes earlier only when a step is missing, steps are in the wrong order, or a failure goes to the wrong agent\./
    );
  });

  it("the lead sentence says the first place that fits, not the one that would have prevented the failure", () => {
    expect(guide).toMatch(/stop at the first place that fits\./);
    expect(guide).not.toMatch(/would have prevented/);
  });

  it("place 1 (nothing) covers a later step that caught the problem at normal cost, and needs evidence before an extra instruction", () => {
    const s = section(guideRaw, "## 3. Take the first place that works");
    const place1 = s.slice(s.indexOf("1. **Nothing.**"), s.indexOf("2. **A check"));
    expect(place1).toMatch(/a later step caught it at normal cost/);
    // Round three: "already covers" means the next case of this kind; a test of only the bug just fixed does not count.
    expect(place1).toMatch(/already covers the next case of this kind/);
    expect(place1).toMatch(/a test of only the bug just fixed does not/);
    expect(place1).toMatch(/An extra instruction needs evidence that the problem repeats or gets through\./);
  });

  it("place 2 says a check must catch the next case of its kind, and a command is the place only when the agent had no working means", () => {
    const s = section(guideRaw, "## 3. Take the first place that works");
    const place2 = s.slice(s.indexOf("2. **A check"), s.indexOf("3. **One hand-off"));
    expect(place2).toMatch(/must catch the next case of this kind, not only the bug just fixed/);
    expect(place2).toMatch(/A command is the place when an agent had no tool or no working way to do something/);
    expect(place2).toMatch(/asking for the result in a template does not give it the means\./);
  });

  it("the closing paragraph of section 3 lets a command go with one line where the agent must use it or report its result", () => {
    const s = section(guideRaw, "## 3. Take the first place that works");
    expect(s).toMatch(
      /A fix can need two places when each does a different job: a command may need one line where the agent must use it or report its result\./
    );
  });

  it("section 4 holds the one-line justification with all five parts", () => {
    const s = section(guideRaw, "## 4. Justify it in one line");
    for (const part of ["**Place:**", "**Read by:**", "**Adds:**", "**Reach:**", "**Runner-up:**"]) {
      expect(s).toContain(part);
    }
    expect(s).toMatch(/If you cannot fill in every part, do not show the proposal\./);
  });

  it("section 5 holds the four traps", () => {
    const s = section(guideRaw, "## 5. Traps");
    expect(s).toMatch(/copied into the project no longer follows the plugin's version/);
    expect(s).toMatch(/A plugin agent must be forked into the project before it can be edited\./);
    expect(s).toMatch(/A task worktree sees only committed changes/);
    expect(s).toMatch(/A general defect of Maestro is reported to its maintainers, not patched/);
  });

  it("the guide points to the team meeting's change-kind table and adds only command and test or lint-rule text", () => {
    const s = section(guideRaw, "## 6. How to make the change");
    expect(s).toContain("../../maestro-team-meeting/references/apply-kinds.md");
    expect(s).toMatch(/\*\*Command:\*\*/);
    expect(s).toMatch(/\*\*Test or lint rule:\*\*/);
  });

  it("the guide names no path of this repository", () => {
    expect(guideRaw).not.toMatch(
      /apps\/|packages\/|plugins\/maestro|scripts\/lib|\.claude\/skills\/|\.claude\/rules\//
    );
  });

  it("the guide holds the two grep commands of section 2", () => {
    const cmds = guideRaw.split("\n").filter((l) => /^grep -rsE/.test(l));
    expect(cmds).toHaveLength(2);
  });
});

describe("fix-placement guide (460): callers point to it and do not copy the order", () => {
  for (const [name, file] of Object.entries(CALLERS)) {
    it(`${name} points to fix-placement.md`, () => {
      expect(read(file)).toContain("fix-placement.md");
    });

    it(`${name} holds no second copy of the eight places`, () => {
      const body = norm(read(file));
      for (const place of [
        "A check that runs by itself",
        "One hand-off or report template",
        "A skill loaded on demand",
        "A skill always loaded for one agent",
        "A rule limited to a folder",
        "A rule or orchestrator text loaded everywhere",
        "tighten a subagent's prompt",
      ]) {
        expect(body, place).not.toContain(place);
      }
    });
  }

  it("the post-mortem skill's SKILL.md links explore-fixes only, and the pointer to the guide is in explore-fixes", () => {
    const body = read(path.join(PM, "SKILL.md"));
    expect(body).not.toContain("fix-placement.md");
    expect(read(CALLERS["explore-fixes"])).toContain("fix-placement.md");
  });

  it("every relative link in the guide and the five callers resolves to a file that ships", () => {
    const files = [GUIDE, ...Object.values(CALLERS)];
    for (const f of files) {
      for (const link of relativeLinks(read(f))) {
        expect(fs.existsSync(path.resolve(path.dirname(f), link)), `${link} in ${f}`).toBe(true);
      }
    }
  });
});

describe("update-workflow and create-workflow (460): the problem branch", () => {
  for (const [name, file, next] of [
    ["update-workflow", CALLERS["update-workflow"], "4. **Write the new spec"],
    ["create-workflow", CALLERS["create-workflow"], "3. **Write the spec"],
  ] as const) {
    it(`${name} opens the guide only for a described problem, never for a Concrete request`, () => {
      const body = read(file);
      const at = body.indexOf("**A problem, not a change**");
      expect(at).toBeGreaterThan(0);
      const bullet = norm(body.slice(at, body.indexOf(next, at)));
      expect(bullet).toMatch(/Read \[fix-placement\.md\]/);
      expect(bullet).toMatch(/Never open it for a Concrete\s+request\./);
      expect(bullet).toMatch(/a workflow change/);
    });

    it(`${name}: the problem branch sits after the Vague branch and before the next step`, () => {
      const body = read(file);
      const vague = body.indexOf("Vague");
      const problem = body.indexOf("**A problem, not a change**");
      const step = body.indexOf(next);
      expect(vague).toBeGreaterThan(0);
      expect(problem).toBeGreaterThan(vague);
      expect(step).toBeGreaterThan(problem);
    });
  }
});

describe("team meeting (460): a replacement is shown and applied, never as well", () => {
  const tm = norm(read(CALLERS["team-meeting"]));

  it("step 7 checks each row against the guide and shows the replacement beside it", () => {
    expect(tm).toMatch(/First check each `approval` and `auto` row against \[fix-placement\.md\]/);
    expect(tm).toMatch(/show that replacement beside the row, with the one-line justification it asks for/);
  });

  it("a replacement the user takes is applied instead of its row, never as well", () => {
    expect(tm).toMatch(/\*\*A replacement the user takes is applied instead of its row, never as well\.\*\*/);
    expect(tm).toMatch(/An original `auto`\s+id goes in step 9's `--skip`/);
    expect(tm).toMatch(/an original `approval` id stays out of step 11's `--approved`/);
    expect(tm).toMatch(/On a target in conflict, leave out every row of that target/);
  });

  it("approve all means the original rows, and a replacement is taken only when the user names it", () => {
    expect(tm).toMatch(/A replacement is taken only when the user names\s+it; "approve all" means the original rows\./);
  });

  it("the moderator applies a replacement by hand in step 11, after the meeting has ended", () => {
    expect(tm).toMatch(/You apply the replacement by hand in step 11, after the meeting has ended\./);
    expect(tm).toMatch(/\*\*Replacements taken in step 7\*\*: apply these yourself too/);
  });

  it("step 9 leaves a vetoed or replaced row out of the skipped follow-up", () => {
    expect(tm).toMatch(/except one the\s+user vetoed or replaced in step 7: that one is settled\./);
  });

  it("the auto rows keep the veto: the batch still shows them so the user can veto one", () => {
    expect(tm).toMatch(/the `auto` rows so the user can veto one/);
  });
});

describe("post-mortem skill (460): the task-file branch and the epic worker", () => {
  const PMSKILL = read(path.join(PM, "SKILL.md"));
  const pm = norm(PMSKILL);

  it("a request to review problems already written in a task file skips steps 1 to 4 and reads the Post-Mortem section", () => {
    expect(pm).toMatch(/\*\*Problems already written in a task file\.\*\*/);
    expect(pm).toMatch(/skip steps 1 to 4: no digest and no session log are needed/);
    expect(pm).toMatch(/Read the section of that file that lists them \(normally `## Post-Mortem`\)/);
    expect(pm).toMatch(/go to step 5\./);
  });

  it("the branch comes before step 1 in the workflow", () => {
    expect(pm.indexOf("Problems already written in a task file")).toBeLessThan(
      pm.indexOf("1. **Check for prior art.**")
    );
  });

  it("the epic worker section never links or names the guide", () => {
    const inside = section(PMSKILL, "## Inside an epic");
    expect(inside).not.toContain("fix-placement");
    // The worker's section says the reference belongs to the manager's review, after the user picks.
    expect(inside).toMatch(/Step 5 \(`references\/explore-fixes\.md`\) therefore belongs to the manager's review/);
  });

  it("the guide says an epic worker recording its post-mortem never reads it", () => {
    expect(guide).toMatch(/An epic worker recording its post-mortem never reads it\./);
  });

  it("the injected start text is produced by the hook script, which names no guide", () => {
    const script = read(path.join(PLUGIN_ROOT, "scripts", "maestro-post-mortem-context.js"));
    expect(script).not.toContain("fix-placement");
    expect(script).toContain('const SKILL = "maestro-post-mortem";');
  });
});

describe("approval rules (460): unchanged", () => {
  it("post-mortem review still applies only what the user chose", () => {
    const body = norm(read(CALLERS["post-mortem-review"]));
    expect(body).toMatch(/Act only on what was chosen\./);
    expect(body).toMatch(/Never change a skill, rule or setting for an item the user has not chosen to fix\./);
    expect(body).toMatch(/Ask the user which decision each group gets\./);
  });

  it("the team meeting still asks once with approve all, approve some, or reject all", () => {
    const tm = norm(read(CALLERS["team-meeting"]));
    expect(tm).toMatch(
      /Ask once with `AskUserQuestion`: approve all, approve some \(the user names ids\), or reject all\./
    );
  });
});

describe("past-fix search (460): runs as written", () => {
  const cmds = guideRaw.split("\n").filter((l) => /^grep -rsE/.test(l));
  // Both commands end in `|| true`, so each exits 0 even with no match.
  const run = (cwd: string, cmd: string) => {
    try {
      const out = execFileSync("/bin/sh", ["-c", cmd], { cwd, encoding: "utf8" });
      return { out, code: 0 };
    } catch (e) {
      const err = e as { stdout?: string; status?: number };
      return { out: err.stdout ?? "", code: err.status ?? 1 };
    }
  };

  let empty: string;
  let fixture: string;
  beforeAll(() => {
    empty = fs.mkdtempSync(path.join(os.tmpdir(), "fix-placement-empty-"));
    fixture = fs.mkdtempSync(path.join(os.tmpdir(), "fix-placement-fixture-"));
    const tasks = path.join(fixture, ".claude", "maestro-tasks");
    fs.mkdirSync(path.join(tasks, ".stamps"), { recursive: true });
    fs.mkdirSync(path.join(fixture, ".claude", "epics", "e1"), { recursive: true });
    fs.mkdirSync(path.join(fixture, ".claude", "managed-tasks", "9"), { recursive: true });
    fs.writeFileSync(
      path.join(tasks, "456-x.md"),
      "# Task\n\n## Post-Mortem\n\n- **Problem:** dup keys.\n  **Fix:** .claude/handoffs/frontend/test.md: check added.\n- **Problem:** other.\n  **Fix:** none.\n- **Problem:** third.\n  **Fix:** none needed. Left alone.\n"
    );
    fs.writeFileSync(path.join(tasks, ".stamps", "456-x.md"), "  **Fix:** duplicate copy that must not appear.\n");
    fs.writeFileSync(path.join(fixture, ".claude", "postmortems.log"), "  **Fix:** logged fix from a deleted task.\n");
    fs.writeFileSync(
      path.join(fixture, ".claude", "epics", "e1", "post-mortem.json"),
      JSON.stringify(
        {
          items: [
            {
              id: "p001",
              description: "wrapped with topic",
              topic: "t",
              status: "fix",
              decision_note: "a.md: changed",
            },
            { id: "p002", description: "no topic here", status: "task", decision_note: "ticket 123" },
            { id: "p003", description: "still open", status: "unreviewed" },
          ],
        },
        null,
        2
      )
    );
    fs.writeFileSync(
      path.join(fixture, ".claude", "managed-tasks", "9", "post-mortem-archive.json"),
      JSON.stringify(
        {
          items: [{ id: "p010", description: "archived", status: "fix", decision_note: "b.md: changed" }],
        },
        null,
        2
      ) // pretty-printed as the writer does: the search matches `"status": "fix"` with its space
    );
  });
  afterAll(() => {
    fs.rmSync(empty, { recursive: true, force: true });
    fs.rmSync(fixture, { recursive: true, force: true });
  });

  it("in an empty folder both commands print nothing and exit 0", () => {
    for (const c of cmds) {
      const r = run(empty, c);
      expect(r.out).toBe("");
      expect(r.code).toBe(0);
    }
  });

  it("in a project with fixes, the Fix line of a Post-Mortem is found, 'none' is skipped, the .stamps copy is skipped", () => {
    const r = run(fixture, cmds[0]);
    expect(r.code).toBe(0);
    expect(r.out).toContain("456-x.md");
    expect(r.out).toContain("check added.");
    expect(r.out).toContain("none needed");
    expect(r.out).not.toContain("duplicate copy");
    expect(r.out).toContain("logged fix from a deleted task.");
    expect(r.out).not.toMatch(/\*\*Fix:\*\* none\.?\s*$/m);
  });

  it("the epic and archive search prints status and decision note, and leaves out unreviewed items", () => {
    const r = run(fixture, cmds[1]);
    expect(r.code).toBe(0);
    expect(r.out).toContain('"status": "fix"');
    expect(r.out).toContain('"status": "task"');
    expect(r.out).toContain('"decision_note": "a.md: changed"');
    expect(r.out).toContain('"decision_note": "b.md: changed"');
    expect(r.out).not.toContain("still open");
    expect(r.out).toContain('"description": "wrapped with topic"');
  });
});

describe("apply-kinds and guide section 6 (460, round 4): the places outside the table", () => {
  const APPLY = path.join(SKILLS, "maestro-team-meeting", "references", "apply-kinds.md");
  const SCHEMA = path.join(SKILLS, "maestro-team-meeting", "references", "proposal-schema.md");
  const applyRaw = read(APPLY);
  const TABLE_ROWS = 16; // the `main` rows of the change-kind table, unchanged by this task

  it("guide section 6 points to the part of apply-kinds.md below the table", () => {
    const s = section(guideRaw, "## 6. How to make the change");
    expect(s).toMatch(
      /Below the table it covers a new rule, orchestrator text, and when to run `\/maestro-update` afterwards/
    );
    expect(s).toMatch(/read that part too/);
    expect(s.indexOf("Below the table")).toBeGreaterThan(s.indexOf("apply-kinds.md"));
  });

  it("the part below the table has a heading after the table, and it holds the new places", () => {
    const lines = applyRaw.split("\n");
    const head = lines.findIndex((l) => l === "## Places with no proposal kind");
    const lastRow = lines.reduce((acc, l, i) => (/^\| `/.test(l) ? i : acc), -1);
    expect(head).toBeGreaterThan(lastRow);
    expect(lastRow).toBeGreaterThan(0);
    const below = section(applyRaw, "## Places with no proposal kind");
    expect(below).toMatch(/\*\*New rule:\*\* write `\.claude\/rules\/<id>\.md`/);
    expect(below).toMatch(/For a rule limited to a folder, start the file with `paths:` frontmatter/);
    expect(below).toMatch(
      /\*\*Orchestrator text:\*\* edit `\.claude\/skills\/maestro\/SKILL\.md`, only outside the `Maestro:` marker pairs\./
    );
  });

  it("the part below the table tells the reader to run /maestro-update after a hand edit of maestro.json", () => {
    const after = section(applyRaw, "## After the change");
    expect(after).toMatch(/Run `\/maestro-update` after a hand edit of `\.claude\/maestro\.json`/);
  });

  it("the change-kind table keeps its rows and adds no row for the new places", () => {
    const rows = applyRaw.split("\n").filter((l) => /^\| `/.test(l));
    expect(rows).toHaveLength(TABLE_ROWS);
    const table = applyRaw.slice(
      applyRaw.indexOf("| kind | how |"),
      applyRaw.indexOf("## Places with no proposal kind")
    );
    expect(table).not.toMatch(/rule\.(create|new|add)\b/);
    expect(table).not.toMatch(/orchestrator/i);
  });

  it("the new places are not proposal kinds in proposal-schema.md", () => {
    const schema = read(SCHEMA);
    expect(schema).not.toMatch(/rule\.(create|new|add)\b/);
    expect(schema).not.toMatch(/orchestrator\.edit/);
  });
});

// `464`: the second search is shorter: no file path, each line cut at 250 characters, and the guide says
// how to open a full entry. The first search keeps its file names (covered above).
describe("past-fix search (464): shorter, no path, the full entry found by a few words", () => {
  const epicSearch = guideRaw.split("\n").filter((l) => /^grep -rsE/.test(l))[1];
  const LONG_TAIL = "finalmarker words close this long description";
  const LONG = `Élan reviewer note ${"padding words for length ".repeat(10)}${LONG_TAIL}`;
  let fixture: string;
  beforeAll(() => {
    fixture = fs.mkdtempSync(path.join(os.tmpdir(), "fix-placement-464-"));
    fs.mkdirSync(path.join(fixture, ".claude", "epics", "e2"), { recursive: true });
    fs.mkdirSync(path.join(fixture, ".claude", "managed-tasks", "7"), { recursive: true });
    fs.writeFileSync(
      path.join(fixture, ".claude", "epics", "e2", "post-mortem.json"),
      JSON.stringify(
        {
          items: [
            { id: "q1", description: LONG, status: "fix", decision_note: "c.md: changed the long one" },
            { id: "q2", description: "short task item", status: "task", decision_note: "ticket 999" },
            { id: "q3", description: "open item", status: "unreviewed" },
          ],
        },
        null,
        2
      )
    );
    fs.writeFileSync(
      path.join(fixture, ".claude", "managed-tasks", "7", "post-mortem-archive.json"),
      JSON.stringify(
        { items: [{ id: "q9", description: "archived fix", status: "fix", decision_note: "d.md: done" }] },
        null,
        2
      )
    );
  });
  afterAll(() => {
    fs.rmSync(fixture, { recursive: true, force: true });
  });

  const out = () => {
    try {
      return execFileSync("/bin/sh", ["-c", epicSearch], { cwd: fixture, encoding: "utf8" });
    } catch (e) {
      return (e as { stdout?: string }).stdout ?? "";
    }
  };

  it("the second search prints no file path", () => {
    const o = out();
    expect(o).not.toContain(".json");
    expect(o).not.toContain("epics/");
    expect(o).not.toContain("managed-tasks/");
    expect(o).toContain('"status": "fix"');
  });

  it("every item decided fix or task is found, and the unreviewed one is not", () => {
    const o = out();
    expect(o).toContain('"decision_note": "c.md: changed the long one"');
    expect(o).toContain('"decision_note": "ticket 999"');
    expect(o).toContain('"decision_note": "d.md: done"');
    expect(o).not.toContain("open item");
  });

  it("every line is at most 250 characters (cut counts characters or bytes, both within the limit)", () => {
    const lines = out()
      .split("\n")
      .filter((l) => l.length > 0);
    expect(lines.length).toBeGreaterThan(0);
    for (const line of lines) expect([...line].length, line).toBeLessThanOrEqual(250);
  });

  it("the long description line is cut, and a few of its words open the full entry in .claude/epics", () => {
    const o = out();
    const descLine = o.split("\n").find((l) => l.includes('"description": "Élan'));
    expect(descLine).toBeDefined();
    expect(descLine).not.toContain("finalmarker");
    const words = "finalmarker words close";
    const found = execFileSync("/bin/sh", ["-c", `grep -rs "${words}" .claude/epics .claude/managed-tasks || true`], {
      cwd: fixture,
      encoding: "utf8",
    });
    expect(found).toContain(path.join(".claude", "epics", "e2", "post-mortem.json"));
  });

  it("the guide tells the reader to search .claude/epics and .claude/managed-tasks for a few words of the description", () => {
    expect(guide).toMatch(
      /Any line of the second may be cut short: to read the full entry, search `\.claude\/epics` and `\.claude\/managed-tasks` for a few words of its description\./
    );
  });

  it("the first search is unchanged: it keeps its file names and its grep -rsE start", () => {
    const first = guideRaw.split("\n").filter((l) => /^grep -rsE/.test(l))[0];
    expect(first).toContain("grep -rsE --exclude-dir=.stamps");
    expect(first).not.toContain("cut -c");
  });
});
