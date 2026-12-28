// 094: the orchestrator template's body commands call project-copy scripts by the plain relative
// path (`node .claude/scripts/<script>`), because a permission check cannot resolve a
// `${CLAUDE_PROJECT_DIR}` expansion and would prompt. 101: the `!` injection lines and the
// `allowed-tools` frontmatter use the same plain relative form (a grant does not stop the prompt).
// Reads the real published template and this repo's rendered copy; nothing is mocked.

import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { findUpPluginRoot } from "../../src/core/install.js";
import { STOP_NAMES, type StopName } from "../../src/core/stop-instructions.js";
import { stopText } from "../helpers/stop-text.js";
import { RUNTIME_PARTS } from "../../src/core/runtime-instructions.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = findUpPluginRoot(here)!;
const REPO_ROOT = path.resolve(PLUGIN_ROOT, "..", "..");

const TEMPLATE = fs.readFileSync(path.join(PLUGIN_ROOT, "templates", "maestro", "SKILL.md"), "utf8");

const bodyLines = (text: string): string[] => {
  const end = text.indexOf("\n---", 4);
  return text
    .slice(end + 4)
    .split("\n")
    .filter((l) => !l.startsWith("!`"));
};

const stepsRegion = (text: string): string => {
  const m = text.match(/<!-- Maestro:STEPS:START -->[\s\S]*<!-- Maestro:STEPS:END -->/);
  // The handoff table inside is rendered per project, so it is excluded from the comparison.
  return (m ? m[0] : "").replace(/<!-- Maestro:HANDOFFS:START -->[\s\S]*?<!-- Maestro:HANDOFFS:END -->/, "");
};

describe("orchestrator template script commands (094)", () => {
  it("no non-! body line calls a project script through CLAUDE_PROJECT_DIR", () => {
    const offenders = bodyLines(TEMPLATE).filter((l) => l.includes("CLAUDE_PROJECT_DIR"));
    expect(offenders).toEqual([]);
  });

  it("uses the relative form for every script the orchestrator runs itself", () => {
    for (const cmd of [
      "maestro-set-session-workflow.cjs",
      "maestro-resolve-skill-path.cjs",
      "maestro-resume-target.cjs",
      "maestro-epic.cjs",
    ]) {
      expect(TEMPLATE).toContain(`node .claude/scripts/${cmd} `);
    }
    for (const sub of [
      "claim",
      "release",
      // 289: the orchestrator asks `excluded worktree` for the pinned command, then runs what it prints.
      "excluded worktree",
      "excluded freeform-check",
      "plan",
      "plan-step",
      "plan-show",
      "handoff-issues",
      "done",
      "merge",
    ]) {
      expect(TEMPLATE).toContain(`node .claude/scripts/maestro-task-status.cjs ${sub}`);
    }
  });

  it("puts the ! injection lines and allowed-tools grants on the relative form", () => {
    const bang = TEMPLATE.split("\n").filter((l) => l.startsWith("!`"));
    expect(bang.length).toBeGreaterThanOrEqual(3);
    for (const l of bang) expect(l).toContain("node .claude/scripts/");
    const allowed = TEMPLATE.split("\n").find((l) => l.startsWith("allowed-tools:")) ?? "";
    expect(allowed).toContain("Bash(node .claude/scripts/maestro-step1-gates.cjs)");
    expect(TEMPLATE).not.toContain("CLAUDE_PROJECT_DIR");
  });

  it("this repo's rendered orchestrator steps region matches the template", () => {
    const rendered = fs.readFileSync(path.join(REPO_ROOT, ".claude", "skills", "maestro", "SKILL.md"), "utf8");
    expect(stepsRegion(rendered)).toBe(stepsRegion(TEMPLATE));
    expect(stepsRegion(TEMPLATE)).not.toBe("");
  });
});

