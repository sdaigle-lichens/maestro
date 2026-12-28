// `412`: the maestro-manager skill is a core that survives a compaction whole, with its procedures in
// reference files read when their event happens. Claude Code keeps the first 5,000 tokens of each invoked skill
// after a compaction, 25,000 tokens shared across them (https://code.claude.com/docs/en/skills.md). At the
// 3.34 characters per token measured on this skill, 14,000 characters is about 4,200 tokens: under the limit with
// room for the frontmatter and a tokenizer that counts less kindly.

import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(here, "../../../..");
const SKILL_DIR = path.join(REPO, "plugins/maestro/skills/maestro-manager");
const REFS = path.join(SKILL_DIR, "references");
const SCRIPTS = path.join(REPO, "plugins/maestro/scripts");

const CORE_LIMIT = 14_000;
const core = fs.readFileSync(path.join(SKILL_DIR, "SKILL.md"), "utf8");
const flat = (s: string) => s.replace(/\s+/g, " ");
const refNames = fs
  .readdirSync(REFS)
  .filter((f) => f.endsWith(".md"))
  .sort();
const refs = new Map(refNames.map((f) => [f, fs.readFileSync(path.join(REFS, f), "utf8")]));
/** Every file of the skill by its path relative to the skill folder. */
const files = new Map<string, string>([
  ["SKILL.md", core],
  ...refNames.map((f) => [`references/${f}`, refs.get(f)!] as [string, string]),
]);

/** Heading names of a markdown text, without backticks or a trailing parenthesised part. */
const norm = (h: string) =>
  h
    .replace(/`/g, "")
    .replace(/\s*\(.*\)\s*$/, "")
    .trim();
const headings = (md: string) => [...md.matchAll(/^#{1,4} (.+)$/gm)].map((m) => norm(m[1]));
const headingsOf = new Map([...files].map(([f, t]) => [f, headings(t)]));

/** The core's event table: its rows as [event, read, never] cells. */
function eventTable(): string[][] {
  const at = core.indexOf("## Events: read the file before you act");
  expect(at).toBeGreaterThan(-1);
  const end = core.indexOf("\n## ", at + 5);
  return core
    .slice(at, end)
    .split("\n")
    .filter((l) => l.startsWith("| ") && !l.startsWith("| Event") && !l.startsWith("| ---"))
    .map((l) =>
      l
        .slice(2, -2)
        .split(" | ")
        .map((c) => c.trim())
    );
}

describe("the core fits in what a compaction keeps (412)", () => {
  it(`SKILL.md is at most ${CORE_LIMIT} characters, frontmatter included`, () => {
    expect(
      core.length,
      `maestro-manager SKILL.md is ${core.length} characters; the core limit is ${CORE_LIMIT} (about 4,200 tokens at 3.34 characters per token, under the 5,000 tokens per invoked skill, 25,000 shared, that a compaction keeps: https://code.claude.com/docs/en/skills.md). Move a procedure to references/ instead of raising the limit. See .claude/rules/maestro-manager-size-caps.md`
    ).toBeLessThanOrEqual(CORE_LIMIT);
  });

  it("states the load rule: no reload after a compaction that keeps the whole core, a reference reread after one", () => {
    const text = flat(core);
    expect(text).toContain("A compaction that keeps this whole core needs no reload.");
    expect(text).toContain(
      "**read the file the event table names before you act**, and read it again after a compaction."
    );
  });

  it("keeps every any-turn rule in the core", () => {
    const text = flat(core);
    expect(text).toContain("**Read the unacknowledged reports**");
    expect(text).toContain("again before you end a turn while any worker is active");
    expect(text).toContain("Never use `AskUserQuestion` for a question of your own");
    expect(text).toContain("the marker line `[maestro-question]` alone on the first line");
    expect(text).toContain("**Restating rule:**");
    expect(text).toContain("**Record your own post-mortem items as they happen**");
  });

  it("keeps the whole user-only list in the core", () => {
    expect(flat(core)).toContain(
      "a red, partial or unreported suite at any stop (left to the landing is none of these), a scope change or " +
        "epic-decision conflict, a push or any outward-facing or destructive git operation, a change to agents, skills, " +
        "workflows, rules or settings, a security finding, a security trade-off (anything that lets a worker bypass or " +
        "weaken one of its own guards or stops), a second redirect on the same ticket. This is the **user-only list**: it always wins"
    );
  });
});

