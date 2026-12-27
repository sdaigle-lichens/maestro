// `193`: the contract the landing skill, the manager skill and the orchestrator template state in
// words. Reads the published text (it is the thing an agent follows), so a wording change that drops
// a rule fails here. Also pins the two install manifests to the same copied lib, and that no PR-merge
// listener was built. No mocks: these are the files as they ship.

import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(here, "../../../..");
const read = (rel: string) => fs.readFileSync(path.join(REPO, rel), "utf8");
// Markdown wraps sentences across lines; prose checks compare the words, not the line breaks.
const prose = (rel: string) => read(rel).replace(/\s+/g, " ");

const LANDING = "plugins/maestro/skills/land-the-task-with-pr/SKILL.md";
const SHARED = "plugins/maestro/skills/land-the-task/SKILL.md";
const MANAGER = "plugins/maestro/skills/maestro-manager/SKILL.md";
// 412: the PR-merged hand-back moved to the manager skill's references.
const MANAGER_PR = "plugins/maestro/skills/maestro-manager/references/pull-requests.md";
const MANAGER_MERGING = "plugins/maestro/skills/maestro-manager/references/merging.md";
const TEMPLATE = "plugins/maestro/templates/maestro/SKILL.md";
const LIB = "scripts/lib/maestro-skill-availability.cjs";

describe("land-the-task-with-pr: the contract as written", () => {
  const skill = prose(LANDING);

  it("is a skill named land-the-task-with-pr, and reuses land-the-task's steps 0 to 7 rather than copying them", () => {
    expect(read(LANDING)).toMatch(/^---\nname: land-the-task-with-pr\n/);
    expect(skill).toContain("land-the-task/SKILL.md");
    expect(skill).toContain("sections **0 to 7**");
    expect(skill).toContain("Do **not** run its step 9");
  });

  it("checks the PR skill and the base before anything is pushed, and names both stops", () => {
    expect(skill).toContain("pr-plan");
    expect(skill).toContain("PR-STOPPED (missing-skill)");
    expect(skill).toContain("PR-STOPPED (missing-base)");
    expect(skill).toContain("Push nothing");
    expect(skill).toContain("never fall back to `main` or `master`");
  });

  it("passes the default branch as base explicitly and never lets the PR skill pick its own", () => {
    expect(skill).toContain("base: <DEFAULT>");
    expect(skill).toContain("Never let it pick its own");
  });

  it("asks the push and the PR in this session only; a manager's approval record never covers them", () => {
    expect(skill).toContain("the user answers it **in this session**");
    expect(skill).toContain("A manager's approval record never covers it");
    expect(skill).toContain("do not run `approval-check`");
    expect(skill).toContain("`Push <BRANCH>, open a pull request");
  });

  it("hands a containerized worker the exact host commands instead of pushing", () => {
    expect(skill).toContain("(`MAESTRO_WORKER_RUNTIME` is `docker`)");
    expect(skill).toContain("never pushes. After the approval, do not invoke");
    expect(skill).toContain("cd '<WT>' && claude '/<PR_SKILL> base: <DEFAULT>'");
  });

  it("records pr-opened through land-result with the head and --commit-record", () => {
    expect(skill).toContain('land-result "<TASK>" pr-opened <url> --head <sha> --commit-record');
    expect(skill).toContain("`chore:` commit");
  });

  it("keeps the worktree and branch until mark-merged, and never removes them while the PR is open", () => {
    expect(skill).toContain("never removed while the PR is open");
    expect(skill).toContain("Never run `git worktree remove` or `git branch -d` for this task.");
  });

  it("records nothing about a merge itself and says nothing watches the PR", () => {
    expect(skill).toContain("**Nothing watches the PR.**");
  });
});

