// `251`: the maestro-manager skill text branches on auto_spawn_workers. The manager is an LLM following this
// text, so the wording is what can be pinned here: each branch is named, the default is off, and the
// "on" branch never asks. The wording the cap reads from is pinned too.

import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const SKILL = readFileSync(
  fileURLToPath(new URL("../../../../plugins/maestro/skills/maestro-manager/SKILL.md", import.meta.url)),
  "utf8"
);
const flat = (text: string) => text.replace(/\s+/g, " ");
// 412: spawning and the loop's details moved from the core to the skill's references.
const ref = (name: string) =>
  readFileSync(
    fileURLToPath(new URL(`../../../../plugins/maestro/skills/maestro-manager/references/${name}`, import.meta.url)),
    "utf8"
  );
const SPAWNING = ref("spawning.md");
const REPORTS = ref("reports.md");

/** The text of "Spawning workers" step 3, from its line to the start of step 4. */
function step3(): string {
  const text = flat(SPAWNING);
  const start = text.indexOf("3. **Ask once, or start without asking.**");
  const end = text.indexOf("4. **For each task you start**", start);
  expect(start).toBeGreaterThan(-1);
  expect(end).toBeGreaterThan(start);
  return text.slice(start, end);
}

describe("maestro-manager skill: spawning workers branches on auto_spawn_workers (251)", () => {
  it("reads the setting from maestro.json, and only the boolean true turns it on", () => {
    const s = step3();
    expect(s).toContain("Read `auto_spawn_workers` in `.claude/maestro.json`");
    expect(s).toContain("only the boolean `true` is on");
    expect(s).toContain("absent or anything else is off");
  });

  it("off (the default) asks once and never spawns more than the user agreed to", () => {
    const s = step3();
    const off = s.slice(s.indexOf("**Off (default):**"), s.indexOf("**On:**"));
    expect(off).toContain("ask once");
    expect(off).toContain("whether to start them now");
    expect(off).toContain("Never spawn more than the `[spawn]` lines");
  });

  it("on does not ask, starts only the [spawn] tasks, and keeps the merge order, the boundary, the cap and the waits", () => {
    const s = step3();
    const on = s.slice(s.indexOf("**On:**"), s.indexOf("**For each task you start**"));
    expect(on).toContain("do not ask");
    expect(on).toContain("Start every task `ready` marks `[spawn]`, nothing else");
    expect(on).toContain("the merge plan's order");
    expect(on).toContain("the epic start boundary (step 0)");
    expect(on).toContain("the cap");
    expect(on).toContain("`waiting on merge`");
    expect(on).toContain("`[waits for a slot]`");
  });

  it("on hands a launch the user must finish back to the user, and says in one line which workers it started", () => {
    const on = step3().slice(step3().indexOf("**On:**"));
    expect(on).toContain("A launch the user must finish is still handed to the user");
    expect(on).toContain("a missing token or image");
    expect(on).toContain("every fallback below");
    expect(on).toContain("tell the user in one line which ones");
  });

  it("the loop's offer step starts [spawn] tasks without asking when the setting is on, and still offers when off", () => {
    // The core's loop keeps the rule in short.
    expect(flat(SKILL)).toContain("(`auto_spawn_workers` on: without asking; off: never without the user's yes)");
    const text = flat(REPORTS);
    const start = text.indexOf("5. **Offer the next task.**");
    const end = text.indexOf("6. **Clean up after a verified merge.**", start);
    expect(start).toBeGreaterThan(-1);
    const offer = text.slice(start, end);
    expect(offer).toContain("with `auto_spawn_workers` on, without asking");
    expect(offer).toContain("with it off, offer");
    expect(offer).toContain("never spawn without the user's yes");
  });

  it("the ready step's default cap is the project's max_parallel_workers, and --cap still wins", () => {
    const text = flat(SPAWNING);
    expect(text).toContain("`max_parallel_workers` in `.claude/maestro.json`, default 5");
    expect(text).toContain("add `--cap <n>` only when the user asked for a different limit");
  });
});

describe("maestro-manager skill loads once per session (378)", () => {
  const description = /^description: "(.*)"$/m.exec(SKILL)?.[1] ?? "";
  const loadRule = SKILL.indexOf("**Load this skill once per session.**");

  it("the frontmatter description keeps every Use-when trigger and says load once per session", () => {
    expect(description).not.toBe("");
    // `422`: shortened; that later events use the text in context is the body's load rule (next test)
    expect(description).toContain("Use to manage, open or resume an epic or lone task");
    expect(description).toContain("on a worker's report or manager review request");
    expect(description).toContain("or on a note from another epic's manager");
    expect(description).toContain("Load once per session.");
    expect(description.length).toBeLessThanOrEqual(1024);
  });

  it("the opening says load once per session and never re-invoke for an event, before the command form", () => {
    expect(loadRule).toBeGreaterThan(-1);
    expect(loadRule).toBeLessThan(SKILL.indexOf("**Command form.**"));
    const opening = flat(SKILL.slice(loadRule, SKILL.indexOf("**Command form.**")));
    expect(opening).toContain("Handle every later event, message or reply with its text in");
    expect(opening).toContain("never re-invoke it for an event or to reread a section still there");
    expect(opening).toContain("Reload once only in a new session or after a compaction");
  });

  it("the reload rule counts a summary mention or a cut-short copy as not in context", () => {
    const opening = flat(SKILL.slice(loadRule, SKILL.indexOf("**Command form.**")));
    expect(opening).toContain("a compaction that kept just a summary mention or a cut-short copy");
    expect(opening).toContain("(truncated text counts as not in context)");
  });
});
