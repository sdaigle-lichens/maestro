#!/usr/bin/env node
// context-report.mjs: what filled a Claude Code session's context, read from its transcript.
//
//   node scripts/context-report.mjs <transcript.jsonl> [<transcript.jsonl> ...]
//   just context-report <transcript.jsonl> [...]
//
// A read-only measurement tool for this repository's developers (not part of the published plugin).
// It writes no file, opens no network connection, registers no hook and keeps no history. It prints
// SIZES AND NAMES ONLY: never message text, tool output, file content or full command text.
//
// Where transcripts are
//   - A session on the host: ~/.claude/projects/<key>/<session-id>.jsonl, where <key> is the folder the
//     session started in with every character outside [A-Za-z0-9] replaced by "-". A subagent's own
//     traffic is in ~/.claude/projects/<key>/<session-id>/subagents/agent-<id>.jsonl; give that file to
//     report the subagent itself.
//   - A Docker worker: kept on the host under ~/.cache/maestro/workers/<project>-<hash8>/<worker-name>/
//     (mounted in the container as /home/worker/.claude/projects/<key>/), same layout as above.
//   The sandbox stops a session on the host from reading these: run the script yourself with "!".
//
// Method
//   - The context size of a request is input_tokens + cache_read_input_tokens + cache_creation_input_tokens
//     of its assistant line. Lines whose model is "<synthetic>" are no request. Several lines of one request
//     (same requestId, else same message.id) are counted once.
//   - The start is the size at the first request: system prompt, tool lists, skill lists, CLAUDE.md and the
//     first messages together. The transcript does not let them be separated, so they are not.
//   - Measured growth is the increase between consecutive requests. What arrived between two requests (tool
//     results, user messages, hook and system text, and the model's own output of the earlier request) shares
//     that increase. Several arrivals split it by their estimated size (characters / 4; the model's output by
//     its output_tokens), and a split figure is marked "~". Each arrival is credited at most 2x its estimate
//     (dense text such as code runs nearer 2 characters a token than 4); the part of an increase beyond that
//     cap goes to "unattributed", as does an increase with nothing seen to explain it. Groups plus
//     unattributed equal the growth.
//   - A drop in size is a compaction or a clear: it is reported and the running total restarts from the new
//     size; it is never a negative growth.
//   - Code Mode: a worker's calls go through an outer REPL tool (and Poll for its later output). The outer
//     call's result is credited; the inner calls are logged as "<synthetic>" assistant lines with virtual
//     results that are not sent to the model, so they are listed as names only. A skill an inner call loads
//     does enter the context (as a meta message naming the call) and is credited to the skill.
//   - Lines of a subagent (isSidechain) are excluded from the main conversation and summarised apart. A file
//     holding only subagent lines (a subagents/agent-*.jsonl) is reported as that subagent's conversation.
//
// Limits
//   - Every split is an estimate; so is anything the transcript leaves out (a system reminder added to a
//     message, a tool list change) which lands in unattributed or inflates the arrival it came with.
//   - The agent group is not complete: only a direct Agent/Task tool result is credited to the agent's name.
//     A background agent's completion notification is counted under user messages or hook/system text (meta
//     message), and an agent started inside Code Mode reaches the context through the REPL/Poll result.
//   - Earlier thinking the API drops from the context still counts as model output when it was produced.
//   - Command labels are the program name, a just recipe, or for this project's own scripts the script name
//     and subcommand; anything else in a command line is never printed.
//   - A malformed line is skipped and counted. Reading is streamed, a line at a time.

import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import { fileURLToPath } from "node:url";

export const GROUPS = [
  ["skill", "skills"],
  ["command", "commands"],
  ["read", "file reads"],
  ["tool", "other tool results"],
  ["system", "hook/system text"],
  ["agent", "agent results"],
  ["user", "user messages"],
  ["output", "model output"],
];
const CHARS_PER_TOKEN = 4;
// An arrival is credited at most this many times its estimate: dense text (code, JSON) runs nearer 2 characters a
// token than 4. What an increase holds beyond that is left unattributed rather than pinned on what was seen.
const MAX_SCALE = 2;
const IMAGE_CHARS = 1600 * CHARS_PER_TOKEN; // an image block counts as about 1,600 tokens
const NAME_MAX = 80;
const SEP = "\x00";

/** One bounded line: control and format characters removed, whitespace collapsed, at most NAME_MAX chars. */
export function safeName(value, { keepEnd = false } = {}) {
  const s = String(value ?? "")
    .replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!s) return "(unnamed)";
  if (s.length <= NAME_MAX) return s;
  return keepEnd ? "…" + s.slice(s.length - NAME_MAX + 1) : s.slice(0, NAME_MAX - 1) + "…";
}

