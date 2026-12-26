// scripts/context-report.mjs: what filled a Claude Code session's context, read from its transcript.
// Every transcript here is SYNTHETIC: built in a temp folder by the helpers below, never copied from a real session.
// The pure functions are imported to pin each branch of the attribution; the command line is run as a real child
// process (node on the script), so the printed output and exit codes are what a user would see.

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

// @ts-expect-error plain .mjs script with no type declarations
import { analyzeTranscript, commandLabel, safeName } from "../../../../scripts/context-report.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const SCRIPT = path.join(ROOT, "scripts", "context-report.mjs");
const BIDI = String.fromCodePoint(0x202e);

interface Row {
  name: string;
  tokens: number;
  estimated: boolean;
}
interface Group {
  id: string;
  title: string;
  tokens: number;
  estimated: boolean;
  rows: Row[];
}
interface Report {
  label: string;
  conversation: string;
  lines: number;
  malformed: number;
  requests: number;
  start: number;
  peak: number;
  final: number;
  growth: number;
  unattributed: number;
  groups: Group[];
  compactions: { request: number; from: number; to: number }[];
  compactMarkers: number;
  innerCalls: { name: string; count: number }[];
  subagents: { name: string; requests: number; peak: number }[];
}
type Obj = Record<string, unknown>;

let tmp = "";
let n = 0;
let uid = 0;

beforeAll(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "context-report-"));
});
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

// ---- synthetic transcript builders -------------------------------------------------------------------------------

/** Usage whose context size (input + cache read + cache creation) is exactly size. */
const usageFor = (size: number, output = 0) => ({
  input_tokens: size - 100,
  cache_read_input_tokens: 60,
  cache_creation_input_tokens: 40,
  output_tokens: output,
});
const next = () => "u" + uid++;

/** One assistant line of request req. Several lines with the same req are one request. */
function request(req: string, size: number, content: Obj[], output = 0): Obj {
  return {
    type: "assistant",
    uuid: next(),
    requestId: req,
    message: { id: "m-" + req, model: "claude-test", role: "assistant", content, usage: usageFor(size, output) },
  };
}
const toolUse = (id: string, name: string, input: Obj = {}): Obj => ({ type: "tool_use", id, name, input });
const text = (t: string): Obj => ({ type: "text", text: t });
/** One user line carrying tool results: [tool_use_id, content] pairs. */
const results = (...pairs: [string, string][]): Obj => ({
  type: "user",
  uuid: next(),
  message: { role: "user", content: pairs.map(([id, t]) => ({ type: "tool_result", tool_use_id: id, content: t })) },
});
/** A user line whose content is plain text (a message, or a meta message when extra says so). */
const userText = (t: string, extra: Obj = {}): Obj => ({
  type: "user",
  uuid: next(),
  message: { role: "user", content: t },
  ...extra,
});

/** Writes the lines (objects, or raw strings for malformed input) to a fresh file in the temp folder. */
function fixture(name: string, lines: (Obj | string)[]): string {
  const file = path.join(tmp, `${++n}-${name}.jsonl`);
  fs.writeFileSync(file, lines.map((l) => (typeof l === "string" ? l : JSON.stringify(l))).join("\n") + "\n");
  return file;
}

// ---- running the script as a real child process ------------------------------------------------------------------

function run(args: string[], cwd = tmp) {
  const r = spawnSync(process.execPath, [SCRIPT, ...args], {
    cwd,
    encoding: "utf8",
    env: { PATH: process.env.PATH ?? "", HOME: tmp },
  });
  return { status: r.status, out: r.stdout, err: r.stderr, all: r.stdout + r.stderr };
}

/** A sorted listing of every file under dir with its size and mtime: equal before and after means nothing written. */
function tree(dir: string): string[] {
  const out: string[] = [];
  const walk = (d: string) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else {
        const st = fs.statSync(p);
        out.push(`${path.relative(dir, p)}:${st.size}:${st.mtimeMs}`);
      }
    }
  };
  walk(dir);
  return out.sort();
}

const grp = (r: Report, id: string): Group => {
  const g = r.groups.find((x) => x.id === id);
  if (!g) throw new Error("no group " + id);
  return g;
};
const attributed = (r: Report) => r.groups.reduce((n, g) => n + g.tokens, 0);

// ---- fixtures ----------------------------------------------------------------------------------------------------

