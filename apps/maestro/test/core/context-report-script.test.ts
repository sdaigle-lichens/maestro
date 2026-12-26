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
import {
  analyzeTranscript,
  classifyCommand,
  commandLabel,
  messageKind,
  safeName,
} from "../../../../scripts/context-report.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const SCRIPT = path.join(ROOT, "scripts", "context-report.mjs");
const BIDI = String.fromCodePoint(0x202e);

interface Row {
  name: string;
  tokens: number;
  estimated: boolean;
  loads?: number;
  files?: number;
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
  innerCommands: { name: string; count: number }[];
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
    expect(grp(r, "skill").rows).toEqual([{ name: "pdf", tokens: 100, estimated: true, loads: 1 }]);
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
    ["node /tmp/evil.js run", "evil.js"],
    ["node lib/x.cjs run", "x.cjs"],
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
    ["node lib/x.js sub", "x.js"],
    ["node lib/x.mjs sub", "x.mjs"],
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
    expect(groupRow(r, "system", "meta message: other")?.tokens).toBe(100);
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

// ---- 409: file reads by path, node and loop labels, message kinds, skill loads, inner commands --------------------

const rowNames = (r: Report, id: string) => grp(r, id).rows.map((x) => x.name);
const sum = (r: Report) => attributed(r) + r.unattributed;

describe("409: read commands are broken down by plain file path", () => {
  it.each([
    ["cat /a/b.md", [["cat", "/a/b.md"]]],
    ["cd /w && cat x.md", [["cat", "x.md"]]],
    ["sed -n '1,80p' /x/y.md", [["sed", "/x/y.md"]]],
    ["head -n 20 a.md 2>/dev/null", [["head", "a.md"]]],
    ["tail -5 log.txt 2>&1", [["tail", "log.txt"]]],
    ["grep -rn PATTERN src/", [["grep", "src/"]]],
    [
      "grep -e PAT f1 f2",
      [
        ["grep", "f1"],
        ["grep", "f2"],
      ],
    ],
    ["grep --exclude-dir node_modules PAT f", [["grep", "f"]]],
    ["rg --files src", [["rg", "src"]]],
    ["awk '{print $1}' f.txt", [["awk", "f.txt"]]],
    [
      "cat a b | grep x | head -3",
      [
        ["cat", "a"],
        ["cat", "b"],
      ],
    ],
    [
      "cat a && head -n 2 b",
      [
        ["cat", "a"],
        ["head", "b"],
      ],
    ],
    ["FOO=1 cat a", [["cat", "a"]]],
    ['cat "/q/plain.md"', [["cat", "/q/plain.md"]]],
  ])("%j reads %j", (command, files) => {
    expect(classifyCommand(command).files).toEqual(files.map(([program, p]) => ({ program, path: p })));
  });

  it.each([
    ['cat "a b"', "cat"],
    ["cat $X", "cat"],
    ["cat > out", "cat"],
    ["cat a > out", "cat"],
    ["cat < in", "cat"],
    ["cat <<EOF\nx\nEOF", "cat"],
    ["cat $(ls)", "cat"],
    ["cat `ls`", "cat"],
    ["cat *.md", "cat"],
    ["cat -", "cat"],
    ["(cat a)", "cat"],
    ["sed -i s/a/b/ f", "sed"],
    ["grep pattern", "grep"],
    ["grep --unknown-flag x f", "grep"],
    ["cat 'unterminated", "cat"],
  ])("%j names no file (label %j)", (command, label) => {
    const c = classifyCommand(command);
    expect(c.files).toBeNull();
    expect(c.label).toBe(label);
  });

  it.each([
    ["cat a && npm test", "cat (mixed)"],
    ["npm test; cat a", "npm (mixed)"],
    ["cat a | node", "cat (mixed)"],
    ["echo hi && ls", "echo"],
  ])("%j -> %j", (command, label) => {
    expect(classifyCommand(command)).toMatchObject({ label, files: null });
  });
});

describe("409: node and loop labels", () => {
  it.each([
    ["node -e 'x'", "node (inline)"],
    ["node --eval=x", "node (inline)"],
    ["node -p 1", "node (inline)"],
    ["node", "node (stdin)"],
    ["node -", "node (stdin)"],
    ["node < x.js", "node (stdin)"],
    ["node <<'EOF'\nconsole.log(1)\nEOF", "node (stdin)"],
    ["node --version", "node"],
    ["node -r ./hook.js app.js", "node"],
    ["node --no-warnings tool.mjs x", "tool.mjs"],
    ['node "/tmp/x.js"', "node"],
    ["node $F", "node"],
    ["node scripts/my tool.mjs", "node"],
    ['for f in a b; do cat "$f"; done', "for (cat)"],
    ["cd /w && for f in *; do\n wc -l $f\ndone", "for (wc)"],
    ["while read l; do X=1 grep x $l; done < f", "while (grep)"],
    ["for f in a; do $f; done", "for"],
  ])("%j -> %j", (command, label) => {
    expect(commandLabel(command)).toBe(label);
  });
});

describe("409: message kinds come from a closed list", () => {
  it.each([
    ['<channel source="epic" kind="report">', false, "channel event"],
    ["<task-notification>\n<task-id>", false, "task notification"],
    ['<teammate-message teammate_id="x">', false, "teammate message"],
    ['<event kind="repl-eval">', false, "Code Mode event"],
    ["<command-name>/x</command-name>", false, "typed command"],
    ["Caveat: The messages below", false, "local command"],
    ["<local-command-stdout>", false, "local command"],
    ["<system-reminder>", false, "system reminder"],
    ["Base directory for this skill: /x", false, "skill text"],
    ["please fix it", true, "typed user text"],
    ["please fix it", false, "other"],
    ["<unknown-tag>", true, "other"],
    ["", true, "other"],
  ])("%j (typed %j) -> %j", (t, typed, kind) => {
    expect(messageKind(t, typed)).toBe(kind);
  });

  it("queued commands and meta messages are named by kind, an unknown shape as other, never by text", async () => {
    const queued = (prompt: unknown, origin: Obj = { kind: "unclassified" }): Obj => ({
      type: "attachment",
      uuid: next(),
      attachment: { type: "queued_command", prompt, origin, isMeta: true },
      rendered: [{ content: "r".repeat(400) }],
    });
    const r: Report = await analyzeTranscript(
      fixture("kinds", [
        request("r1", 1000, [text("a")]),
        queued('<channel source="epic" kind="note">PLANTED_Q1</channel>'),
        queued([{ type: "text", text: "<task-notification>PLANTED_Q2" }]),
        queued("PLANTED_Q3 typed text", { kind: "human" }),
        queued({ weird: "PLANTED_Q4" }, { kind: "something-new" }),
        userText('<teammate-message teammate_id="t">PLANTED_Q5', { isMeta: true }),
        userText("PLANTED_Q6 unknown meta", { isMeta: true }),
        request("r2", 1600, [text("b")]),
      ])
    );
    expect(rowNames(r, "system").sort()).toEqual([
      "meta message: other",
      "meta message: teammate message",
      "queued_command: channel event",
      "queued_command: other",
      "queued_command: task notification",
      "queued_command: typed user text",
    ]);
    expect(JSON.stringify(r)).not.toMatch(/PLANTED_Q/);
    expect(sum(r)).toBe(r.growth);
  });
});

describe("409: skill loads", () => {
  it("one Skill call with both arrivals is one load; a typed command is one load, merged only on the same full name", async () => {
    const r: Report = await analyzeTranscript(
      fixture("loads", [
        request("r1", 1000, [toolUse("k1", "Skill", { skill: "maestro:maestro-manager" })]),
        results(["k1", "Launching skill"]),
        userText("Base directory for this skill: x".repeat(10), { isMeta: true, sourceToolUseID: "k1" }),
        request("r2", 1300, [text("b")]),
        userText("<command-name>/maestro:maestro-manager</command-name>"),
        userText("Base directory for this skill: y".repeat(10), { isMeta: true }),
        request("r3", 1600, [text("c")]),
        userText("<command-name>/maestro-manager</command-name>"),
        userText("Base directory for this skill: z".repeat(10), { isMeta: true }),
        request("r4", 1900, [toolUse("k2", "Skill", { skill: "pdf" })]),
        {
          type: "user",
          uuid: next(),
          message: {
            role: "user",
            content: [{ type: "tool_result", tool_use_id: "k2", content: "Unknown skill", is_error: true }],
          },
        },
        request("r5", 1950, [text("d")]),
      ])
    );
    const skills = grp(r, "skill").rows;
    expect(skills.find((x) => x.name === "maestro:maestro-manager")?.loads).toBe(2);
    expect(skills.find((x) => x.name === "maestro-manager")?.loads).toBe(1);
    expect(skills.find((x) => x.name === "pdf")?.loads).toBe(0);
    expect(sum(r)).toBe(r.growth);
  });

  it("a load just before a compaction still counts, with no tokens", async () => {
    const r: Report = await analyzeTranscript(
      fixture("load-compact", [
        request("r1", 5000, [toolUse("k1", "Skill", { skill: "pdf" })]),
        results(["k1", "Launching skill"]),
        userText("s".repeat(4000), { isMeta: true, sourceToolUseID: "k1" }),
        request("r2", 3000, [text("after")]),
      ])
    );
    expect(grp(r, "skill").rows).toEqual([{ name: "pdf", tokens: 0, estimated: false, loads: 1 }]);
    expect(
      run([
        fixture("load-compact-cli", [
          request("r1", 5000, [toolUse("k1", "Skill", { skill: "pdf" })]),
          results(["k1", "Launching skill"]),
          request("r2", 3000, [text("after")]),
        ]),
      ]).out
    ).toContain("pdf (1 load)");
  });
});

describe("409: command file rows, the equal split and the fold", () => {
  it("several files share one size equally, as an estimate; totals still equal the growth", async () => {
    const r: Report = await analyzeTranscript(
      fixture("split", [
        request("r1", 1000, [toolUse("b1", "Bash", { command: "cat /w/a.md /w/b.md /w/c.md | grep -v x" })]),
        results(["b1", "x".repeat(12000)]),
        request("r2", 4001, [text("ok")]),
      ])
    );
    expect(grp(r, "command").rows).toEqual([
      { name: "cat /w/a.md", tokens: 1001, estimated: true },
      { name: "cat /w/b.md", tokens: 1000, estimated: true },
      { name: "cat /w/c.md", tokens: 1000, estimated: true },
    ]);
    expect(sum(r)).toBe(r.growth);
  });

  it("file rows under 1,000 tokens fold into one other files row per program", async () => {
    const r: Report = await analyzeTranscript(
      fixture("fold", [
        request("r1", 1000, [
          toolUse("b1", "Bash", { command: "cat /w/small1.md" }),
          toolUse("b2", "Bash", { command: "cat /w/small2.md" }),
          toolUse("b3", "Bash", { command: "sed -n 1p /w/big.md" }),
          toolUse("b4", "Bash", { command: "cat a && npm test" }),
        ]),
        results(["b1", "x".repeat(400)], ["b2", "x".repeat(800)], ["b3", "x".repeat(8000)], ["b4", "x".repeat(400)]),
        request("r2", 1000 + 2400, [text("ok")]),
      ])
    );
    expect(grp(r, "command").rows).toEqual([
      { name: "sed /w/big.md", tokens: 2000, estimated: true },
      { name: "cat other files", tokens: 300, estimated: true, files: 2 },
      { name: "cat (mixed)", tokens: 100, estimated: true },
    ]);
    expect(sum(r)).toBe(r.growth);
  });

  it("the totals of the existing basic fixture do not change", async () => {
    const r: Report = await analyzeTranscript(fixture("basic-409", basicLines()));
    expect(r.groups.map((g) => [g.id, g.tokens])).toEqual([
      ["skill", 0],
      ["command", 200],
      ["read", 1000],
      ["tool", 0],
      ["system", 0],
      ["agent", 0],
      ["user", 0],
      ["output", 60],
    ]);
  });
});

describe("409: Code Mode inner Bash calls", () => {
  it("are listed by safe label with counts and no token figure; the line says their output is under REPL/Poll", () => {
    const file = fixture("inner-cmds", [
      request("r1", 1000, [toolUse("o1", "REPL", { code: "x" })]),
      {
        type: "assistant",
        uuid: next(),
        isVirtual: true,
        message: {
          id: "v1",
          model: "<synthetic>",
          content: [
            toolUse("i1", "Bash", { command: "cat /secret/PLANTED_IN1.md" }),
            toolUse("i2", "Bash", { command: "cat /other.md" }),
            toolUse("i3", "Bash", { command: "node -e 'PLANTED_IN2'" }),
          ],
        },
      },
      results(["o1", "q".repeat(400)]),
      request("r2", 1100, [text("ok")]),
    ]);
    const r = run([file]);
    expect(r.status).toBe(0);
    expect(r.out).toContain("counted under REPL/Poll");
    expect(r.out).toContain("cat 2, node (inline) 1");
    expect(r.all).not.toMatch(/PLANTED_IN/);
  });
});

describe("409: privacy of the new labels", () => {
  it("a secret in a sed script, grep pattern, heredoc, redirect target, substitution, variable, env assignment or spaced quoted operand is never printed", () => {
    const S = "PLANTEDSECRET";
    const commands = [
      "sed -n 's/" + S + "/x/p' /w/a.md",
      "grep " + S + " /w/b.md",
      "grep -e " + S + " /w/c.md",
      "cat <<EOF\n" + S + "\nEOF",
      "cat /w/d.md > /tmp/" + S,
      "cat /w/e.md 2> /tmp/" + S,
      "cat $(echo " + S + ")",
      "cat $" + S,
      S + "=1 cat /w/f.md",
      'cat "/w/' + S + ' x.md"',
      "node /dir" + S + "/run.js " + S,
      "node -e '" + S + "'",
      "node <<'EOF'\n" + S + "\nEOF",
      "for f in " + S + "; do cat $f; done",
      "cat /w/g.md && echo " + S,
      "awk '/" + S + "/' /w/h.md",
    ];
    const lines: Obj[] = [];
    commands.forEach((c, k) => {
      lines.push(request("r" + k, 1000 + k * 100, [toolUse("b" + k, "Bash", { command: c })]));
      lines.push(results(["b" + k, "x".repeat(400)]));
    });
    lines.push({
      type: "assistant",
      uuid: next(),
      isVirtual: true,
      message: {
        id: "v",
        model: "<synthetic>",
        content: commands.map((c, k) => toolUse("i" + k, "Bash", { command: c })),
      },
    });
    lines.push(request("rz", 1000 + commands.length * 100, [text("end")]));
    for (const c of commands) expect(c).toContain(S);
    const r = run([fixture("privacy-409", lines)]);
    expect(r.status).toBe(0);
    expect(r.all).not.toContain(S);
    expect(r.out).toContain("run.js");
  });
});

describe("409 QA: edges the hints did not name", () => {
  it("a typed command is not credited to a channel meta that follows it", async () => {
    const r: Report = await analyzeTranscript(
      fixture("typed-then-channel", [
        request("r1", 1000, [text("a")]),
        userText("<command-name>/maestro:maestro-manager</command-name>"),
        userText('<channel source="epic" kind="note">PLANTED_T1</channel>', { isMeta: true }),
        request("r2", 1400, [text("b")]),
      ])
    );
    expect(rowNames(r, "skill")).toEqual([]);
    expect(rowNames(r, "system")).toContain("meta message: channel event");
    expect(JSON.stringify(r)).not.toMatch(/PLANTED_T1/);
    expect(sum(r)).toBe(r.growth);
  });

  it("a typed command followed by local command output is not a skill load", async () => {
    const r: Report = await analyzeTranscript(
      fixture("typed-then-local", [
        request("r1", 1000, [text("a")]),
        userText("<command-name>/clear</command-name>"),
        userText("<local-command-stdout>PLANTED_T2</local-command-stdout>", { isMeta: true }),
        request("r2", 1200, [text("b")]),
      ])
    );
    expect(rowNames(r, "skill")).toEqual([]);
    expect(JSON.stringify(r)).not.toMatch(/PLANTED_T2/);
    expect(sum(r)).toBe(r.growth);
  });

  it("a queued command with no prompt falls back to its rendered text", async () => {
    const r: Report = await analyzeTranscript(
      fixture("queued-no-prompt", [
        request("r1", 1000, [text("a")]),
        {
          type: "attachment",
          uuid: next(),
          attachment: { type: "queued_command", origin: { kind: "unclassified" } },
          rendered: [{ content: '<channel source="x">PLANTED_Q7</channel>' }],
        },
        request("r2", 1400, [text("b")]),
      ])
    );
    expect(rowNames(r, "system")).toEqual(["queued_command: channel event"]);
    expect(JSON.stringify(r)).not.toMatch(/PLANTED_Q7/);
    expect(sum(r)).toBe(r.growth);
  });

  it("a file row of exactly 1,000 tokens is not folded; one under it is", async () => {
    const r: Report = await analyzeTranscript(
      fixture("fold-edge", [
        request("r1", 1000, [
          toolUse("b1", "Bash", { command: "cat /w/exact.md" }),
          toolUse("b2", "Bash", { command: "cat /w/under.md" }),
        ]),
        results(["b1", "x".repeat(4000)], ["b2", "x".repeat(3996)]),
        request("r2", 2999, [text("ok")]),
      ])
    );
    expect(grp(r, "command").rows).toEqual([
      { name: "cat /w/exact.md", tokens: 1000, estimated: true },
      { name: "cat other files", tokens: 999, estimated: true, files: 1 },
    ]);
    expect(sum(r)).toBe(r.growth);
  });

  it("a Code Mode session with no inner Bash call prints no inner Bash line", () => {
    const file = fixture("inner-read-only", [
      request("r1", 1000, [toolUse("o1", "REPL", { code: "x" })]),
      {
        type: "assistant",
        uuid: next(),
        isVirtual: true,
        message: { id: "v1", model: "<synthetic>", content: [toolUse("i1", "Read", { file_path: "/a.md" })] },
      },
      results(["o1", "q".repeat(400)]),
      request("r2", 1100, [text("ok")]),
    ]);
    const r = run([file]);
    expect(r.status).toBe(0);
    expect(r.out).toContain("Code Mode inner calls");
    expect(r.out).not.toContain("by command");
  });

  it("planted secrets in the remaining listed places and in node and loop labels are never printed", () => {
    const S = "PLANTEDSECRET";
    const commands = [
      "S=" + S + " node -e 'x'",
      "node -r /w/" + S + ".cjs run.cjs",
      "cat /w/a.md &> /tmp/" + S,
      "cat <<< " + S,
      "cat $'/w/" + S + "'",
      "grep -f /w/" + S + ".txt /w/b.md",
      "sed -f /w/" + S + ".sed /w/c.md",
      "head -n " + S + " /w/d.md",
      'for f in a; do cat "$f" > /tmp/' + S + "; done",
      "node --eval=" + S,
      "cat /w/a.md | grep " + S + " > /tmp/" + S,
    ];
    const lines: Obj[] = [];
    commands.forEach((c, k) => {
      lines.push(request("r" + k, 1000 + k * 2000, [toolUse("b" + k, "Bash", { command: c })]));
      lines.push(results(["b" + k, "x".repeat(8000)]));
    });
    lines.push({
      type: "assistant",
      uuid: next(),
      isVirtual: true,
      message: {
        id: "v",
        model: "<synthetic>",
        content: commands.map((c, k) => toolUse("i" + k, "Bash", { command: c })),
      },
    });
    lines.push(request("rz", 1000 + commands.length * 2000, [text("end")]));
    for (const c of commands) expect(c).toContain(S);
    const r = run([fixture("privacy-409-more", lines)]);
    expect(r.status).toBe(0);
    expect(r.all).not.toContain(S);
    expect(r.out).toContain("grep /w/b.md");
    expect(r.out).toContain("sed /w/c.md");
    expect(r.out).toContain("head /w/d.md");
    expect(r.out).toContain("node (inline)");
  });

  it("the header says Code Mode inner output is counted under REPL/Poll and that estimates are marked", () => {
    const head = fs.readFileSync(SCRIPT, "utf8").split("\n").slice(0, 80).join("\n");
    expect(head).toContain("REPL/Poll");
    expect(head).toMatch(/estimate/);
  });
});

describe("409 QA: the cap and duplicate paths", () => {
  it("the 2x cap with files credits each file at twice its estimate and leaves the rest unattributed", async () => {
    const r: Report = await analyzeTranscript(
      fixture("cap-files", [
        request("r1", 1000, [toolUse("b1", "Bash", { command: "cat /w/a.md" })]),
        results(["b1", "x".repeat(400)]),
        request("r2", 2000, [text("ok")]),
      ])
    );
    expect(grp(r, "command").rows).toEqual([{ name: "cat other files", tokens: 200, estimated: true, files: 1 }]);
    expect(r.unattributed).toBe(800);
    expect(sum(r)).toBe(r.growth);
  });

  it("a path named twice in one command is credited once per occurrence", async () => {
    const r: Report = await analyzeTranscript(
      fixture("dup-path", [
        request("r1", 1000, [toolUse("b1", "Bash", { command: "cat /w/a.md /w/a.md" })]),
        results(["b1", "x".repeat(4000)]),
        request("r2", 3000, [text("ok")]),
      ])
    );
    expect(grp(r, "command").rows).toEqual([{ name: "cat /w/a.md", tokens: 2000, estimated: true }]);
    expect(sum(r)).toBe(r.growth);
  });
});

describe("409 round 2: assignment-shaped operands of read commands are never printed", () => {
  it.each([
    "awk '{print}' /w/a.md X=PLANTEDASSIGN",
    "awk -f prog.awk X=PLANTEDASSIGN /w/a.md",
    "cat /w/a.md X=PLANTEDASSIGN",
    "grep pat /w/a.md TOKEN=PLANTEDASSIGN",
    "head -n 3 X=PLANTEDASSIGN",
  ])("%j names no file", (command) => {
    const c = classifyCommand(command);
    expect(c.files).toBeNull();
    expect(JSON.stringify(c)).not.toContain("PLANTEDASSIGN");
  });

  it("in a top-level call, a for loop and an inner Code Mode call, the planted assignment is never printed", () => {
    const S = "PLANTEDASSIGN";
    const commands = [
      "awk '{print}' /w/a.md X=" + S,
      "cat /w/b.md X=" + S,
      "for f in a; do awk '{print}' $f X=" + S + "; done",
      "for f in a; do cat $f X=" + S + "; done",
    ];
    const lines: Obj[] = [];
    commands.forEach((c, k) => {
      lines.push(request("a" + k, 1000 + k * 2000, [toolUse("b" + k, "Bash", { command: c })]));
      lines.push(results(["b" + k, "x".repeat(8000)]));
    });
    lines.push({
      type: "assistant",
      uuid: next(),
      isVirtual: true,
      message: {
        id: "v",
        model: "<synthetic>",
        content: commands.map((c, k) => toolUse("i" + k, "Bash", { command: c })),
      },
    });
    lines.push(request("az", 1000 + commands.length * 2000, [text("end")]));
    const file = fixture("assign-409", lines);
    const r = run([file]);
    expect(r.status).toBe(0);
    expect(r.all).not.toContain(S);
    expect(r.out).toContain("for (awk)");
    expect(r.out).toContain("for (cat)");
    expect(r.out).toContain("counted under REPL/Poll");
  });
});