// 126: the `human review` step kind asks with an `AskUserQuestion` picker (Approve / Request
// changes) instead of free text, keeps a plain-text fallback, and keeps the hard-stop and
// `condition`-edge loop-back rules it already had.
describe("orchestrator template `human review` step kind (126)", () => {
  const HUMAN_REVIEW_BULLET = /^- `human review` — .*$/gm;
  const bulletsIn = (text: string): string[] => text.match(HUMAN_REVIEW_BULLET) ?? [];

  // Returns the list of rules the bullet breaks; empty means it is compliant.
  const violations = (bullet: string): string[] => {
    const out: string[] = [];
    const need = (ok: boolean, why: string) => {
      if (!ok) out.push(why);
    };
    need(bullet.includes("**never bypassed**"), "hard stop: **never bypassed**");
    need(bullet.includes("`AskUserQuestion`"), "names `AskUserQuestion`");
    need(bullet.includes("`Approve`"), "offers `Approve`");
    need(bullet.includes("`Request changes`"), "offers `Request changes`");
    need(/plain text/.test(bullet), "plain-text fallback");
    need(/unavailable or fails/.test(bullet), "fallback trigger: unavailable or fails");
    need(bullet.includes("`condition` edge"), "loop-back along the review's `condition` edge");
    need(bullet.includes("don't fix them yourself"), "orchestrator does not fix corrections itself");
    need(bullet.includes("resume from this step"), "resumes from the review after the loop-back");
    need(bullet.includes("Fix inline only if no such edge exists"), "inline fix only without an edge");
    // The picker is the primary path; the fallback comes after it, and the ask comes before the
    // approval branch (summarise → ask → act on the answer).
    const ask = bullet.indexOf("`AskUserQuestion`");
    need(ask < bullet.indexOf("plain text"), "picker named before the plain-text fallback");
    need(ask < bullet.indexOf("On approval"), "ask happens before the approval branch");
    need(bullet.indexOf("`Approve`") < bullet.indexOf("`Request changes`"), "`Approve` listed first");
    return out;
  };

  const rendered = fs.readFileSync(path.join(REPO_ROOT, ".claude", "skills", "maestro", "SKILL.md"), "utf8");

  it("the template has exactly one `human review` bullet, inside the STEPS region", () => {
    expect(bulletsIn(TEMPLATE)).toHaveLength(1);
    expect(bulletsIn(stepsRegion(TEMPLATE))).toHaveLength(1);
  });

  // 419: the bullet keeps the hard stop and the picker; the fallback and loop-back print from `stop human-review`.
  const withStop = (bullet: string): string => `${bullet}\n${stopText("human-review")}`;

  it("the template's bullet asks with AskUserQuestion, falls back to plain text, and keeps the hard stop and loop-back", () => {
    expect(violations(withStop(bulletsIn(TEMPLATE)[0] ?? ""))).toEqual([]);
  });

  it("this repo's rendered orchestrator carries the same compliant bullet", () => {
    const bullets = bulletsIn(rendered);
    expect(bullets).toHaveLength(1);
    expect(bullets[0]).toBe(bulletsIn(TEMPLATE)[0]);
    expect(violations(withStop(bullets[0]))).toEqual([]);
  });

  // Negative control: the pre-126 bullet ("Surface the work to the user") must be rejected, so the
  // check above is not passing vacuously.
  it("rejects the pre-126 free-text bullet", () => {
    const pre126 =
      "- `human review` — a hard stop, **never bypassed**. Surface the work to the user. On approval, continue. " +
      "On requested corrections, don't fix them yourself: follow the review's `condition` edge to the agent that " +
      "produced the work (e.g. `human requested code corrections` → `@backend`; for fullstack pick `@frontend` or " +
      "`@backend` by the change), resolve it like any loop-back below, hand it the changes, then resume from this " +
      "step. Fix inline only if no such edge exists.";
    expect(bulletsIn(pre126)).toHaveLength(1);
    const v = violations(pre126);
    expect(v).toContain("names `AskUserQuestion`");
    expect(v).toContain("plain-text fallback");
    expect(v).not.toContain("hard stop: **never bypassed**");
    expect(v).not.toContain("loop-back along the review's `condition` edge");
  });

  // Adversarial: a picker-only rewrite that drops the hard stop or the fallback is caught too.
  it("rejects a bullet that adds the picker but drops the hard stop or the fallback", () => {
    const current = withStop(bulletsIn(TEMPLATE)[0]);
    expect(violations(current.replace("**never bypassed**", "usually honoured"))).toContain(
      "hard stop: **never bypassed**"
    );
    const fallback = "If `AskUserQuestion` is unavailable or fails, ask in plain text instead. ";
    // Guard the replace target so a future rewording cannot turn this into a vacuous no-op again.
    expect(current).toContain(fallback);
    expect(violations(current.replace(fallback, ""))).toEqual(
      expect.arrayContaining(["plain-text fallback", "fallback trigger: unavailable or fails"])
    );
  });
});