describe("references never use the skill-folder variable, and every link resolves (412)", () => {
  it("the core states the resolved folder once; no reference writes the variable", () => {
    expect(core).toContain("This skill's folder is `${CLAUDE_SKILL_DIR}`; its references write that folder");
    for (const [f, t] of refs) expect(t, f).not.toContain("CLAUDE_SKILL_DIR");
  });

  it("every relative link in the core and its references resolves to a file", () => {
    const broken: string[] = [];
    for (const [f, t] of files) {
      for (const m of t.matchAll(/\]\(([^)#\s]+)(#[^)]*)?\)/g)) {
        if (/^[a-z]+:/.test(m[1])) continue;
        const target = path.resolve(path.dirname(path.join(SKILL_DIR, f)), m[1]);
        if (!fs.existsSync(target)) broken.push(`${f} -> ${m[1]}`);
      }
    }
    expect(broken).toEqual([]);
  });
});

describe("the event table names every reference and only files that exist (412)", () => {
  const named = (cell: string) => [...cell.matchAll(/([\w-]+\.md)/g)].map((m) => m[1]);

  it("every file a row names exists under references/", () => {
    const rows = eventTable();
    expect(rows.length).toBeGreaterThan(10);
    for (const [event, read] of rows) {
      expect(named(read).length, event).toBeGreaterThan(0);
      for (const f of named(read)) expect(refs.has(f), `${event}: ${f}`).toBe(true);
    }
  });

  it("every reference file is named by a row", () => {
    const all = new Set(eventTable().flatMap(([, read]) => named(read)));
    expect(refNames.filter((f) => !all.has(f))).toEqual([]);
  });

  it("covers every event the manager handles", () => {
    const events = flat(
      eventTable()
        .map(([e]) => e)
        .join(" | ")
    );
    for (const e of [
      "Opening or resuming an epic",
      "a silent doorbell",
      "A lone task",
      "`boundary <slug> start`",
      "Spawning workers",
      "A report (done, blocked",
      "`Approval request:`",
      "A merge request, a merge turn",
      "A pull request merged",
      "A finished worker",
      "A worker's question",
      "A manager review request",
      "A small fix",
      "post-mortem items",
      "Another epic's note",
      "team-meeting changes",
    ])
      expect(events, e).toContain(e);
  });
});

describe("every section named in bold is under that name in the file named (412)", () => {
  // The skill's section names before the split, so a pointer left at a section that moved or went is caught too.
  const PRE_SPLIT = [
    "Rules that never bend",
    "Asking the user in plain text",
    "Settled decisions",
    "Opening or resuming an epic",
    "Managing a lone task",
    "Epic boundaries",
    "Spawning workers",
    "Watching the inbox",
    "The doorbell channel",
    "How a worker reaches you",
    "Docker workers",
    "Answering an approval request",
    "Merging a worker's task",
    "The merge turn",
    "A pull request was merged",
    "The loop",
    "Small fixes",
    "Post-mortem items",
    "Cleaning up after a finished worker",
    "A worker's blocked report",
    "A worker's question",
    "Manager review requests",
    "Applying team-meeting changes",
    "Other epics",
    "What you do not do",
    "A manager that is closed",
  ];
  const known = new Set([...PRE_SPLIT, ...[...headingsOf.values()].flat()]);
  const has = (file: string, name: string) => (headingsOf.get(file) ?? []).some((h) => h.startsWith(name));

  it("a bold section name resolves in the file named beside it, else in the same file or the core", () => {
    const bad: string[] = [];
    for (const [f, t] of files) {
      for (const m of t.matchAll(/\*\*([^*\n]+)\*\*/g)) {
        const name = norm(m[1]);
        if (!known.has(name)) continue;
        // A file named in the same clause (up to the next sentence end) is where the section must be.
        const after = t.slice(m.index + m[0].length, m.index + m[0].length + 80).split(/[.;:](\s|$)/)[0];
        const target = /^\s*(\(|,|in\b|of\b|step)/.test(after.trimStart() === after ? after : " " + after.trimStart())
          ? /([\w-]+\.md)/.exec(after)?.[1]
          : undefined;
        const ok = target
          ? has(target === "SKILL.md" ? "SKILL.md" : `references/${target}`, name)
          : has(f, name) || has("SKILL.md", name);
        if (!ok) bad.push(`${f}: **${m[1]}**${after.replace(/\n/g, " ")}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it("the scripts' pointers name sections that exist in the file they name", () => {
    const epic = fs.readFileSync(path.join(SCRIPTS, "maestro-epic.cjs"), "utf8");
    expect(epic).not.toContain("A manager that is closed");
    expect(epic).toContain(
      `follow "Opening another epic's closed manager" in the maestro-manager skill's references/closed-manager.md`
    );
    expect(refs.get("closed-manager.md")).toMatch(/^# Opening another epic's closed manager$/m);

    const status = fs.readFileSync(path.join(SCRIPTS, "maestro-task-status.cjs"), "utf8");
    expect(status).not.toContain("under the merge turn");
    expect(status).toContain(`references/containerized-worker.md, under "Merging its task"`);
    const container = refs.get("containerized-worker.md")!;
    const at = container.indexOf("\n## Merging its task\n");
    expect(at).toBeGreaterThan(-1);
    expect(container.slice(at, container.indexOf("\n## ", at + 5))).toContain("host-run-change");

    const epicsTs = fs.readFileSync(path.join(REPO, "apps/maestro/src/core/epics.ts"), "utf8");
    expect(epicsTs).toContain("read the manager skill's references/containerized-worker.md");
  });

  it("the doorbell instruction carries the load rule", () => {
    const channel = fs.readFileSync(path.join(SCRIPTS, "maestro-epic-channel.cjs"), "utf8");
    expect(channel).toContain("after reading the references/ file its event table names");
    expect(channel).toContain("read that file again after a compaction");
    // `422`: the doorbell says "gone or cut short"; that a compaction keeping the whole core needs no reload is the
    // core's own rule, asserted against the core above ("A compaction that keeps this whole core needs no reload.")
    expect(channel).toContain("Invoke the skill again only when its text is gone or cut short");
  });
});