/** Plain growth: one exact arrival, then an estimated split with an unattributed remainder. */
const basicLines = (): Obj[] => [
  request("r1", 1000, [toolUse("t1", "Read", { file_path: "/work/notes/plan.md" })]),
  results(["t1", "x".repeat(4000)]),
  request("r2", 2000, [toolUse("t2", "Bash", { command: "npm test -- --token=HUSH" })], 30),
  results(["t2", "y".repeat(400)]),
  request("r3", 2600, [text("done")]),
];

// ---- attribution, in process ------------------------------------------------------------------------------------

describe("attribution of a synthetic transcript", () => {
  it("a single arrival is exact; several arrivals and model output split as estimates; the rest is unattributed", async () => {
    const r: Report = await analyzeTranscript(fixture("basic", basicLines()));
    expect(r.requests).toBe(3);
    expect(r.start).toBe(1000);
    expect(r.peak).toBe(2600);
    expect(r.final).toBe(2600);
    expect(r.growth).toBe(1600);
    expect(grp(r, "read").rows).toEqual([{ name: "/work/notes/plan.md", tokens: 1000, estimated: false }]);
    // The command arrival (est 100) and the output (30) share a 600 increase; 2x their estimates is 260, the rest is unattributed.
    expect(grp(r, "command").rows).toEqual([{ name: "npm", tokens: 200, estimated: true }]);
    expect(grp(r, "output").rows).toEqual([{ name: "model output", tokens: 60, estimated: true }]);
    expect(r.unattributed).toBe(340);
    expect(attributed(r) + r.unattributed).toBe(r.growth);
  });

  it("several lines of one request count once; parallel tool results split the increase by estimate, marked as estimates", async () => {
    const r: Report = await analyzeTranscript(
      fixture("parallel", [
        request("r1", 1000, [toolUse("p1", "Read", { file_path: "/a/b/one.md" })]),
        // The second content block of the same request, in its own line with the same requestId and usage.
        request("r1", 1000, [toolUse("p2", "Bash", { command: "ls -la" })]),
        results(["p1", "a".repeat(800)]),
        results(["p2", "b".repeat(1600)]),
        request("r2", 1900, [text("ok")]),
      ])
    );
    expect(r.requests).toBe(2);
    expect(r.growth).toBe(900);
    expect(grp(r, "read").rows).toEqual([{ name: "/a/b/one.md", tokens: 300, estimated: true }]);
    expect(grp(r, "command").rows).toEqual([{ name: "ls", tokens: 600, estimated: true }]);
    expect(r.unattributed).toBe(0);
  });

  it("a Code Mode outer call is credited, inner calls are names only, and an inner skill is credited to the skill", async () => {
    const r: Report = await analyzeTranscript(
      fixture("codemode", [
        request("r1", 1000, [
          toolUse("o1", "REPL", { code: "await tools.Read({file_path: '/secret/x'}) // SECRETCODE" }),
        ]),
        {
          type: "assistant",
          uuid: next(),
          isVirtual: true,
          message: {
            id: "v1",
            model: "<synthetic>",
            content: [
              toolUse("i1", "Read", { file_path: "/secret/inner.md" }),
              toolUse("i2", "Skill", { skill: "pdf" }),
              toolUse("i3", "Bash", { command: "npm run lint" }),
            ],
          },
        },
        {
          type: "user",
          uuid: next(),
          isVirtual: true,
          message: { role: "user", content: [{ type: "tool_result", tool_use_id: "i1", content: "z".repeat(9000) }] },
        },
        userText("s".repeat(400), { isMeta: true, sourceToolUseID: "i2" }),
        results(["o1", "q".repeat(2000)]),
        request("r2", 1600, [text("ok")]),
      ])
    );
    expect(r.growth).toBe(600);
    expect(grp(r, "skill").rows).toEqual([{ name: "pdf", tokens: 100, estimated: true }]);
    expect(grp(r, "tool").rows).toEqual([{ name: "REPL", tokens: 500, estimated: true }]);
    // The virtual inner result (9,000 characters) never reached the model: nothing is credited for it.
    expect(attributed(r) + r.unattributed).toBe(r.growth);
    expect(r.innerCalls).toEqual([
      { name: "Bash", count: 1 },
      { name: "Read", count: 1 },
      { name: "Skill", count: 1 },
    ]);
  });

  it("a size drop is a compaction: reported, the running total restarts, and pending arrivals are discarded", async () => {
    const r: Report = await analyzeTranscript(
      fixture("compact", [
        request("r1", 5000, [toolUse("c1", "Read", { file_path: "/x/big.md" })]),
        results(["c1", "t".repeat(4000)]),
        request("r2", 3000, [text("after the clear")]),
        { type: "system", subtype: "compact_boundary", uuid: next(), content: "compacted" },
        userText("c".repeat(100)),
        request("r3", 3500, [text("next")]),
      ])
    );
    expect(r.compactions).toEqual([{ request: 2, from: 5000, to: 3000 }]);
    expect(r.compactMarkers).toBe(1);
    expect(r.growth).toBe(500);
    expect(r.peak).toBe(5000);
    expect(r.final).toBe(3500);
    expect(grp(r, "read").tokens).toBe(0);
    expect(grp(r, "user").rows).toEqual([{ name: "user messages", tokens: 50, estimated: true }]);
    expect(r.unattributed).toBe(450);
    expect(attributed(r) + r.unattributed).toBe(r.growth);
  });

  it("subagent traffic is excluded from the main figures and reported apart", async () => {
    const side = (req: string, mid: string, size: number): Obj => ({
      type: "assistant",
      uuid: next(),
      isSidechain: true,
      agentId: "ab12cd",
      requestId: req,
      message: { id: mid, model: "claude-test", content: [text("sub")], usage: usageFor(size) },
    });
    const r: Report = await analyzeTranscript(
      fixture("subagent", [
        request("r1", 1000, [toolUse("a1", "Agent", { subagent_type: "maestro:reviewer", prompt: "PROMPTSECRET" })]),
        side("sa1", "sm1", 900000),
        side("sa2", "sm2", 950000),
        results(["a1", "r".repeat(200)]),
        request("r2", 1100, [text("ok")]),
      ])
    );
    expect(r.requests).toBe(2);
    expect(r.peak).toBe(1100);
    expect(r.growth).toBe(100);
    // One arrival, 100 increase: exact, not an estimate.
    expect(grp(r, "agent").rows).toEqual([{ name: "maestro:reviewer", tokens: 100, estimated: false }]);
    expect(r.subagents).toEqual([expect.objectContaining({ name: "agent ab12cd", requests: 2, peak: 950000 })]);
  });

  it("a file of only subagent lines reports that subagent's conversation", async () => {
    const side = (req: string, mid: string, size: number): Obj => ({
      type: "assistant",
      uuid: next(),
      isSidechain: true,
      agentId: "zz99",
      requestId: req,
      message: { id: mid, model: "claude-test", content: [text("a")], usage: usageFor(size) },
    });
    const r: Report = await analyzeTranscript(fixture("only-sub", [side("x1", "y1", 700), side("x2", "y2", 800)]));
    expect(r.conversation).toBe("subagent conversation (agent zz99)");
    expect(r.requests).toBe(2);
    expect(r.growth).toBe(100);
  });

  it("synthetic lines, malformed lines and repeated request keys do not count as requests", async () => {
    const r: Report = await analyzeTranscript(
      fixture("noise", [
        request("r1", 1000, [text("a")]),
        {
          type: "assistant",
          uuid: next(),
          message: {
            id: "syn",
            model: "<synthetic>",
            content: [text("No response requested.")],
            usage: usageFor(999999),
          },
        },
        "{not json",
        "[1,2,3]",
        "42",
        "",
        request("r1", 5000, [text("same request, second line")]),
        request("r2", 1200, [text("ok")]),
        request("r1", 7000, [text("an earlier key again")]),
      ])
    );
    expect(r.requests).toBe(2);
    expect(r.start).toBe(1000);
    expect(r.peak).toBe(1200);
    expect(r.final).toBe(1200);
    expect(r.growth).toBe(200);
    expect(r.malformed).toBe(3);
    expect(r.lines).toBe(8);
  });

  it("on a long mixed transcript the groups plus unattributed equal the measured growth", async () => {
    const N = 300;
    const sizes = Array.from({ length: N }, (_, i) => ((i + 1) % 60 === 0 ? 1000 : 2000 + (((i + 1) * 7919) % 1500)));
    let expectedGrowth = 0;
    let drops = 0;
    for (let i = 1; i < N; i++) {
      const d = sizes[i] - sizes[i - 1];
      if (d >= 0) expectedGrowth += d;
      else drops += 1;
    }
    const lines: Obj[] = [];
    for (let i = 0; i < N; i++) {
      const k = i + 1;
      const call =
        k % 3 === 0
          ? toolUse("x" + k, "Bash", { command: "echo " + k })
          : toolUse("x" + k, "Read", { file_path: "/src/f" + (k % 11) + ".ts" });
      lines.push(request("q" + k, sizes[i], [call], (k % 7) * 10));
      lines.push(results(["x" + k, "w".repeat(((k * 131) % 3000) + 1)]));
    }
    const r: Report = await analyzeTranscript(fixture("long", lines));
    expect(r.requests).toBe(N);
    expect(r.growth).toBe(expectedGrowth);
    expect(r.compactions).toHaveLength(drops);
    expect(r.unattributed).toBeGreaterThanOrEqual(0);
    expect(attributed(r) + r.unattributed).toBe(r.growth);
  });

  it("an increase with nothing seen to explain it is all unattributed", async () => {
    const r: Report = await analyzeTranscript(
      fixture("silent", [request("r1", 1000, [text("a")]), request("r2", 1500, [text("b")])])
    );
    expect(r.growth).toBe(500);
    expect(r.unattributed).toBe(500);
    expect(attributed(r)).toBe(0);
  });
});