// 373: most of these rules moved out of Step 3 into the stop bodies that
// `node .claude/scripts/maestro-task-status.cjs stop <name>` prints; each rule reads its own source
// (Step 3, one stop's output, or Step 3 and every stop together) and each mutant edits the source that holds its text.
// Step 3 guidance: interim stops, blocked stops, empty or refused epic lookups, documentation
// timing, the payload fallback and the absence of a payload-timing rule. Each rule is key terms in
// order on the one Step 3 line that carries it, so a same-meaning reword still passes. The same
// rules run on mutated copies of the template (below) to show each pin can fail.

// An agent is named only as `@name`, a `subagent_type`, a `maestro:<name>` agent, or a backticked
// agent name. Plain English words such as "test" or "review" are not agent references.
const AGENT_REF = /@[a-z][\w-]*|subagent_type|maestro:[a-z]|`(?:backend|frontend|reviewer|scribe|test)`/i;

const step3Of = (text: string): string => {
  const s = text.indexOf("### Step 3");
  const e = text.indexOf("### Step 4");
  return s >= 0 && e > s ? text.slice(s, e) : "";
};

// True when each pattern matches, each one after the previous match.
const inOrder = (text: string, pats: RegExp[]): boolean => {
  let at = 0;
  for (const p of pats) {
    const m = p.exec(text.slice(at));
    if (!m) return false;
    at += m.index + m[0].length;
  }
  return true;
};

// The one line of `region` matching every pattern, or null when there is not exactly one.
const oneLine = (region: string, pats: RegExp[]): string | null => {
  const hits = region.split("\n").filter((l) => pats.every((p) => p.test(l)));
  return hits.length === 1 ? hits[0] : null;
};

// The `blocked` bullet and its indented sub-bullets, up to the next top-level paragraph.
const blockedBlock = (region: string): string[] => {
  const lines = region.split("\n");
  const i = lines.findIndex((l) => l.startsWith("- ") && l.includes("`blocked`"));
  if (i < 0) return [];
  const out = [lines[i]];
  for (let j = i + 1; j < lines.length && (lines[j] === "" || lines[j].startsWith("  ")); j++) {
    out.push(lines[j]);
  }
  return out;
};

const subLines = (region: string): string[] => blockedBlock(region).filter((l) => l.startsWith("  - "));
const managerLine = (region: string): string | undefined =>
  subLines(region).find((l) => /maestro-epic\.cjs report/.test(l));
const noManagerLine = (region: string): string | undefined =>
  subLines(region).find((l) => /an epic with no manager/.test(l));
const missingHandoffLine = (region: string) => oneLine(region, [/missing `HANDOFF:` line/]);

const MANAGER_REVIEW_FALLBACK_RULE =
  "manager-review line: exit 0 or a non-zero exit falls back, naming the unreadable tracker; refused stops and tells the user";

type Sources = { step3: string; stops: Record<StopName, string> };
type Pick = (s: Sources) => string;
const ALL: Pick = (s) => [s.step3, ...STOP_NAMES.map((n) => s.stops[n])].join("\n");
const STEP3: Pick = (s) => s.step3;
const STOP =
  (name: StopName): Pick =>
  (s) =>
    s.stops[name];
const REAL_STOPS = Object.fromEntries(STOP_NAMES.map((n) => [n, stopText(n)])) as Record<StopName, string>;
const sourcesOf = (template: string, stops: Record<StopName, string> = REAL_STOPS): Sources => ({
  step3: step3Of(template),
  stops,
});
// Which source each rule reads, by rule name; a rule not listed reads Step 3.
const RULE_SOURCE: Record<string, Pick> = {
  "every 'prints nothing' says exit 0": ALL,
  [MANAGER_REVIEW_FALLBACK_RULE]: STOP("manager-review"),
  "blocked: manager gets the report first, the user is asked only after": STOP("blocked"),
  "blocked: manager fixes only environment problems, otherwise relays; never the user's approval": STOP("blocked"),
  "blocked: no manager keeps asking the user and sends no report": STOP("blocked"),
  "blocked: never routed to a fix loop": STOP("blocked"),
  "interim stop: resume the same agent with the remaining work, never treat the step as done": STOP("handoff-issues"),
  "interim stop: the sentence appears once in Step 3": ALL,
  "interim stop: names no agent": STOP("handoff-issues"),
  "payload fallback: no payload in the final message means resume for the payload JSON": STOP("handoff-issues"),
  "payload fallback: the write branch needs a payload, and a payload is never made up": STOP("handoff-issues"),
};
const regionFor = (name: string, s: Sources): string => (RULE_SOURCE[name] ?? STEP3)(s);

