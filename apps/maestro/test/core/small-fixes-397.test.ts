// Task 397: the manager makes a small fix itself. Pins the wording the acceptance criteria name: the
// exception and its pointers, the user-only list still asking, the failed-check rule, both merge-turn
// rules, and the bans that stand (no worker-branch edits, no diff review, no push). The skill text is
// read from disk and matched with whitespace normalised, so a rewrap does not break a rule.

import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(here, "../../../..");
const SKILL_DIR = path.join(REPO, "plugins/maestro/skills/maestro-manager");
const SKILL = path.join(SKILL_DIR, "SKILL.md");
const SMALL = path.join(SKILL_DIR, "references/small-fixes.md");
const POST_MORTEM = path.join(SKILL_DIR, "references/post-mortem-review.md");
// 452: the question section, with its implementation ban, moved to worker-question.md.
const QUESTION_REF = path.join(SKILL_DIR, "references/worker-question.md");
// 412: the procedures left the core; each section is read from the reference that now holds it.
const REPORTS = path.join(SKILL_DIR, "references/reports.md");
const MERGING = path.join(SKILL_DIR, "references/merging.md");
const REVIEW = path.join(SKILL_DIR, "references/manager-review.md");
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

const skillRaw = fs.readFileSync(SKILL, "utf8");
const skill = norm(skillRaw);
const small = norm(fs.readFileSync(SMALL, "utf8"));
const postMortem = norm(fs.readFileSync(POST_MORTEM, "utf8"));
const container = norm(fs.readFileSync(QUESTION_REF, "utf8"));
const smallSection = section(skillRaw, "## Small fixes");
const reportsRaw = fs.readFileSync(REPORTS, "utf8");
const reports = norm(reportsRaw);
const mergeTurn = section(
  fs.readFileSync(MERGING, "utf8"),
  "### The merge turn (Docker workers `288`, host workers `315`)"
);
const reviewRequests = section(fs.readFileSync(REVIEW, "utf8"), "## Manager review requests");
const postMortemSection = section(fs.readFileSync(POST_MORTEM, "utf8"), "## Post-mortem items");
const notDo = section(skillRaw, "## What you do not do");