// ---- names: the label grammar and the bounded line ---------------------------------------------------------------

describe("command labels: accepted and rejected forms", () => {
  it.each([
    ["FOO=1 node .claude/scripts/maestro-epic.cjs reports SECRET_ARG", "maestro-epic.cjs reports"],
    ['"$(evil)" x', "(other)"],
    ["cd /work/app && npm test", "npm"],
    ["cd /work/app && FOO=bar pnpm -r build", "pnpm"],
    ["just verify-stats", "just verify-stats"],
    ["just SHOUT", "just"],
    ["node /tmp/evil.js run", "node"],
    ["node lib/x.cjs run", "node"],
    ["node scripts/build.mjs Deploy", "build.mjs"],
    ["node scripts/build.mjs deploy-now --x", "build.mjs deploy-now"],
    ["node .claude/scripts/maestro-epic.cjs --json", "maestro-epic.cjs"],
    ["bun scripts/x.cjs sub", "x.cjs sub"],
    ["ls -la /secret | grep x", "ls"],
    ["echo hi\nrm -rf x", "echo"],
    ["/usr/bin/git status", "git"],
    ["git@host status", "(other)"],
    ["maestro-tool reports", "maestro-tool"],
    ["", "(other)"],
    ["cd /only", "(other)"],
  ])("%j -> %j", (command, label) => {
    expect(commandLabel(command)).toBe(label);
  });

  it("a program name at the 64-character limit is kept, one longer is (other)", () => {
    expect(commandLabel("a".repeat(64) + " x")).toBe("a".repeat(64));
    expect(commandLabel("a".repeat(65) + " x")).toBe("(other)");
  });

  it("a just recipe at the 40-character limit is kept, one longer is dropped to just", () => {
    expect(commandLabel("just " + "a".repeat(40))).toBe("just " + "a".repeat(40));
    expect(commandLabel("just " + "a".repeat(41))).toBe("just");
  });
});