const GUIDANCE_RULES: Array<[string, (r: string) => boolean]> = [
  [
    "every 'prints nothing' says exit 0",
    (r) => {
      const idx: number[] = [];
      for (let i = r.indexOf("prints nothing"); i >= 0; i = r.indexOf("prints nothing", i + 1)) idx.push(i);
      return idx.length >= 2 && idx.every((i) => /exits? 0/.test(r.slice(i, i + 60)));
    },
  ],
  [
    "mark-task-done line: exit 0, no epic, refused or failed stops and tells the user",
    (r) => {
      const line = oneLine(r, [/prints an epic slug/]);
      return line !== null && inOrder(line, [/exits? 0/, /means no epic/, /refused|failed/, /tell the user/]);
    },
  ],
  [
    MANAGER_REVIEW_FALLBACK_RULE,
    (r) => {
      const line = oneLine(r, [/maestro-epic\.cjs of/, /Fallback:/]);
      // `303`: a non-zero `of` (unreadable tracker) is a fallback too, and its section says why.
      return (
        line !== null &&
        inOrder(line, [
          /exits? 0/,
          /exits non-zero/,
          /Fallback to human review/,
          /could not be read, never "no epic"/,
          /refused/,
          /tell the user/,
        ])
      );
    },
  ],
  [
    "blocked: manager gets the report first, the user is asked only after",
    (r) => {
      const mgr = managerLine(r);
      return mgr !== undefined && inOrder(mgr, [/maestro-epic\.cjs report/, /wait for the manager/, /ask the user/]);
    },
  ],
  [
    "blocked: manager fixes only environment problems, otherwise relays; never the user's approval",
    (r) => {
      const mgr = managerLine(r);
      return (
        mgr !== undefined &&
        inOrder(mgr, [
          /environment problem/,
          /without doing task work/,
          /relays it to the user/,
          /never does the task's own work/,
          /never the user's approval/,
        ])
      );
    },
  ],
  [
    "blocked: no manager keeps asking the user and sends no report",
    (r) => {
      const l = noManagerLine(r);
      return l !== undefined && inOrder(l, [/tell the user/, /resume that same agent/]) && !/report/.test(l);
    },
  ],
  ["blocked: never routed to a fix loop", (r) => /never[^.]*fix loop/.test(blockedBlock(r).join("\n"))],
  [
    "interim stop: resume the same agent with the remaining work, never treat the step as done",
    (r) => {
      const line = missingHandoffLine(r);
      return (
        line !== null &&
        inOrder(line, [
          /part-way|work remains/,
          /same agent/,
          /SendMessage/,
          /remaining work/,
          /treat the step as done/,
          /start the next one/,
        ])
      );
    },
  ],
  ["interim stop: the sentence appears once in Step 3", (r) => (r.match(/part-way/g) ?? []).length === 1],
  [
    "interim stop: names no agent",
    (r) => {
      const line = missingHandoffLine(r);
      return line !== null && !AGENT_REF.test(line);
    },
  ],
  [
    "documentation: starts on final code, re-review before documentation and landing",
    (r) => {
      const line = oneLine(r, [/Document final code only/]);
      return (
        line !== null &&
        inOrder(line, [
          /are final/,
          /fix loop/,
          /in parallel with a code fix/,
          /review step/,
          /re-review/,
          /documentation and landing/,
        ])
      );
    },
  ],
  [
    "documentation: names no agent and needs no edge",
    (r) => {
      const line = oneLine(r, [/Document final code only/]);
      return line !== null && !AGENT_REF.test(line) && /needs no edge/.test(line);
    },
  ],
  [
    "payload fallback: no payload in the final message means resume for the payload JSON",
    (r) => {
      const line = oneLine(r, [/missing payload/]);
      return (
        line !== null && inOrder(line, [/holds no payload/, /resume the agent/, /payload JSON/, /not for a file write/])
      );
    },
  ],
  [
    "payload fallback: the write branch needs a payload, and a payload is never made up",
    (r) => {
      const line = oneLine(r, [/missing payload/]);
      return (
        line !== null &&
        inOrder(line, [
          /write the channel file yourself/,
          /from the payload/,
          /final message/,
          /holds no payload/,
          /never make one up/,
        ])
      );
    },
  ],
];