const WORD = /^[A-Za-z0-9][A-Za-z0-9._+-]{0,63}$/;
const SUBCOMMAND = /^[a-z][a-z0-9-]{0,39}$/;
const OWN_SCRIPT = /^[A-Za-z0-9._-]+\.(c?js|mjs)$/;
const ENV_ASSIGN = /^[A-Za-z_][A-Za-z0-9_]*=/;

const unquote = (t) => t.replace(/^['"]|['"]$/g, "");
const isOwnScriptPath = (t) =>
  /\.(c?js|mjs)$/.test(t) &&
  (/(^|\/)scripts\//.test(t) || /^maestro-/.test(path.posix.basename(t))) &&
  OWN_SCRIPT.test(path.posix.basename(t));

/**
 * A short safe label for a shell command: the program name; "just <recipe>"; for this project's own scripts
 * (a scripts/ path or a maestro-* file run by node, or run directly) "<script> <subcommand>". Leading
 * VAR=value assignments and a leading "cd <dir> &&" are skipped. Anything unrecognised is "(other)".
 */
export function commandLabel(command) {
  const segments = String(command ?? "").split(/&&|\|\||[;|\n]/);
  let tokens = [];
  for (const seg of segments) {
    tokens = seg.trim().split(/\s+/).filter(Boolean).map(unquote);
    while (tokens.length && ENV_ASSIGN.test(tokens[0])) tokens.shift();
    if (tokens[0] === "cd" || tokens.length === 0) continue;
    break;
  }
  if (!tokens.length || tokens[0] === "cd") return "(other)";
  const program = path.posix.basename(tokens[0]);
  if (isOwnScriptPath(tokens[0])) return ownScript(tokens[0], tokens[1]);
  if (!WORD.test(program)) return "(other)";
  if ((program === "node" || program === "bun") && tokens[1] && isOwnScriptPath(tokens[1]))
    return ownScript(tokens[1], tokens[2]);
  if (program === "just" && tokens[1] && SUBCOMMAND.test(tokens[1])) return "just " + tokens[1];
  return program;
}

function ownScript(file, sub) {
  const name = path.posix.basename(file);
  return sub && SUBCOMMAND.test(sub) ? name + " " + sub : name;
}

/** The characters of text a value carries: every string leaf, an image block as a fixed amount. */
function textWeight(value) {
  if (typeof value === "string") return value.length;
  if (Array.isArray(value)) return value.reduce((n, v) => n + textWeight(v), 0);
  if (value && typeof value === "object") {
    if (value.type === "image") return IMAGE_CHARS;
    let n = 0;
    for (const [k, v] of Object.entries(value)) if (k !== "signature" && k !== "type") n += textWeight(v);
    return n;
  }
  return 0;
}

const estimate = (chars) => (chars > 0 ? Math.max(1, Math.ceil(chars / CHARS_PER_TOKEN)) : 0);
const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const contextSize = (u) =>
  [u.input_tokens, u.cache_read_input_tokens, u.cache_creation_input_tokens].reduce(
    (n, v) => n + (Number.isFinite(v) && v > 0 ? v : 0),
    0
  );

function newStream() {
  return {
    requests: 0,
    seen: new Set(),
    lastKey: null,
    start: null,
    last: null,
    peak: 0,
    growth: 0,
    unattributed: 0,
    compactions: [],
    markers: 0,
    pending: [],
    outputTokens: 0,
    totals: new Map(), // group SEP name -> { group, name, tokens, estimated }
    toolUses: new Map(), // tool_use id -> { group, name, inner? }
    inner: new Map(), // inner Code Mode call name -> count
    lastCommand: null,
  };
}

function credit(s, group, name, tokens, estimated) {
  const key = group + SEP + name;
  const row = s.totals.get(key) ?? { group, name, tokens: 0, estimated: false };
  row.tokens += tokens;
  row.estimated ||= estimated;
  s.totals.set(key, row);
}

/** Split one measured increase over what arrived since the request before it. */
function settle(s, delta) {
  const items = s.pending.filter((i) => i.est > 0);
  s.growth += delta;
  if (!items.length) {
    s.unattributed += delta;
    return;
  }
  const total = items.reduce((n, i) => n + i.est, 0);
  if (total * MAX_SCALE < delta) {
    for (const i of items) credit(s, i.group, i.name, i.est * MAX_SCALE, true);
    s.unattributed += delta - total * MAX_SCALE;
    return;
  }
  // Largest remainder, so the parts add up to delta exactly.
  const parts = items.map((i) => {
    const exact = (delta * i.est) / total;
    return { i, n: Math.floor(exact), r: exact - Math.floor(exact) };
  });
  let left = delta - parts.reduce((n, p) => n + p.n, 0);
  for (const p of [...parts].sort((a, b) => b.r - a.r)) {
    if (left <= 0) break;
    p.n += 1;
    left -= 1;
  }
  for (const p of parts) credit(s, p.i.group, p.i.name, p.n, items.length > 1);
}

function toolGroup(block) {
  const input = isObject(block.input) ? block.input : {};
  const name = typeof block.name === "string" ? block.name : "";
  if (name === "Skill") return { group: "skill", name: safeName(input.skill ?? input.command) };
  if (name === "Read") return { group: "read", name: safeName(input.file_path ?? input.path, { keepEnd: true }) };
  if (name === "Bash") return { group: "command", name: commandLabel(input.command) };
  if (name === "Agent" || name === "Task")
    return { group: "agent", name: safeName(input.subagent_type ?? "general-purpose") };
  return { group: "tool", name: safeName(name) };
}

function onAssistant(s, line) {
  const msg = line.message;
  const content = Array.isArray(msg.content) ? msg.content : [];
  if (msg.model === "<synthetic>" || line.isVirtual === true) {
    for (const b of content)
      if (isObject(b) && b.type === "tool_use") {
        if (typeof b.id === "string") s.toolUses.set(b.id, { ...toolGroup(b), inner: true });
        const n = safeName(b.name);
        s.inner.set(n, (s.inner.get(n) ?? 0) + 1);
      }
    return;
  }
  for (const b of content)
    if (isObject(b) && b.type === "tool_use" && typeof b.id === "string") s.toolUses.set(b.id, toolGroup(b));
  const usage = isObject(msg.usage) ? msg.usage : null;
  if (!usage) return;
  const key = line.requestId ?? msg.id ?? line.uuid ?? null;
  const out = Number.isFinite(usage.output_tokens) ? usage.output_tokens : 0;
  if (key !== null && key === s.lastKey) {
    s.outputTokens = Math.max(s.outputTokens, out);
    return;
  }
  if (key !== null && s.seen.has(key)) return; // a repeat of an earlier request
  if (key !== null) s.seen.add(key);
  const size = contextSize(usage);
  if (s.requests === 0) {
    s.start = size;
  } else {
    if (s.outputTokens > 0) s.pending.push({ group: "output", name: "model output", est: s.outputTokens });
    const delta = size - s.last;
    if (delta < 0) s.compactions.push({ request: s.requests + 1, from: s.last, to: size });
    else settle(s, delta);
  }
  s.pending = [];
  s.requests += 1;
  s.lastKey = key;
  s.last = size;
  s.peak = Math.max(s.peak, size);
  s.outputTokens = out;
}

const COMMAND_NAME = /<command-name>\/?([A-Za-z0-9][A-Za-z0-9:._-]{0,79})<\/command-name>/;

function onUser(s, line) {
  if (line.isVirtual === true) return; // an inner Code Mode result: never sent to the model
  const content = line.message.content;
  if (typeof content === "string") return onUserText(s, line, content.length, content);
  if (!Array.isArray(content)) return;
  let textChars = 0;
  let firstText = "";
  for (const b of content) {
    if (!isObject(b)) continue;
    if (b.type === "tool_result") {
      const use = s.toolUses.get(b.tool_use_id) ?? { group: "tool", name: "(unknown tool)" };
      s.pending.push({ group: use.group, name: use.name, est: estimate(textWeight(b.content)) });
    } else {
      textChars += textWeight(b);
      if (b.type === "text" && !firstText && typeof b.text === "string") firstText = b.text;
    }
  }
  if (textChars) onUserText(s, line, textChars, firstText);
}

function onUserText(s, line, chars, text) {
  const est = estimate(chars);
  if (line.isCompactSummary === true) return s.pending.push({ group: "system", name: "compact summary", est });
  if (line.isMeta === true) {
    const use = typeof line.sourceToolUseID === "string" ? s.toolUses.get(line.sourceToolUseID) : undefined;
    if (use && use.group === "skill") return s.pending.push({ group: "skill", name: use.name, est });
    if (!use && s.lastCommand) {
      const name = s.lastCommand;
      s.lastCommand = null;
      return s.pending.push({ group: "skill", name, est });
    }
    return s.pending.push({ group: "system", name: "meta message", est });
  }
  const cmd = COMMAND_NAME.exec(text.slice(0, 4096));
  s.lastCommand = cmd ? "/" + cmd[1] : null;
  s.pending.push({ group: "user", name: "user messages", est });
}

function onAttachment(s, line) {
  if (line.rendered === undefined) return; // not rendered into the context (e.g. queued commands, snapshots)
  const type = isObject(line.attachment) ? line.attachment.type : undefined;
  s.pending.push({ group: "system", name: safeName(type ?? "attachment"), est: estimate(textWeight(line.rendered)) });
}

const shown = (file) => safeName(file, { keepEnd: true });

/** Streams one transcript. Rejects with an Error whose message is printable when the file cannot be read. */
export async function analyzeTranscript(file) {
  let stat;
  try {
    stat = fs.statSync(file);
  } catch (e) {
    const why = e && e.code === "ENOENT" ? "no such file" : safeName((e && e.code) || "error");
    throw new Error("cannot read " + shown(file) + ": " + why);
  }
  if (!stat.isFile()) throw new Error("cannot read " + shown(file) + ": not a regular file");
  if (stat.size === 0) throw new Error(shown(file) + " is empty: nothing to report");

  const streams = new Map();
  const stream = (key) => {
    if (!streams.has(key)) streams.set(key, newStream());
    return streams.get(key);
  };
  let lines = 0;
  let malformed = 0;
  const input = fs.createReadStream(file, { encoding: "utf8" });
  const rl = readline.createInterface({ input, crlfDelay: Infinity });
  for await (const raw of rl) {
    if (!raw.trim()) continue;
    lines += 1;
    let line;
    try {
      line = JSON.parse(raw);
    } catch {
      malformed += 1;
      continue;
    }
    if (!isObject(line)) {
      malformed += 1;
      continue;
    }
    const s = stream(line.isSidechain === true ? "agent " + safeName(line.agentId ?? "?") : "main");
    if (line.type === "assistant" && isObject(line.message)) onAssistant(s, line);
    else if (line.type === "user" && isObject(line.message)) onUser(s, line);
    else if (line.type === "attachment") onAttachment(s, line);
    else if (line.type === "system" && line.subtype === "compact_boundary") s.markers += 1;
  }

  let mainKey = streams.get("main")?.requests ? "main" : null;
  if (!mainKey)
    for (const [k, s] of streams)
      if (s.requests && (!mainKey || s.requests > streams.get(mainKey).requests)) mainKey = k;
  if (!mainKey)
    throw new Error(
      shown(file) +
        " holds no request with token usage (" +
        lines +
        " lines, " +
        malformed +
        " malformed): nothing to report"
    );
  const main = streams.get(mainKey);
  const subagents = [...streams]
    .filter(([k, s]) => k !== mainKey && s.requests)
    .map(([k, s]) => ({
      name: k,
      requests: s.requests,
      start: s.start,
      peak: s.peak,
      final: s.last,
      growth: s.growth,
    }));
  const byTokens = (a, b) => b.tokens - a.tokens || (a.name < b.name ? -1 : 1);
  return {
    file: shown(file),
    label: shown(path.basename(file)),
    conversation: mainKey === "main" ? "main conversation" : "subagent conversation (" + mainKey + ")",
    lines,
    malformed,
    requests: main.requests,
    start: main.start,
    peak: main.peak,
    final: main.last,
    growth: main.growth,
    unattributed: main.unattributed,
    compactions: main.compactions,
    compactMarkers: main.markers,
    groups: GROUPS.map(([id, title]) => {
      const rows = [...main.totals.values()].filter((r) => r.group === id).sort(byTokens);
      return {
        id,
        title,
        tokens: rows.reduce((n, r) => n + r.tokens, 0),
        estimated: rows.some((r) => r.estimated),
        rows: rows.map(({ name, tokens, estimated }) => ({ name, tokens, estimated })),
      };
    }),
    innerCalls: [...main.inner]
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || (a.name < b.name ? -1 : 1)),
    subagents,
  };
}

const num = (n) => Number(n).toLocaleString("en-US");
const fig = (n, est) => (est ? "~" : "") + num(n);
const pad = (s, w) => s + " ".repeat(Math.max(0, w - s.length));
const lpad = (s, w) => " ".repeat(Math.max(0, w - s.length)) + s;

export function formatReport(r) {
  const out = [];
  out.push("== " + r.label + " ==");
  out.push("transcript: " + r.file);
  out.push("reported: " + r.conversation);
  out.push(
    "requests: " + num(r.requests) + "   lines: " + num(r.lines) + "   malformed lines skipped: " + num(r.malformed)
  );
  out.push("start: " + num(r.start) + " tokens at the first request");
  out.push("  (system prompt, tool lists, skill lists, CLAUDE.md and the first messages together:");
  out.push("   the transcript does not let them be separated)");
  out.push("growth after the start: " + num(r.growth) + " tokens (increases between consecutive requests)");
  const width = 44;
  for (const g of r.groups) {
    if (!g.rows.length) continue;
    out.push("  " + pad(g.title, width) + lpad(fig(g.tokens, g.estimated), 12));
    for (const row of g.rows) out.push("    " + pad(row.name, width - 2) + lpad(fig(row.tokens, row.estimated), 12));
  }
  out.push("  " + pad("unattributed", width) + lpad(num(r.unattributed), 12));
  out.push("  (~ an estimate: one increase split between several arrivals, or a size estimate)");
  out.push("peak: " + num(r.peak) + "   final: " + num(r.final));
  if (r.compactions.length) {
    out.push("compactions: " + r.compactions.length + " (the running total restarts at each)");
    for (const c of r.compactions) out.push("  request " + num(c.request) + ": " + num(c.from) + " -> " + num(c.to));
  } else out.push("compactions: none");
  if (r.compactMarkers) out.push("compact markers in the transcript: " + r.compactMarkers);
  if (r.innerCalls.length) {
    out.push("Code Mode inner calls (names only; their output reached the context through the REPL/Poll result):");
    out.push("  " + r.innerCalls.map((c) => c.name + " " + c.count).join(", "));
  }
  if (r.subagents.length) {
    out.push("subagent traffic (excluded from the figures above):");
    for (const a of r.subagents)
      out.push(
        "  " +
          a.name +
          ": requests " +
          num(a.requests) +
          ", start " +
          num(a.start) +
          ", growth " +
          num(a.growth) +
          ", peak " +
          num(a.peak) +
          ", final " +
          num(a.final)
      );
  }
  return out.join("\n");
}

export function formatComparison(reports) {
  const out = ["== comparison by group (tokens) =="];
  reports.forEach((r, i) => out.push("  #" + (i + 1) + " " + r.label));
  const w = 24;
  const row = (title, values) => "  " + pad(title, w) + values.map((v) => lpad(v, 14)).join("");
  const each = (f) => reports.map((r) => f(r));
  out.push(
    row(
      "",
      each((r) => "#" + (reports.indexOf(r) + 1))
    )
  );
  out.push(
    row(
      "start",
      each((r) => num(r.start))
    )
  );
  for (const [id, title] of GROUPS)
    out.push(
      row(
        title,
        each((r) => {
          const g = r.groups.find((x) => x.id === id);
          return fig(g.tokens, g.estimated);
        })
      )
    );
  out.push(
    row(
      "unattributed",
      each((r) => num(r.unattributed))
    )
  );
  out.push(
    row(
      "growth",
      each((r) => num(r.growth))
    )
  );
  out.push(
    row(
      "peak",
      each((r) => num(r.peak))
    )
  );
  out.push(
    row(
      "final",
      each((r) => num(r.final))
    )
  );
  out.push(
    row(
      "requests",
      each((r) => num(r.requests))
    )
  );
  out.push(
    row(
      "compactions",
      each((r) => num(r.compactions.length))
    )
  );
  return out.join("\n");
}

const USAGE = "usage: node scripts/context-report.mjs <transcript.jsonl> [<transcript.jsonl> ...]";

/** Runs the command line; returns the exit code (0 all reported, 1 a transcript could not be, 2 usage). */
export async function main(args, write = (s) => process.stdout.write(s), writeErr = (s) => process.stderr.write(s)) {
  if (args.includes("-h") || args.includes("--help")) {
    write(USAGE + "\n");
    return 0;
  }
  const files = args.filter((a) => a !== "--");
  if (!files.length) {
    writeErr(USAGE + "\n");
    return 2;
  }
  const reports = [];
  let failed = false;
  for (const f of files) {
    try {
      const r = await analyzeTranscript(f);
      reports.push(r);
      write(formatReport(r) + "\n\n");
    } catch (e) {
      failed = true;
      writeErr("context-report: " + (e instanceof Error ? e.message : "error") + "\n");
    }
  }
  if (reports.length >= 2) write(formatComparison(reports) + "\n");
  return failed ? 1 : 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = await main(process.argv.slice(2));
}