describe("no skill or template tells the user to discard, restore or check out status.json", () => {
  // A line that names status.json and an action on it counts as an instruction unless the same
  // line forbids it. The negated lines are the ones that say "never"; every other one is a finding.
  const ACTION =
    /\b(discard|discards|restore|restores|revert|checkout|check out|reset)\b|git (checkout|restore|reset)/i;
  const NEGATED = /\b(never|not|nobody|no one|don't|do not|must not|rather than|nothing)\b/i;

  it("no line in the PR skill, the shared steps, the manager or the template instructs it", () => {
    const offenders: string[] = [];
    for (const rel of [LANDING, SHARED, MANAGER, MANAGER_PR, MANAGER_MERGING, TEMPLATE]) {
      for (const line of read(rel).split("\n")) {
        if (/status\.json/.test(line) && ACTION.test(line) && !NEGATED.test(line)) offenders.push(`${rel}: ${line}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it("the negated guidance is present, so the check above is not passing on an empty file", () => {
    expect(prose(LANDING)).toMatch(
      /Nobody discards, restores or resolves `\.claude\/maestro-tasks\/status\.json` by hand/
    );
    expect(read(MANAGER)).toContain("Never tell anyone to discard or restore `.claude/maestro-tasks/status.json`");
  });
});

describe("the manager skill documents the PR-merged hand-back", () => {
  const manager = read(MANAGER_PR);

  it("has the PR section, the pull before mark-merged, and the squash case", () => {
    expect(manager).toContain("## A pull request was merged (`land-the-task-with-pr`)");
    expect(manager).toContain("ask them to pull the default branch");
    expect(manager).toContain('mark-merged "<NNN-filename.md>"');
    expect(manager).toContain('`mark-merged "<NNN-filename.md>" --merged-as <sha>`');
  });

  it("keeps the PR section apart from the merge paragraph (the rebase onto 209 stays mechanical)", () => {
    // 412: the two live in separate reference files; neither holds the other's section.
    const pr = manager.indexOf("## A pull request was merged");
    expect(pr).toBeGreaterThan(-1);
    expect(manager).not.toContain("## Merging a worker's task");
    const merging = read(MANAGER_MERGING);
    expect(merging).toContain("## Merging a worker's task");
    expect(merging).not.toContain("## A pull request was merged");
    expect(read(MANAGER)).toContain("| pull-requests.md |");
  });
});

describe("no PR-merge listener exists", () => {
  it("no script or app source watches a pull request for a merge", () => {
    const dirs = ["plugins/maestro/scripts", "apps/maestro/src/core", "apps/maestro/src/main"];
    const hits: string[] = [];
    const walk = (dir: string) => {
      for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, ent.name);
        if (ent.isDirectory()) walk(p);
        else if (/\.(cjs|js|ts)$/.test(ent.name)) {
          const text = fs.readFileSync(p, "utf8");
          if (/gh\s+pr\s+[^\n]*--watch|gh\s+pr\s+checks[^\n]*--watch/.test(text)) hits.push(p);
        }
      }
    };
    for (const d of dirs) walk(path.join(REPO, d));
    expect(hits).toEqual([]);
  });
});

describe("the two install manifests copy the availability lib pr-plan requires", () => {
  const line = `{ src: "${LIB.replace("scripts/", "scripts/")}", dest: ".claude/scripts/lib/maestro-skill-availability.cjs" }`;

  it("the app's STATIC_ASSETS lists it", () => {
    expect(read("apps/maestro/src/core/install.ts")).toContain(line);
  });

  it("the terminal installer's STATIC_ASSETS lists it", () => {
    expect(read("plugins/maestro/scripts/maestro-install.js")).toContain(line);
  });

  it("the plugin ships the built lib it copies", () => {
    expect(fs.existsSync(path.join(REPO, "plugins/maestro/scripts/lib/maestro-skill-availability.cjs"))).toBe(true);
  });

  it("the pr-plan command requires that lib by the name the manifest copies it under", () => {
    expect(read("plugins/maestro/scripts/maestro-task-status.cjs")).toContain("maestro-skill-availability.cjs");
  });
});