// A sentence that ties a payload to the HANDOFF line or to returning or ending. Neutral "before"
// text about a payload (checking it before dispatching the receiver) does not match.
const PAYLOAD_TIMING =
  /\bbefore\b[^.\n]*\bHANDOFF(:| line)|\bbefore (?:you|the agent|it|they) (?:return|end|finish|stop)|\bbefore (?:returning|ending|stopping)\b/i;
const payloadTiming = (text: string): string[] =>
  text.split(/(?<=[.!?])\s+|\n/).filter((s) => /payload/i.test(s) && PAYLOAD_TIMING.test(s));

// Names of the guidance rules the text breaks; empty means it carries all of them.
const guidanceFailures = (text: string, stops: Record<StopName, string> = REAL_STOPS): string[] => {
  const src = sourcesOf(text, stops);
  const failed = GUIDANCE_RULES.filter(([name, rule]) => !rule(regionFor(name, src))).map(([name]) => name);
  if (payloadTiming([text, ...STOP_NAMES.map((n) => stops[n])].join("\n")).length > 0) {
    failed.push("no payload-timing rule anywhere");
  }
  return failed;
};

// A mutant edits the template when its text is there, else the one stop output that holds it.
const mutantFailures = (from: string, to: string): string[] => {
  if (TEMPLATE.includes(from)) return guidanceFailures(TEMPLATE.replace(from, to));
  const holders = STOP_NAMES.filter((n) => REAL_STOPS[n].includes(from));
  expect(holders, `mutant source text held by exactly one stop: ${from}`).toHaveLength(1);
  return guidanceFailures(TEMPLATE, { ...REAL_STOPS, [holders[0]]: REAL_STOPS[holders[0]].replace(from, to) });
};

// Each mutant rewrites one sentence of the real template into a broken meaning; the named rule
// must then fail. `from` must exist in the template (guarded below), so no mutant is vacuous.
const MUTANTS: Array<{ name: string; from: string; to: string; rule: string }> = [
  {
    name: "prints nothing without exit 0 in the manager review fallback",
    from: "prints nothing and exits 0, the same command exits non-zero",
    to: "prints nothing, the same command exits non-zero",
    rule: "every 'prints nothing' says exit 0",
  },
  {
    name: "mark-task-done stops telling the user about a refused lookup",
    from: "stop and tell the user what was refused or failed",
    to: "carry on with what was refused or failed",
    rule: "mark-task-done line: exit 0, no epic, refused or failed stops and tells the user",
  },
  {
    name: "manager review fallback carries on after a failed lookup",
    from: "retry it once, then stop and tell the user. A manager verdict",
    to: "retry it once, then carry on. A manager verdict",
    rule: MANAGER_REVIEW_FALLBACK_RULE,
  },
  {
    name: "manager review fallback after an unreadable tracker presents it as no epic",
    from: 'say the task tracker could not be read, never "no epic"',
    to: "say the task has no epic",
    rule: MANAGER_REVIEW_FALLBACK_RULE,
  },
  {
    name: "blocked report is sent to the question command instead",
    from: "run `node .claude/scripts/maestro-epic.cjs report --task",
    to: "run `node .claude/scripts/maestro-epic.cjs question --task",
    rule: "blocked: manager gets the report first, the user is asked only after",
  },
  {
    name: "manager is allowed to do the task's own fix",
    from: "The manager resolves an environment problem it can fix without doing task work, or relays it to the user; it never does the task's own work",
    to: "The manager fixes whatever it is sent itself; it never does the task's own work",
    rule: "blocked: manager fixes only environment problems, otherwise relays; never the user's approval",
  },
  {
    name: "no-manager branch sends a report",
    from: "**No epic, or an epic with no manager:** tell the user exactly",
    to: "**No epic, or an epic with no manager:** report to the manager, then tell the user exactly",
    rule: "blocked: no manager keeps asking the user and sends no report",
  },
  {
    name: "blocked routed to a fix loop",
    from: "and never route it to a fix loop:",
    to: "and route it to a fix loop:",
    rule: "blocked: never routed to a fix loop",
  },
  {
    name: "interim stop lets the step count as done",
    from: "never treat the step as done or start the next one",
    to: "carry on",
    rule: "interim stop: resume the same agent with the remaining work, never treat the step as done",
  },
  {
    name: "interim stop sentence repeated in a second Step 3 paragraph",
    from: "### Step 4",
    to: "When the agent stopped part-way, wait.\n\n### Step 4",
    rule: "interim stop: the sentence appears once in Step 3",
  },
  {
    name: "interim stop names the test agent",
    from: "Never default to `success`:",
    to: "Never default to `success` (the @test agent):",
    rule: "interim stop: names no agent",
  },
  {
    name: "documentation starts before the review is re-run",
    from: "go back to the review step for a re-review before the documentation and landing steps.",
    to: "go back to the review step, documentation and landing steps first, then a re-review.",
    rule: "documentation: starts on final code, re-review before documentation and landing",
  },
  {
    name: "documentation names an agent",
    from: "This needs no edge in the workflow.",
    to: "This needs no edge in the workflow; @backend keeps it.",
    rule: "documentation: names no agent and needs no edge",
  },
  {
    name: "payload fallback writes a payload itself instead of resuming",
    from: "If that message holds no payload, resume the agent and ask for the payload JSON",
    to: "If that message holds no payload, write one yourself from memory",
    rule: "payload fallback: no payload in the final message means resume for the payload JSON",
  },
  {
    name: "payload fallback allows a made-up payload",
    from: "never make one up yourself",
    to: "fill one in yourself",
    rule: "payload fallback: the write branch needs a payload, and a payload is never made up",
  },
  {
    name: "payload timing rule added to Step 3",
    from: "\n### Step 4",
    to: "\nWrite the payload before your HANDOFF line.\n### Step 4",
    rule: "no payload-timing rule anywhere",
  },
];