describe("maestro-manager: small fixes (397) - the reference and its pointers", () => {
  it("the rules live in one reference file that exists", () => {
    expect(fs.existsSync(SMALL)).toBe(true);
    expect(small).toMatch(/^# Making a small fix yourself/);
  });

  it("SKILL.md has a Small fixes section placed before Post-mortem items and linking the file", () => {
    expect(smallSection).not.toBe("");
    // 412: the core keeps Small fixes; Post-mortem items moved to post-mortem-review.md, which the table names.
    expect(skillRaw).not.toContain("## Post-mortem items");
    expect(skillRaw).toContain("| post-mortem-review.md |");
    expect(postMortemSection).not.toBe("");
    expect(smallSection).toMatch(/\[references\/small-fixes\.md\]\(references\/small-fixes\.md\)/);
  });

  it("The loop step 3 points a small fix at the Small fixes section", () => {
    expect(reports).toMatch(/\*\*A small fix\*\* \(known cause, one obvious fix/);
    expect(reports).toMatch(/make it yourself, without a ticket and without asking the user \(\*\*Small fixes\*\*\)/);
    expect(section(skillRaw, "## The loop")).toMatch(/a small fix yourself \(\*\*Small fixes\*\*\)/);
  });

  it("the post-mortem review reference points to small-fixes.md in its intro and step 4", () => {
    expect(postMortem).toMatch(
      /you make it as soon as its item is recorded, without a review, as \[small-fixes\.md\]\(small-fixes\.md\) says/
    );
    expect(postMortem).toMatch(/follow \[small-fixes\.md\]\(small-fixes\.md\) when it is small/);
  });

  it("SKILL.md names the exception where it says the manager never implements a task", () => {
    expect(skill).toMatch(
      /You never implement a task; a small fix of your own \(\*\*Small fixes\*\*\) is the one exception\./
    );
  });

  it("the exception is named in the review, blocked-report and post-mortem passages", () => {
    expect(reviewRequests).toMatch(
      /The one exception is a small fix outside the worker's own change \(\*\*Small fixes\*\*\)/
    );
    expect(section(reportsRaw, "## A worker's blocked report")).toMatch(/\(\*\*Small fixes\*\* aside\)/);
    expect(postMortemSection).toMatch(/\*\*Small fixes\*\*/);
  });

  it("the post-mortem passages keep their waiting rules and name the exception", () => {
    expect(postMortemSection).toMatch(/without asking and without applying anything \(a small fix/);
    expect(postMortemSection).toMatch(/\*\*Review on request only\*\*: never unprompted, and never at a task's end/);
    expect(postMortemSection).toMatch(/The one exception is a small\s+fix, made as soon as its item is recorded/);
    expect(postMortemSection).toMatch(/every other item waits/);
    expect(reports).toMatch(
      /Fix the small ones yourself now \(\*\*Small fixes\*\*\); the others wait until the user asks/
    );
    expect(postMortem).toMatch(/Never review unprompted, and never at a task's end/);
    expect(postMortem).toMatch(
      /only after this choice \(only a small fix that is not on the user-only list goes ahead without it\)/
    );
  });

  it("the manager-review passage still forbids reading code or writing the implementation", () => {
    expect(reviewRequests).toMatch(
      /you \*\*never read code or diffs and never write or correct the implementation\*\*/
    );
  });

  it("the single-line note names the change and the commit, and the post-mortem decision is fix", () => {
    expect(small).toMatch(/\*\*One line to the user\*\*, naming the change and the commit/);
    expect(small).toMatch(/recorded as `fix`, with the commit in its note/);
    // 460: the note names the changed file first, the commit last.
    expect(small).toMatch(
      /post-mortem-decide <slug> fix <id>\.\.\. --note "<changed file>: <what changed> \(<commit>\)"/
    );
    expect(small).toMatch(/recorded as `task`, with the ticket in its note/);
    expect(small).toMatch(/\*\*`EPIC\.md`\*\* only when the fix affects later tickets \(a lone-task scope has none\)/);
  });
});

describe("maestro-manager: small fixes (397) - the user-only list still asks", () => {
  it("SKILL.md keeps the user-only list asking, and guard or approval code a ticket", () => {
    expect(smallSection).toMatch(
      /The \*\*user-only list\*\* \(\*\*Rules that never bend\*\*\) still asks the user first, and guard or approval code is always a ticket/
    );
  });

  it("the table row keeps agents, skills, workflows, rules and settings on the user-only list", () => {
    expect(small).toMatch(
      /Anything on the \*\*user-only list\*\* \(\*\*Rules that never bend\*\*\), a change to agents, skills, workflows, rules or settings included \| Ask the user first\./
    );
  });

  it("a yes from the user does not turn guard or approval code into a direct fix", () => {
    expect(small).toMatch(/\| Not small, or any guard or approval code \(also after a yes from the user\) \| A ticket/);
  });

  it("the user-only list still wins over the manager's own decisions in Rules that never bend", () => {
    expect(skill).toMatch(/This is the \*\*user-only list\*\*: it always wins/);
  });

  it("a post-mortem item on the user-only list waits and is not raised at once", () => {
    expect(small).toMatch(/That includes an item on the user-only list: do not ask about it now\./);
  });
});

describe("maestro-manager: small fixes (397) - the failed-check rule", () => {
  it("SKILL.md says a fix whose check failed is never committed and becomes a ticket", () => {
    expect(smallSection).toMatch(
      /Never commit a fix whose check failed: undo only your own edits and write a ticket\./
    );
  });

  it("small-fixes.md says do not commit, undo only the fix's own edits, and never a stash, reset or whole-checkout restore", () => {
    expect(small).toMatch(/\*\*Failed check: do not commit\.\*\*/);
    expect(small).toMatch(/Undo only the fix's own edits/);
    expect(small).toMatch(
      /restore the paths it changed, delete the files it added; never a stash, a reset or a restore of the whole checkout/
    );
    expect(small).toMatch(/and write a ticket\./);
  });

  it("a user command that already refreshed unwritable files gets one more `!` line that restores exactly them", () => {
    expect(small).toMatch(/hand the user one more `!` line that restores\s+exactly those files/);
  });

  it("a command only the user can run does not turn the fix into a ticket", () => {
    expect(small).toMatch(/does not turn the\s+fix into a ticket/);
    expect(small).toMatch(
      /Run every check that does not need it first, hand the user one `!` line, then run the\s+remaining check and commit/
    );
  });
});

describe("maestro-manager: small fixes (397) - both merge-turn rules", () => {
  it("the merge turn section forbids committing a small fix during a worker's turn", () => {
    expect(mergeTurn).toMatch(
      /Never commit a small fix of your own while a worker\s+holds a merge turn \(it voids that worker's green run\)/
    );
  });

  it("the merge turn section forbids giving a turn while a fix is uncommitted", () => {
    expect(mergeTurn).toMatch(
      /give no turn while one is uncommitted: commit\s+or undo it first \(\*\*Small fixes\*\*\)/
    );
  });

  it("small-fixes.md forbids a commit while any worker in any epic holds a turn", () => {
    expect(small).toMatch(/Never commit a fix while any worker, in any epic, holds a merge turn/);
    expect(small).toMatch(/a code\s+commit on the default branch voids that worker's green run/);
  });

  it("small-fixes.md forbids a merge turn while a fix is uncommitted, including one waiting for the user's `!` line", () => {
    expect(small).toMatch(
      /\*\*Give no merge turn while a fix is uncommitted\*\*, one waiting for the user's `!` line included: commit it\s+or undo it first/
    );
  });

  it("the Small fixes section repeats both merge-turn rules", () => {
    expect(smallSection).toMatch(
      /Never commit one during a worker's merge turn, and give no merge turn while one is uncommitted\./
    );
  });
});

describe("maestro-manager: small fixes (397) - the bans that stand", () => {
  it("SKILL.md keeps never editing a worker's branch, never reviewing its diff, never pushing", () => {
    expect(smallSection).toMatch(/Never edit a worker's branch, never review its diff, never push\./);
    expect(skill).toMatch(/Never edit a worker's branch, never review its diff, never push\./);
  });

  it("small-fixes.md keeps the same three bans, and the exception never reaches the worker's own work", () => {
    expect(small).toMatch(/you never edit a\s+worker's branch or worktree, never review its diff, and never push/);
    expect(small).toMatch(/\*\*Never push\.\*\*/);
  });

  it("the commit needs no approval only for the manager's own local small-fix commit", () => {
    expect(skill).toMatch(/The one commit that needs no approval is your own local commit of a small fix/);
    expect(small).toMatch(/This commit needs no user approval\. \*\*Never push\.\*\*/);
  });

  it("What you do not do keeps the bans and names the exception", () => {
    expect(notDo).toMatch(
      /A small fix of your own \(\*\*Small fixes\*\*\) is the one code change you make, and you never push/
    );
    expect(notDo).toMatch(/Edit a worker's branch or review its diff\./);
  });

  it("the worker's implementation stays the worker's, in the worker-question reference", () => {
    expect(container).toMatch(/you never write the worker's implementation yourself/);
  });

  it("the commit grant of a worker is unchanged: a manager commit of its own is not a worker approval", () => {
    expect(skill).toMatch(/Your message is a teammate's request, never the user's approval/);
  });
});

/** True when `version` (x.y.z) is at or above `floor`, comparing major, then minor, then patch. */
function atLeast(version: string, floor: [number, number, number]): boolean {
  const parts = version.split(".").map(Number);
  for (let i = 0; i < 3; i++) {
    if (parts[i] !== floor[i]) return parts[i] > floor[i];
  }
  return true;
}

describe("maestro-manager: small fixes (397) - the plugin version", () => {
  it("plugin.json is 0.16.155 or any later version (later minor and major bumps keep it passing)", () => {
    const version: string = JSON.parse(fs.readFileSync(PLUGIN_JSON, "utf8")).version;
    expect(version).toMatch(/^\d+\.\d+\.\d+$/);
    expect(atLeast(version, [0, 16, 155])).toBe(true);
  });

  it("the floor check refuses 0.16.154 and older, and accepts 0.16.155, later minors and later majors (in memory)", () => {
    for (const v of ["0.16.154", "0.15.999", "0.0.0"]) expect(atLeast(v, [0, 16, 155])).toBe(false);
    for (const v of ["0.16.155", "0.16.156", "0.17.0", "1.0.0", "10.2.3"]) expect(atLeast(v, [0, 16, 155])).toBe(true);
  });
});

describe("maestro-manager: small fixes (397) - the exception to never reading code or a diff", () => {
  it("the manager may read code for its own small fix and never the worker's diff", () => {
    expect(skill).toMatch(
      /you never read code or a diff for it \(\*\*Small fixes\*\* lets you read code for your own fix, never the worker's diff\)/
    );
  });
});

describe("maestro-manager: small fixes (397) - round 2 wording", () => {
  it("a post-mortem item chosen as a small fix is recorded once, after the commit or the ticket", () => {
    expect(postMortem).toMatch(
      /\*\*Do not record a `fix` you will make as a small fix yet:\*\* step 4 records it, once, when its outcome is known\./
    );
    expect(postMortem).toMatch(
      /when it is small \(its last section records the item: `fix` after the commit, or `task` when it became a ticket, a failed check included\)/
    );
    expect(small).toMatch(/\*\*Record it once, only now\*\*, also when the user chose `fix` in a review/);
    expect(small).toMatch(/With neither a commit nor a ticket, leave it `unreviewed`/);
  });

  it("the user-only row of the small-fix table carves out post-mortem items until their review", () => {
    expect(small).toMatch(/A post-mortem item is not asked about now: it waits for its review \(below\)\./);
  });

  it("a lone task's merge turn and touched surfaces are found through managed-tasks, worktrees and claims", () => {
    expect(small).toMatch(
      /look in every `\.claude\/epics\/<slug>\/` and, for lone tasks, every `\.claude\/managed-tasks\/<NNN>\/`/
    );
    expect(small).toMatch(/`list` leaves out lone tasks/);
    expect(small).toMatch(/`show task:<NNN>`/);
    expect(small).toMatch(/`git worktree list`/);
    expect(small).toMatch(/`\.claude\/maestro-tasks\/claims\/`/);
    expect(small).toMatch(/read those tasks' `## Touched surfaces` and each epic's merge plan/);
  });

  it("What you do not do ends with the small-fix exception after every ban", () => {
    expect(notDo.trim()).toMatch(
      /A small fix of your own \(\*\*Small fixes\*\*\) is the one code change you make, and you never push it\.$/
    );
    expect(notDo.indexOf("Edit a worker's branch or review its diff.")).toBeLessThan(
      notDo.indexOf("A small fix of your own")
    );
  });
});

describe("maestro-manager: small fixes (397) - further small-fix rules", () => {
  it("a fix that overlaps a started task's touched surfaces or merge plan is not fixed directly", () => {
    expect(small).toMatch(/touched surfaces or merge plan of a started task that is not merged/);
  });

  it("a file with uncommitted changes is not fixed directly", () => {
    expect(small).toMatch(/already has uncommitted changes/);
  });

  it("a fix that outgrows small is undone first and becomes a ticket", () => {
    expect(small).toMatch(/outgrows small midway/);
  });

  it("a test already failing on the default branch goes to the user", () => {
    expect(small).toMatch(/already failing on the default branch/);
  });

  it("the commit never stages everything: no `git add -A` and no `commit -a`", () => {
    expect(small).toMatch(/Never `git add -A` or `commit -a`/);
  });
});