describe("bounded, control-free names", () => {
  it("removes control and bidi characters and newlines, and collapses whitespace", () => {
    expect(safeName("a" + BIDI + "b\x07c\nd")).toBe("a b c d");
    expect(safeName("")).toBe("(unnamed)");
    expect(safeName(undefined)).toBe("(unnamed)");
  });

  it("caps a name at 80 characters, keeping the end of a path", () => {
    expect(safeName("x".repeat(200))).toHaveLength(80);
    expect(safeName("x".repeat(200))).toMatch(/…$/);
    const p = safeName("/" + "a".repeat(100) + "/end.md", { keepEnd: true });
    expect(p).toHaveLength(80);
    expect(p).toMatch(/^…/);
    expect(p).toMatch(/\/end\.md$/);
  });
});

// ---- the command line, as a real child process -------------------------------------------------------------------

describe("command line", () => {
  it("prints the start, the growth groups, unattributed, peak, final, requests and compactions for one transcript", () => {
    const file = fixture("cli-basic", basicLines());
    const r = run([file]);
    expect(r.status).toBe(0);
    expect(r.err).toBe("");
    expect(r.out).toContain("start: 1,000 tokens at the first request");
    expect(r.out).toContain("(system prompt, tool lists, skill lists, CLAUDE.md and the first messages together:");
    expect(r.out).toContain("growth after the start: 1,600 tokens");
    expect(r.out).toContain("/work/notes/plan.md");
    expect(r.out).toMatch(/unattributed\s+340/);
    expect(r.out).toContain("peak: 2,600   final: 2,600");
    expect(r.out).toContain("requests: 3");
    expect(r.out).toContain("compactions: none");
  });

  it("two paths print a comparison by group, one column each", () => {
    const a = fixture("cmp-a", basicLines());
    const b = fixture("cmp-b", [request("r1", 1000, [text("a")]), request("r2", 1300, [text("b")])]);
    const r = run([a, b]);
    expect(r.status).toBe(0);
    expect(r.out).toContain("== comparison by group (tokens) ==");
    expect(r.out).toMatch(/#1 .*cmp-a/);
    expect(r.out).toMatch(/#2 .*cmp-b/);
    const start = r.out.split("\n").find((l) => /^\s+start\s/.test(l)) ?? "";
    expect(start).toContain("1,000");
    expect(r.out).toMatch(/\n\s+growth\s/);
    expect(r.out).toMatch(/\n\s+compactions\s/);
  });

  it("a missing path: a clear message and exit 1; the other path is still reported", () => {
    const good = fixture("miss-good", basicLines());
    const missing = path.join(tmp, "no-such-transcript.jsonl");
    const r = run([good, missing]);
    expect(r.status).toBe(1);
    expect(r.err).toContain("context-report: cannot read");
    expect(r.err).toContain("no such file");
    expect(r.out).toContain("== " + path.basename(good) + " ==");
  });

  it("an empty file: a clear message and exit 1", () => {
    const empty = path.join(tmp, "empty.jsonl");
    fs.writeFileSync(empty, "");
    const r = run([empty]);
    expect(r.status).toBe(1);
    expect(r.err).toContain("is empty: nothing to report");
    expect(r.out).toBe("");
  });

  it("a file with no request holding token usage: a clear message and exit 1", () => {
    const r = run([fixture("no-usage", [userText("hello there")])]);
    expect(r.status).toBe(1);
    expect(r.err).toContain("holds no request with token usage (1 lines, 0 malformed)");
  });

  it("a directory: a clear message and exit 1", () => {
    const r = run([tmp]);
    expect(r.status).toBe(1);
    expect(r.err).toContain("not a regular file");
  });

  it("no arguments is a usage error (exit 2); --help prints usage and exits 0", () => {
    const none = run([]);
    expect(none.status).toBe(2);
    expect(none.err).toContain("usage: node scripts/context-report.mjs");
    expect(run(["--help"]).status).toBe(0);
  });

  it("a skill name with control characters prints as one clean line", () => {
    const file = fixture("ctrl", [
      request("r1", 1000, [toolUse("s1", "Skill", { skill: "pdf\x1b[31m\nFAKE" + BIDI + "END" })]),
      userText("x".repeat(400), { isMeta: true, sourceToolUseID: "s1" }),
      request("r2", 1400, [text("ok")]),
    ]);
    const r = run([file]);
    expect(r.status).toBe(0);
    expect(r.out).toContain("    pdf [31m FAKE END");
    const ctrl = [...r.all].filter((ch) => {
      const c = ch.charCodeAt(0);
      return (c < 32 && c !== 10) || (c >= 127 && c < 160);
    });
    expect(ctrl).toEqual([]);
    expect(r.all).not.toContain(BIDI);
  });

  it("writes no file and leaves the transcript untouched", () => {
    const file = fixture("readonly", basicLines());
    const work = path.join(tmp, "work-readonly");
    fs.mkdirSync(work);
    const before = tree(tmp);
    const r = run([file, file], work);
    expect(r.status).toBe(0);
    expect(tree(tmp)).toEqual(before);
    expect(fs.readdirSync(work)).toEqual([]);
  });

  it("is run by just context-report from the caller's folder, with a relative path", () => {
    const version = spawnSync("just", ["--version"], { encoding: "utf8" });
    expect(version.status).toBe(0);
    const file = fixture("just-rel", basicLines());
    const r = spawnSync("just", ["--justfile", path.join(ROOT, "justfile"), "context-report", path.basename(file)], {
      cwd: tmp,
      encoding: "utf8",
      env: { PATH: process.env.PATH ?? "", HOME: tmp },
    });
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout).toContain("== " + path.basename(file) + " ==");
    expect(r.stdout).toContain("start: 1,000 tokens at the first request");
  });

  it("the script reads with a stream and makes no network call (source check)", () => {
    const src = fs.readFileSync(SCRIPT, "utf8");
    expect(src).toContain("createReadStream");
    expect(src).not.toMatch(/readFileSync|readFile\(/);
    expect(src).not.toMatch(/from "node:(net|http|https|dgram|tls)"|\bfetch\(/);
  });
});

// ---- privacy: planted text never printed -------------------------------------------------------------------------

describe("privacy", () => {
  const PLANTED = [
    "PLANTED_MSG_7f3a",
    "PLANTED_MODEL_1b2c",
    "PLANTED_OUT_9c1e",
    "PLANTED_FILE_b2d4",
    "PLANTED_ARG_e5f6",
    "PLANTED_ENV_0a9b",
    "PLANTED_PROMPT_a7d8",
    "PLANTED_HOOK_c3f9",
    "PLANTED_SKILL_d4e0",
    "PLANTED_CODE_6e7f",
    "PLANTED_SUBOUT_2d3c",
  ];

  it("planted text in messages, tool output, file content, command arguments and attachments is never printed", () => {
    const file = fixture("privacy", [
      userText("PLANTED_MSG_7f3a please read my notes"),
      request(
        "p1",
        1000,
        [
          text("PLANTED_MODEL_1b2c here is my reasoning"),
          toolUse("b1", "Bash", { command: "FOO=PLANTED_ENV_0a9b npm run build -- --token=PLANTED_ARG_e5f6" }),
          toolUse("r1", "Read", { file_path: "/work/private/notes.md" }),
          toolUse("g1", "Agent", { subagent_type: "general-purpose", prompt: "PLANTED_PROMPT_a7d8" }),
          toolUse("n1", "Bash", { command: "node scripts/tool.mjs PLANTED_ARG_e5f6" }),
          toolUse("o1", "REPL", { code: "PLANTED_CODE_6e7f" }),
        ],
        20
      ),
      {
        type: "assistant",
        uuid: next(),
        isVirtual: true,
        message: {
          id: "v9",
          model: "<synthetic>",
          content: [toolUse("i9", "Bash", { command: "curl PLANTED_ARG_e5f6" })],
        },
      },
      results(["b1", "PLANTED_OUT_9c1e ".repeat(10)]),
      results(["r1", "PLANTED_FILE_b2d4 ".repeat(20)]),
      results(["n1", "ok"]),
      results(["g1", "PLANTED_SUBOUT_2d3c ".repeat(5)]),
      results(["o1", "PLANTED_CODE_6e7f ".repeat(5)]),
      {
        type: "attachment",
        uuid: next(),
        attachment: { type: "hook_additional_context" },
        rendered: "PLANTED_HOOK_c3f9 hook body",
      },
      request("p1b", 1000, [toolUse("k1", "Skill", { skill: "pdf" })]),
      userText("PLANTED_SKILL_d4e0 the skill body", { isMeta: true, sourceToolUseID: "k1" }),
      request("p2", 2000, [text("end")]),
    ]);
    const planted = fs.readFileSync(file, "utf8");
    for (const p of PLANTED) expect(planted).toContain(p); // the fixture really carries them
    const r = run([file]);
    expect(r.status).toBe(0);
    for (const p of PLANTED) expect(r.all).not.toContain(p);
    // The names that may appear are still there: the program, the script, the agent type, the inner call name.
    expect(r.out).toContain("npm");
    expect(r.out).toContain("tool.mjs");
    expect(r.out).toContain("general-purpose");
    expect(r.out).toContain("Bash 1");
  });
});

// ---- round 2: own-script labels, attachments without a rendered field, the 2x cap ---------------------------------

const groupRow = (r: Report, id: string, name: string) =>
  r.groups.find((g) => g.id === id)?.rows.find((x) => x.name === name);

describe("round 2: own-script command labels", () => {
  it.each([
    ["node scripts/x.js sub", "x.js sub"],
    ["node scripts/x.cjs sub", "x.cjs sub"],
    ["node scripts/x.mjs", "x.mjs"],
    ["./scripts/x.mjs sub", "x.mjs sub"],
    ["scripts/x.cjs sub", "x.cjs sub"],
    ["node /tmp/scripts/x.js sub", "x.js sub"],
    ["bun scripts/x.js sub", "x.js sub"],
    ["maestro-epic.js status", "maestro-epic.js status"],
    ["bun maestro-epic.js status", "maestro-epic.js status"],
    ["node scripts/x.js Deploy", "x.js"],
    ["node scripts/x.js -x", "x.js"],
    ["node scripts/x.js " + "a".repeat(40), "x.js " + "a".repeat(40)],
    ["node scripts/x.js " + "a".repeat(41), "x.js"],
    ["node scripts/x$y.mjs sub", "node"],
    ["node scripts/x.ts sub", "node"],
    ["node lib/x.js sub", "node"],
    ["node lib/x.mjs sub", "node"],
    ["node scripts/x.json sub", "node"],
    ["node scripts/my tool.mjs", "node"],
    ["bun lib/x.mjs", "bun"],
    ["maestro-x.json", "maestro-x.json"],
  ])("%j -> %j", (command, label) => {
    expect(commandLabel(command)).toBe(label);
  });
});

describe("round 2: attachments and the 2x cap", () => {
  it("an attachment with no rendered field is not credited: its increase stays unattributed", async () => {
    const r: Report = await analyzeTranscript(
      fixture("att-no-rendered", [
        request("r1", 1000, [text("a")]),
        { type: "attachment", uuid: next(), attachment: { type: "queued_command" } },
        request("r2", 1400, [text("b")]),
      ])
    );
    expect(r.growth).toBe(400);
    expect(r.unattributed).toBe(400);
    expect(groupRow(r, "system", "queued_command")).toBeUndefined();
  });

  it("a rendered attachment is credited to its type, from the rendered text", async () => {
    const r: Report = await analyzeTranscript(
      fixture("att-rendered", [
        request("r1", 1000, [text("a")]),
        {
          type: "attachment",
          uuid: next(),
          attachment: { type: "hook_additional_context" },
          rendered: "x".repeat(400),
        },
        request("r2", 1100, [text("b")]),
      ])
    );
    const row = groupRow(r, "system", "hook_additional_context");
    expect(row?.tokens).toBe(100);
    expect(row?.estimated).toBe(false);
    expect(r.unattributed).toBe(0);
  });

  it("a rendered attachment with no type is named attachment", async () => {
    const r: Report = await analyzeTranscript(
      fixture("att-untyped", [
        request("r1", 1000, [text("a")]),
        { type: "attachment", uuid: next(), attachment: {}, rendered: "y".repeat(40) },
        request("r2", 1010, [text("b")]),
      ])
    );
    expect(groupRow(r, "system", "attachment")?.tokens).toBe(10);
  });

  it("an image in a rendered attachment counts as the fixed image size, whatever its bytes", async () => {
    const r: Report = await analyzeTranscript(
      fixture("att-image", [
        request("r1", 1000, [text("a")]),
        {
          type: "attachment",
          uuid: next(),
          attachment: { type: "image_paste" },
          rendered: [{ type: "image", source: { data: "z".repeat(1000000) } }],
        },
        request("r2", 2600, [text("b")]),
      ])
    );
    expect(groupRow(r, "system", "image_paste")?.tokens).toBe(1600);
  });

  it("a meta message with no source tool and no command before it is a meta message", async () => {
    const r: Report = await analyzeTranscript(
      fixture("meta-plain", [
        request("r1", 1000, [text("a")]),
        userText("m".repeat(400), { isMeta: true }),
        request("r2", 1100, [text("b")]),
      ])
    );
    expect(groupRow(r, "system", "meta message")?.tokens).toBe(100);
  });

  it("one arrival is credited at most twice its estimate; the part beyond that is unattributed", async () => {
    const r: Report = await analyzeTranscript(
      fixture("cap", [
        request("r1", 1000, [toolUse("t1", "Read", { file_path: "/a.ts" })]),
        results(["t1", "q".repeat(400)]),
        request("r2", 2000, [text("b")]),
      ])
    );
    const row = groupRow(r, "read", "/a.ts");
    expect(row?.tokens).toBe(200);
    expect(row?.estimated).toBe(true);
    expect(r.unattributed).toBe(800);
    expect(r.growth).toBe(1000);
  });
});