describe("orchestrator template Step 3 guidance (key terms, order, real agent references)", () => {
  it("Step 3 and Step 4 are both present, so the region checks mean something", () => {
    expect(step3Of(TEMPLATE).length).toBeGreaterThan(1000);
  });

  it("the template passes every Step 3 guidance rule and carries no payload-timing rule", () => {
    expect(guidanceFailures(TEMPLATE)).toEqual([]);
  });

  describe("the payload-timing pin is narrow", () => {
    it("fires on a sentence that ties a payload to the HANDOFF line or to returning", () => {
      expect(payloadTiming("Write the payload before your HANDOFF line.")).toHaveLength(1);
      expect(payloadTiming("Write the payload before you return.")).toHaveLength(1);
      expect(payloadTiming("Send the payload before ending the turn.")).toHaveLength(1);
    });

    it("does not fire on neutral 'before' text about a payload", () => {
      expect(payloadTiming("Check the payload before dispatching the receiver.")).toEqual([]);
      expect(payloadTiming("Read the payload before you decide the route.")).toEqual([]);
    });

    it("does not fire on the real template, nor on the template with a neutral sentence added", () => {
      expect(payloadTiming(TEMPLATE)).toEqual([]);
      expect(payloadTiming(STOP_NAMES.map((n) => REAL_STOPS[n]).join("\n"))).toEqual([]);
      expect(guidanceFailures(TEMPLATE + "\nCheck the payload before dispatching the receiver.\n")).toEqual([]);
    });

    it("fires on the template when a timing sentence is added", () => {
      expect(guidanceFailures(TEMPLATE + "\nWrite the payload before you return.\n")).toContain(
        "no payload-timing rule anywhere"
      );
    });
  });

  describe("each rule fails on a mutated template", () => {
    it.each(MUTANTS)("$name -> $rule", ({ from, to, rule }) => {
      const held = TEMPLATE.includes(from) || STOP_NAMES.some((n) => REAL_STOPS[n].includes(from));
      expect(held, `mutant source text missing from the template and every stop: ${from}`).toBe(true);
      expect(mutantFailures(from, to)).toContain(rule);
    });
  });
});

describe("orchestrator template `handoff` checks are unchanged (control)", () => {
  it("the unmutated template fails no guidance rule", () => {
    for (const [name, rule] of GUIDANCE_RULES) {
      expect(rule(regionFor(name, sourcesOf(TEMPLATE))), name).toBe(true);
    }
  });
});

// 375: the orchestrator has no "runtime without `next`" fallback. A runtime whose script copy prints
// usage is not a route the template describes; the template keeps only the `next` instruction.
describe("orchestrator template has no runtime-without-next fallback (375)", () => {
  const RENDERED = path.join(REPO_ROOT, ".claude", "skills", "maestro", "SKILL.md");
  for (const [label, text] of [
    ["template", TEMPLATE],
    ["rendered copy", fs.readFileSync(RENDERED, "utf8")],
  ] as const) {
    it(`the ${label} carries no runtime-without-next fallback`, () => {
      expect(text).not.toMatch(/runtime without `next`/i);
      expect(text).not.toMatch(/it prints usage\)/i);
    });
    it(`the ${label} still tells the orchestrator to run \`next\` on a missing action line`, () => {
      const line = text.split("\n").find((l) => l.includes("**No action line arrived**")) ?? "";
      expect(line).toContain("node .claude/scripts/maestro-task-status.cjs next");
    });
  }
});

// 419: the core text alone. Every run loads the template before its first dispatch; the on-demand parts
// (`runtime <part>`, `stop <name>`) are printed only when their case comes up.
const TEMPLATE_LIMIT = 14000;
const SIZE_WHY =
  `the published orchestrator template must stay at most ${TEMPLATE_LIMIT} characters (JavaScript string length): ` +
  "the orchestrator loads all of it before its first dispatch, so a longer core costs every run context (task 419). " +
  "Move a procedure into an on-demand part (`runtime <part>` or `stop <name>`) instead of raising the limit.";

describe("419: the template size and its step layout", () => {
  it(`the template is at most ${TEMPLATE_LIMIT} characters, with the reason in the message`, () => {
    expect(TEMPLATE.length, SIZE_WHY).toBeLessThanOrEqual(TEMPLATE_LIMIT);
  });

  // Negative control: a template over the limit fails, and the failure carries the reason.
  it("a template one character over the limit fails with the reason", () => {
    expect(() => expect("x".repeat(TEMPLATE_LIMIT + 1).length, SIZE_WHY).toBeLessThanOrEqual(TEMPLATE_LIMIT)).toThrow(
      /task 419/
    );
  });

  it("the step headings and numbers are unchanged (other files refer to them)", () => {
    const heads = [...stepsRegion(TEMPLATE).matchAll(/^### (Step \d[^\n]*)$/gm)].map((m) => m[1]);
    expect(heads).toEqual([
      "Step 1 — Start skills",
      "Step 2 — Match to workflow",
      "Step 3 — Execute the workflow",
      "Step 4 — Mark the task done",
      "Step 5 — Post Mortem",
      "Step 6 — Report to the epic",
      "Step 7 — End skills",
      "Step 8 (worktree only) — Merge the worktree",
    ]);
  });

  it("the Step 1, Step 4 and end-skills lines are still live !-commands in the core", () => {
    for (const script of ["maestro-step1-gates.cjs", "maestro-step4-gate.cjs", "maestro-end-skills.cjs"]) {
      expect(TEMPLATE, script).toContain("!`node .claude/scripts/" + script + "`");
    }
  });
});

describe("419: the core text alone names each step kind and stop with its trigger, first command and hard rule", () => {
  const CORE_RULES: [string, string[]][] = [
    [
      "agent step: trigger, Task dispatch, the project's own copy first, no base agent in place of a named step",
      [
        "**agent step**: dispatch a subagent with `Task`",
        "Resolve the agent to the project's own copy first",
        "never dispatch the base agent in its place",
      ],
    ],
    [
      "skill step: trigger, run inline, never a subagent",
      ["**skill step**: run it **yourself, inline**, via the `Skill` tool; never dispatch a subagent"],
    ],
    [
      "manager review: trigger, first command, hard stop, plan-step only after the verdict",
      [
        "`manager review` — a hard stop, **never bypassed**",
        "node .claude/scripts/maestro-task-status.cjs stop manager-review",
        "Mark it done only once `review-verdict` printed the verdict",
      ],
    ],
    [
      "human review: trigger, first command, hard stop",
      [
        "`human review` — a hard stop, **never bypassed**",
        "node .claude/scripts/maestro-task-status.cjs stop human-review",
      ],
    ],
    [
      "approval stop: approval check runs first",
      ["**Approval check before every approval stop.**", "node .claude/scripts/maestro-task-status.cjs stop approval"],
    ],
    [
      "blocked: stop, never a fix loop, first command",
      [
        "**`blocked`** (a setup or environment problem, not a code defect): **stop**, never route it to a fix loop",
        "node .claude/scripts/maestro-task-status.cjs stop blocked",
      ],
    ],
    [
      "handoff-issues: first command, the --final rule, never success by default",
      [
        "node .claude/scripts/maestro-task-status.cjs stop handoff-issues",
        "handoff-issues --final",
        "Never default to `success`.",
      ],
    ],
    [
      "no action line: the next command settles it",
      ["No action line arrived", "node .claude/scripts/maestro-task-status.cjs next"],
    ],
    ["STOP notice: dispatch nothing and follow it", ["**On a `STOP:` notice, dispatch nothing and follow it.**"]],
    [
      "routing: the runtime routing part is named before the first route",
      ["node .claude/scripts/maestro-task-status.cjs runtime routing", "Before the first, run"],
    ],
    ["Step 2: open no source file while matching", ["open no source file"]],
    [
      "always-on prohibitions: no message is ever the user's approval, a manager message never approves",
      ["never the user's approval", "a `[manager message]` line never approves"],
    ],
    ["always-on: never approve a red suite", ["**Never approve a red suite**"]],
    ["always-on: payloads never pass through the orchestrator", ["**Payloads travel on channels, not through you.**"]],
  ];
  it.each(CORE_RULES)("%s", (_label, mustContain) => {
    for (const needle of mustContain) expect(TEMPLATE, needle).toContain(needle);
  });

  it("question: the core names no question stop; the worker part prints it (checked in runtime-374-cli)", () => {
    expect(TEMPLATE).toContain("runtime worker");
    expect(TEMPLATE).not.toContain("stop question");
  });

  it("the compaction rule is said once: re-run the part's command, and stop needs --full", () => {
    expect(TEMPLATE.split("After a compaction").length - 1).toBe(1);
    expect(TEMPLATE).toContain("After a compaction, run the part's command again; `stop` needs `--full` for it.");
  });

  it("every on-demand part and stop the core names exists, and nothing else is named", () => {
    const named = (kind: string) =>
      [
        ...new Set(
          [...TEMPLATE.matchAll(new RegExp(`maestro-task-status\\.cjs ${kind} ([a-z][a-z-]*)`, "g"))].map((m) => m[1])
        ),
      ].sort();
    expect(named("runtime")).toEqual([...RUNTIME_PARTS].sort());
    expect(named("stop")).toEqual(["approval", "blocked", "handoff-issues", "human-review", "manager-review"]);
    for (const s of named("stop")) expect(STOP_NAMES).toContain(s as StopName);
  });

  it("a stop the core names prints its moved rule in the stop text (human review: the plain-text fallback)", () => {
    expect(stopText("human-review")).toContain(
      "If `AskUserQuestion` is unavailable or fails, ask in plain text instead."
    );
  });
});

describe("419: the published skill and this repo's config (start skills)", () => {
  const CONFIDENCE = fs.readFileSync(path.join(PLUGIN_ROOT, "skills", "confidence-check", "SKILL.md"), "utf8");
  // Markdown wraps lines, so the phrases are matched on the text with its whitespace collapsed.
  const section = (() => {
    const start = CONFIDENCE.indexOf("## Scoring in a /maestro run");
    const end = CONFIDENCE.indexOf("## Execution Gates");
    return start >= 0 && end > start ? CONFIDENCE.slice(start, end).replace(/\s+/g, " ") : "";
  })();

  it("confidence-check has a /maestro scoring section before the Execution Gates", () => {
    expect(section, "the section must exist and come before Execution Gates").not.toBe("");
  });

  it("the section scores all four pillars for a /maestro run, opening no source file", () => {
    for (const pillar of [
      "**Context Discovery:**",
      "**Architecture Alignment:**",
      "**Root Cause / Intent:**",
      "**Verification Plan:**",
    ]) {
      expect(section, pillar).toContain(pillar);
    }
    expect(section).toContain("opening no source file");
  });

  it("a freeform bug with no known cause is clear when symptom and expected behaviour are, and only an unclear goal, scope or expected result lowers the score", () => {
    expect(section).toContain(
      "A bug report with no known cause counts as clear when the symptom and the expected behaviour are"
    );
    expect(section).toContain("Only an unclear goal, scope or expected result lowers the score.");
    expect(section).toContain("The same rule holds for a task file and a freeform request.");
    expect(section).toContain("The gates below still apply.");
  });

  it("other uses are unchanged: the Evaluation Criteria and Execution Gates still exist and the section defers to them", () => {
    expect(CONFIDENCE).toContain("Evaluation Criteria");
    expect(CONFIDENCE).toContain("## Execution Gates");
    expect(section).toContain("Outside a `/maestro` run, score with the Evaluation Criteria above.");
  });

  it("this repo's start_skills.maestro is confidence-check only, and to_maestro_tasks is unchanged", () => {
    const cfg = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, ".claude", "maestro.json"), "utf8"));
    expect(cfg.start_skills.maestro).toEqual(["confidence-check"]);
    expect(cfg.start_skills.to_maestro_tasks).toEqual([
      "confidence-check",
      "code-graph:use-code-architecture-design-check",
    ]);
  });
});
