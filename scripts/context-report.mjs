#!/usr/bin/env node
// context-report.mjs: what filled a Claude Code session's context, read from its transcript.
//
//   node scripts/context-report.mjs <transcript.jsonl> [<transcript.jsonl> ...]
//   just context-report <transcript.jsonl> [...]
//
// A read-only measurement tool for this repository's developers (not part of the published plugin).
// It writes no file, opens no network connection, registers no hook and keeps no history. It prints
// SIZES AND NAMES ONLY: never message text, tool output, file content or full command text. Exactly two
// things beyond names are printed, both already as visible as a Read result's path: (1) a plain file path
// given as an operand to a listed read command (cat, tac, head, tail, wc, sed, grep, egrep, fgrep, rg, awk);
// (2) the bare file name (never its folder or arguments) of a plain unquoted .js/.cjs/.mjs script run by node.
// A sed script, a grep pattern, a heredoc, a redirect target, a substitution, a variable, an environment
// assignment, an assignment-shaped operand (NAME=value) or a quoted operand with spaces is never printed: a command not plainly understood is named by
// its program only.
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
//     results that are not sent to the model, so they are listed as names only, and the inner Bash calls by
//     command label with a count and NO token figure: their output reached the context inside the REPL/Poll
//     result, so its size is counted there. A skill an inner call loads does enter the context (as a meta
//     message naming the call) and is credited to the skill.
//   - Commands: a line is lexed like a shell would (quotes, operators, redirects, substitutions). When every
//     part of it that prints is a listed read command (cd/export/set parts are skipped; a pipe into a filter
//     such as grep, head, sort or wc is allowed) and every file operand is plain, its size is credited to
//     "<program> <path>" rows, shared equally (an estimate) when it read several files. A read command on one
//     line with another program is "<program> (mixed)" and names no file. File rows under 1,000 tokens fold into
//     one "<program> other files" row per program. node is named by its script's file name, "node (inline)"
//     (-e/-p), "node (stdin)" (no script, "-", a pipe or heredoc) or "node"; a for/while/until loop is
//     "for (<program>)" after the first program its body runs.
//   - Skills: each row shows its number of loads. A load is one Skill call (not an error result) or one typed
//     /command whose skill text entered the context; it counts once although it arrives twice (the tool result
//     and the skill text as a meta message), and still counts when a compaction discards its size. A typed
//     "/name" and a Skill row are one row only when they are the same full name.
//   - Queued commands (a rendered queued_command attachment) and meta messages are named by kind, from a closed
//     list read from the start of their text: channel event, task notification, teammate message, Code Mode
//     event, typed command, local command, system reminder, skill text, typed user text (queued only), other.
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
//   - Command labels are the program name, a just recipe, for this project's own scripts the script name and
//     subcommand, node's script file name, or a read command's plain file paths; anything else in a command
//     line is never printed. The read-command flag tables are a fixed list: an unknown long flag makes the
//     command not plainly understood (program name only). A file shared by several reads is an equal split,
//     not a measure of what each produced.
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
const FOLD_BELOW = 1000; // command file rows under this many tokens fold into one "other files" row per program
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

/** The old whitespace label: used only when a command line cannot be lexed (an unterminated quote). */
function legacyLabel(command) {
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

// ---- command lines: a small shell lexer, then a closed set of forms that may print a path ---------------------------

// A value that may be printed as a path: no space, quote, variable, glob or other shell character. A quoted operand
// is accepted only when its text passes this too (so a quoted operand with spaces never does).
const PLAIN = /^[A-Za-z0-9._/~@%+,:=-]+$/;

/** The bracket that closes src[i] ("(" or "{"), skipping quoted text; -1 when there is none. */
function matchClose(src, i) {
  const open = src[i];
  const close = open === "(" ? ")" : "}";
  let depth = 0;
  for (let j = i; j < src.length; j++) {
    const c = src[j];
    if (c === "'") {
      j = src.indexOf("'", j + 1);
      if (j < 0) return -1;
    } else if (c === '"') {
      j += 1;
      while (j < src.length && src[j] !== '"') j += src[j] === "\\" ? 2 : 1;
      if (j >= src.length) return -1;
    } else if (c === open) depth += 1;
    else if (c === close && --depth === 0) return j;
  }
  return -1;
}

/**
 * Words and operators of a command line. A word is { value, quoted, unsafe }: unsafe when any part of it is expanded
 * by the shell (a variable, a substitution, a backslash, a glob or brace). A heredoc stops the lexing at the end of
 * its line (the body is never read). Returns { ok: false } on an unterminated quote or substitution.
 */
function lex(src) {
  const toks = [];
  let word = null;
  let heredoc = false;
  const w = () => (word ??= { t: "w", value: "", quoted: false, unsafe: false });
  const flush = () => {
    if (word) toks.push(word);
    word = null;
  };
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    const two = src.slice(i, i + 2);
    const three = src.slice(i, i + 3);
    if (c === "\n") {
      flush();
      if (heredoc) return { ok: true, toks, heredoc };
      toks.push({ t: "op", op: ";" });
      i += 1;
    } else if (c === " " || c === "\t" || c === "\r") {
      flush();
      i += 1;
    } else if (c === "#" && !word) {
      while (i < src.length && src[i] !== "\n") i += 1;
    } else if (c === "'") {
      const j = src.indexOf("'", i + 1);
      if (j < 0) return { ok: false };
      w().value += src.slice(i + 1, j);
      word.quoted = true;
      i = j + 1;
    } else if (c === '"') {
      w().quoted = true;
      let j = i + 1;
      while (j < src.length && src[j] !== '"') {
        const d = src[j];
        if (d === "\\" || d === "$" || d === "`") word.unsafe = true;
        word.value += d === "\\" ? (src[j + 1] ?? "") : d;
        j += d === "\\" ? 2 : 1;
      }
      if (j >= src.length) return { ok: false };
      i = j + 1;
    } else if (c === "\\") {
      w().unsafe = true;
      word.value += src[i + 1] ?? "";
      i += 2;
    } else if (c === "$" && (src[i + 1] === "(" || src[i + 1] === "{")) {
      const j = matchClose(src, i + 1);
      if (j < 0) return { ok: false };
      w().unsafe = true;
      word.value += src.slice(i, j + 1);
      i = j + 1;
    } else if (c === "`") {
      const j = src.indexOf("`", i + 1);
      if (j < 0) return { ok: false };
      w().unsafe = true;
      word.value += src.slice(i, j + 1);
      i = j + 1;
    } else if (c === ">" || c === "<" || two === "&>") {
      let fd = "";
      if (word && !word.quoted && !word.unsafe && /^\d+$/.test(word.value)) {
        fd = word.value;
        word = null;
      }
      flush();
      const op = ["<<<", "<<-", "&>>"].includes(three)
        ? three
        : [">>", "<<", ">&", "<&", "&>", "<>", ">|"].includes(two)
          ? two
          : c;
      if (op === "<<" || op === "<<-") heredoc = true;
      toks.push({ t: "op", op, fd, redirect: true });
      i += op.length;
    } else if (two === "&&" || two === "||" || two === "|&" || two === ";;") {
      flush();
      toks.push({ t: "op", op: two === ";;" ? ";" : two });
      i += 2;
    } else if (c === "|" || c === ";" || c === "&" || c === "(" || c === ")") {
      flush();
      toks.push({ t: "op", op: c });
      i += 1;
    } else {
      if (c === "$" || "*?[]{}".includes(c)) w().unsafe = true;
      w().value += c;
      i += 1;
    }
  }
  flush();
  return { ok: true, toks, heredoc };
}

/** Parts (split on && || ; & and newlines), each a list of pipeline stages { words, redirects }. */
function structure(toks) {
  const parts = [];
  let stages = [];
  let cur = { words: [], redirects: [] };
  let plain = true;
  const endStage = () => {
    if (cur.words.length || cur.redirects.length) stages.push(cur);
    cur = { words: [], redirects: [] };
  };
  for (let k = 0; k < toks.length; k++) {
    const t = toks[k];
    if (t.t === "w") cur.words.push(t);
    else if (t.redirect) {
      const target = toks[k + 1]?.t === "w" ? toks[++k] : null;
      cur.redirects.push({ op: t.op, fd: t.fd, target });
    } else if (t.op === "|" || t.op === "|&") endStage();
    else if (t.op === "(" || t.op === ")") plain = false;
    else {
      endStage();
      if (stages.length) parts.push(stages);
      stages = [];
    }
  }
  endStage();
  if (stages.length) parts.push(stages);
  // Leading VAR=value assignments are never part of a label.
  for (const p of parts)
    for (const st of p) while (st.words.length && ENV_ASSIGN.test(st.words[0].value)) st.words.shift();
  return { parts, plain };
}

const SILENT = new Set(["cd", "export", "set", "unset", "true", ":"]);
const LOOPS = new Set(["for", "while", "until"]);
const FILTERS = new Set(
  "grep egrep fgrep rg head tail sort uniq wc cut tr awk sed jq cat column nl tee less more fold fmt tac rev".split(" ")
);
const NODE_VALUE_FLAGS = new Set([
  "-r",
  "--require",
  "--import",
  "--loader",
  "--experimental-loader",
  "-C",
  "--conditions",
]);

// The read commands whose operands may be printed. value: short flags that take a value; valueLong: long ones; long:
// long flags without a value; first: the first operand is a pattern or script (never printed) unless a flag in
// scriptFlags/scriptLong gives it; write: a flag that makes the command edit files rather than print them; noPattern:
// a long flag after which there is no pattern operand. An unknown long flag makes the command not plainly understood.
const GREP_LONG = (
  "recursive dereference-recursive ignore-case no-ignore-case line-number count files-with-matches " +
  "files-without-match invert-match word-regexp line-regexp extended-regexp fixed-strings perl-regexp basic-regexp " +
  "only-matching quiet silent no-messages with-filename no-filename null text initial-tab byte-offset color colour"
).split(" ");
const GREP = {
  value: "efmABCdD",
  valueLong: (
    "regexp file max-count after-context before-context context include exclude exclude-dir exclude-from label " +
    "binary-files directories devices"
  ).split(" "),
  long: GREP_LONG,
  first: true,
  scriptFlags: "ef",
  scriptLong: ["regexp", "file"],
};
export const READ_COMMANDS = {
  cat: {
    long: "number show-all squeeze-blank number-nonblank show-ends show-tabs show-nonprinting".split(" "),
  },
  tac: { long: [] },
  wc: { long: "lines words bytes chars max-line-length".split(" ") },
  head: { value: "nc", valueLong: ["lines", "bytes"], long: ["quiet", "silent", "verbose", "zero-terminated"] },
  tail: {
    value: "ncs",
    valueLong: ["lines", "bytes", "sleep-interval", "pid"],
    long: ["quiet", "silent", "verbose", "follow", "retry", "zero-terminated"],
  },
  sed: {
    value: "efl",
    valueLong: ["expression", "file", "line-length"],
    long: "quiet silent regexp-extended null-data separate posix debug sandbox unbuffered".split(" "),
    first: true,
    scriptFlags: "ef",
    scriptLong: ["expression", "file"],
    write: "i",
    writeLong: ["in-place"],
  },
  grep: GREP,
  egrep: GREP,
  fgrep: GREP,
  rg: {
    value: "efgtTmABCMjEr",
    valueLong: (
      "regexp file glob iglob type type-not max-count after-context before-context context max-columns threads " +
      "encoding replace max-depth max-filesize sort sortr"
    ).split(" "),
    long: GREP_LONG.concat(
      "hidden no-ignore no-heading heading smart-case case-sensitive multiline json vimgrep no-line-number pcre2 follow".split(
        " "
      )
    ),
    first: true,
    scriptFlags: "ef",
    scriptLong: ["regexp", "file"],
    noPattern: ["files", "type-list"],
  },
  awk: { value: "Fvf", first: true, scriptFlags: "f", long: [] },
};

/** The file operands of a read command's arguments, or null when it is not plainly understood; "write" for sed -i. */
function readOperands(spec, args) {
  const positional = [];
  let scriptGiven = false;
  let noPattern = false;
  let ended = false;
  for (let k = 0; k < args.length; k++) {
    const a = args[k];
    const v = a.value;
    if (ended || !v.startsWith("-") || v === "-" || a.unsafe) {
      positional.push(a);
      continue;
    }
    if (v === "--") {
      ended = true;
      continue;
    }
    if (v.startsWith("--")) {
      const eq = v.indexOf("=");
      const name = v.slice(2, eq < 0 ? undefined : eq);
      if (spec.writeLong?.includes(name)) return "write";
      if (spec.scriptLong?.includes(name)) scriptGiven = true;
      if (spec.noPattern?.includes(name)) noPattern = true;
      else if (spec.valueLong?.includes(name)) {
        if (eq < 0) k += 1;
      } else if (!spec.long?.includes(name)) return null;
      continue;
    }
    if (/^-\d+$/.test(v)) continue; // head -20
    for (let c = 1; c < v.length; c++) {
      const ch = v[c];
      if (spec.write?.includes(ch)) return "write";
      if (spec.value?.includes(ch)) {
        if (spec.scriptFlags?.includes(ch)) scriptGiven = true;
        if (c === v.length - 1) k += 1; // the value is the next word
        break;
      }
    }
  }
  if (spec.first && !scriptGiven && !noPattern) positional.shift();
  if (!positional.length) return null; // reads its input: no file to name
  for (const p of positional)
    if (p.unsafe || p.value === "-" || !PLAIN.test(p.value) || p.value.startsWith("-") || ENV_ASSIGN.test(p.value))
      return null; // an assignment-shaped operand (NAME=value, an awk variable) is never printed
  return positional.map((p) => p.value);
}

/** A redirect a read command may carry and still be plainly understood: stderr to /dev/null or to stdout. */
const harmlessRedirect = (r) =>
  r.fd === "2" && ((r.op === ">" && r.target?.value === "/dev/null") || (r.op === ">&" && r.target?.value === "1"));

/** The program name of a word, or null when it is not a plain name. */
function programOf(word) {
  if (!word || word.unsafe) return null;
  const name = path.posix.basename(word.value);
  return WORD.test(name) ? name : null;
}

/** node's label: the bare file name of a plain unquoted script operand, "node (inline)", "node (stdin)" or "node". */
function nodeLabel(stage) {
  const args = stage.words.slice(1);
  for (const a of args) {
    const v = a.value;
    if (a.unsafe) return "node";
    if (v === "-") return "node (stdin)";
    if (/^-(e|p|pe|ep)$/.test(v) || /^--(eval|print)(=|$)/.test(v)) return "node (inline)";
    if (NODE_VALUE_FLAGS.has(v)) return "node";
    if (v.startsWith("-")) continue;
    const base = path.posix.basename(v);
    if (!a.quoted && PLAIN.test(v) && /\.(c?js|mjs)$/.test(base) && OWN_SCRIPT.test(base)) return base;
    return "node";
  }
  if (args.some((a) => /^(-v|--version|-h|--help)$/.test(a.value))) return "node";
  return "node (stdin)";
}

/** The label of one pipeline stage: program, "just <recipe>", own script and subcommand, or node's forms. */
function stageLabel(stage) {
  const t = stage.words;
  if (!t.length || t[0].unsafe) return "(other)";
  const v0 = t[0].value;
  const program = path.posix.basename(v0);
  if (isOwnScriptPath(v0)) return ownScript(v0, t[1]?.value);
  if (!WORD.test(program)) return "(other)";
  if ((program === "node" || program === "bun") && t[1] && !t[1].unsafe && isOwnScriptPath(t[1].value))
    return ownScript(t[1].value, t[2]?.value);
  if (program === "node") return nodeLabel(stage);
  if (program === "just" && t[1] && SUBCOMMAND.test(t[1].value)) return "just " + t[1].value;
  return program;
}

/** A loop's label: "for (<program>)" with the first program its body runs, or the keyword alone. */
function loopLabel(keyword, parts) {
  for (let k = 1; k < parts.length; k++) {
    const words = parts[k][0].words;
    if (words[0]?.value !== "do" || words[0].quoted) continue;
    const body = words.length > 1 ? words.slice(1) : (parts[k + 1]?.[0].words ?? []);
    while (body.length && ENV_ASSIGN.test(body[0].value)) body.shift();
    const name = programOf(body[0]);
    return name && !LOOPS.has(name) ? keyword + " (" + name + ")" : keyword;
  }
  return keyword;
}

/** One part's kind: a plain read (with its files), a read not plainly understood, a read piped into a program, or other. */
function partKind(stages) {
  const [head, ...rest] = stages;
  const program = programOf(head.words[0]);
  const spec = program && Object.hasOwn(READ_COMMANDS, program) ? READ_COMMANDS[program] : null;
  if (!spec) return { kind: "other" };
  if (rest.some((st) => !FILTERS.has(programOf(st.words[0]) ?? ""))) return { kind: "mixed" };
  if (stages.some((st) => !st.redirects.every(harmlessRedirect))) return { kind: "unclear" };
  const files = readOperands(spec, head.words.slice(1));
  if (files === "write") return { kind: "other" };
  if (!files) return { kind: "unclear" };
  return { kind: "read", files: files.map((p) => ({ program, path: p })) };
}

/**
 * A command line read as { label, files, mixed }. label is safe to print: the program name, "just <recipe>", this
 * project's own "<script> <subcommand>", node's script file name or "node (inline)"/"node (stdin)", "for (<program>)",
 * "(other)", with " (mixed)" when a plain read command shares the line with another program. files is set only when
 * every part of the line that prints is a listed read command (pipe filters after it allowed) and every file operand
 * is plain: [{ program, path }]. Leading VAR=value assignments and cd/export/set parts are skipped.
 */
export function classifyCommand(command) {
  const src = String(command ?? "");
  const lexed = lex(src);
  if (!lexed.ok) return { label: legacyLabel(src), files: null, mixed: false };
  const { parts, plain } = structure(lexed.toks);
  const live = parts.filter((p) => p[0].words.length && !(!p[0].words[0].quoted && SILENT.has(p[0].words[0].value)));
  if (!live.length) return { label: "(other)", files: null, mixed: false };
  const first = live[0][0].words[0];
  if (!first.unsafe && !first.quoted && LOOPS.has(first.value))
    return { label: loopLabel(first.value, live), files: null, mixed: false };
  const label = stageLabel(live[0][0]);
  if (!plain || lexed.heredoc) return { label, files: null, mixed: false };
  const kinds = live.map(partKind);
  if (kinds.some((k) => k.kind === "unclear")) return { label, files: null, mixed: false };
  if (kinds.every((k) => k.kind === "read")) return { label, files: kinds.flatMap((k) => k.files), mixed: false };
  if (kinds.some((k) => k.kind === "read" || k.kind === "mixed"))
    return { label: label + " (mixed)", files: null, mixed: true };
  return { label, files: null, mixed: false };
}

/** The safe label of a command line, never a path (see classifyCommand). */
export function commandLabel(command) {
  return classifyCommand(command).label;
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
    innerCommands: new Map(), // inner Code Mode Bash label -> count
    loads: new Map(), // skill name -> Set of load keys (a Skill call id, or a typed command's line)
    typed: 0, // typed commands seen, to key their loads
    lastCommand: null, // { name, key } of a typed command whose skill text may follow
  };
}

function credit(s, group, name, tokens, estimated, program) {
  const key = group + SEP + name;
  const row = s.totals.get(key) ?? { group, name, tokens: 0, estimated: false, program };
  row.tokens += tokens;
  row.estimated ||= estimated;
  s.totals.set(key, row);
}

/** Credits n tokens to an arrival; a command that read several files shares them equally, as an estimate. */
function creditItem(s, i, n, estimated) {
  if (!i.files) return credit(s, i.group, i.name, n, estimated);
  const k = i.files.length;
  const base = Math.floor(n / k);
  let rem = n - base * k;
  for (const f of i.files) {
    credit(
      s,
      i.group,
      f.program + " " + safeName(f.path, { keepEnd: true }),
      base + (rem > 0 ? 1 : 0),
      estimated || k > 1,
      f.program
    );
    rem -= 1;
  }
}

function addLoad(s, name, key) {
  if (!s.loads.has(name)) s.loads.set(name, new Set());
  s.loads.get(name).add(key);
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
    for (const i of items) creditItem(s, i, i.est * MAX_SCALE, true);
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
  for (const p of parts) creditItem(s, p.i, p.n, items.length > 1);
}

function toolGroup(block) {
  const input = isObject(block.input) ? block.input : {};
  const name = typeof block.name === "string" ? block.name : "";
  if (name === "Skill") return { group: "skill", name: safeName(input.skill ?? input.command) };
  if (name === "Read") return { group: "read", name: safeName(input.file_path ?? input.path, { keepEnd: true }) };
  if (name === "Bash") {
    const c = classifyCommand(input.command);
    return { group: "command", name: c.label, ...(c.files ? { files: c.files } : {}) };
  }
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
        if (b.name === "Bash") {
          const label = commandLabel(isObject(b.input) ? b.input.command : undefined);
          s.innerCommands.set(label, (s.innerCommands.get(label) ?? 0) + 1);
        }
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
      if (use.group === "skill" && b.is_error !== true) addLoad(s, use.name, b.tool_use_id);
      s.pending.push({ group: use.group, name: use.name, est: estimate(textWeight(b.content)), files: use.files });
    } else {
      textChars += textWeight(b);
      if (b.type === "text" && !firstText && typeof b.text === "string") firstText = b.text;
    }
  }
  if (textChars) onUserText(s, line, textChars, firstText);
}

// The kinds a queued or meta message is named by: a closed list, read from the start of its text. Only these names
// are printed, never text from the message.
const MESSAGE_KINDS = [
  [/^<channel[\s>]/, "channel event"],
  [/^<task-notification[\s>]/, "task notification"],
  [/^<teammate-message[\s>]/, "teammate message"],
  [/^<event[\s>]/, "Code Mode event"],
  [/^<command-(name|message|args)>/, "typed command"],
  [/^(<local-command-|<bash-(input|stdout|stderr)>|Caveat: )/, "local command"],
  [/^<system-reminder>/, "system reminder"],
  [/^Base directory for this skill: /, "skill text"],
];
const SKILL_LIKE = new Set(["skill text", "other"]); // the kinds a typed command's skill text can be

/** The kind of a message from its leading text; plain text is "typed user text" only when typed is true. */
export function messageKind(text, typed = false) {
  const head = typeof text === "string" ? text.slice(0, 256).trimStart() : "";
  for (const [re, kind] of MESSAGE_KINDS) if (re.test(head)) return kind;
  return typed && head && !head.startsWith("<") ? "typed user text" : "other";
}

/** The first text of a value: a string, or the first string/text field of a content array. */
function firstText(value) {
  if (typeof value === "string") return value;
  if (Array.isArray(value))
    for (const b of value) {
      const t = typeof b === "string" ? b : isObject(b) ? (b.text ?? b.content) : undefined;
      if (typeof t === "string") return t;
    }
  return "";
}

function onUserText(s, line, chars, text) {
  const est = estimate(chars);
  if (line.isCompactSummary === true) return s.pending.push({ group: "system", name: "compact summary", est });
  if (line.isMeta === true) {
    const id = typeof line.sourceToolUseID === "string" ? line.sourceToolUseID : undefined;
    const use = id ? s.toolUses.get(id) : undefined;
    if (use && use.group === "skill") {
      addLoad(s, use.name, id);
      return s.pending.push({ group: "skill", name: use.name, est });
    }
    const kind = messageKind(text);
    if (!use && s.lastCommand && SKILL_LIKE.has(kind)) {
      const { name, key } = s.lastCommand;
      s.lastCommand = null;
      addLoad(s, name, key);
      return s.pending.push({ group: "skill", name, est });
    }
    return s.pending.push({ group: "system", name: "meta message: " + kind, est });
  }
  const cmd = COMMAND_NAME.exec(text.slice(0, 4096));
  s.lastCommand = cmd ? { name: cmd[1], key: "typed " + ++s.typed } : null;
  s.pending.push({ group: "user", name: "user messages", est });
}

function onAttachment(s, line) {
  if (line.rendered === undefined) return; // not rendered into the context (e.g. snapshots, poll events)
  const a = isObject(line.attachment) ? line.attachment : {};
  const est = estimate(textWeight(line.rendered));
  if (a.type === "queued_command") {
    const typed = isObject(a.origin) ? a.origin.kind === "human" || a.origin.kind === "unclassified" : true;
    const kind = messageKind(firstText(a.prompt) || firstText(line.rendered), typed);
    return s.pending.push({ group: "system", name: "queued_command: " + kind, est });
  }
  s.pending.push({ group: "system", name: safeName(a.type ?? "attachment"), est });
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
  // A skill loaded but whose size a compaction discarded still has its row, with its loads.
  for (const name of main.loads.keys())
    if (!main.totals.has("skill" + SEP + name)) credit(main, "skill", name, 0, false);
  const rowsOf = (id) => {
    const rows = [...main.totals.values()].filter((r) => r.group === id);
    if (id === "skill")
      return rows.map(({ name, tokens, estimated }) => ({
        name,
        tokens,
        estimated,
        loads: main.loads.get(name)?.size ?? 0,
      }));
    if (id !== "command") return rows.map(({ name, tokens, estimated }) => ({ name, tokens, estimated }));
    // File rows under FOLD_BELOW tokens fold into one "<program> other files" row per program.
    const out = [];
    const folded = new Map();
    for (const r of rows) {
      if (r.program === undefined || r.tokens >= FOLD_BELOW) {
        out.push({ name: r.name, tokens: r.tokens, estimated: r.estimated });
        continue;
      }
      const f = folded.get(r.program) ?? { name: r.program + " other files", tokens: 0, estimated: false, files: 0 };
      f.tokens += r.tokens;
      f.estimated ||= r.estimated;
      f.files += 1;
      folded.set(r.program, f);
    }
    return out.concat([...folded.values()]);
  };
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
      const rows = rowsOf(id).sort(byTokens);
      return {
        id,
        title,
        tokens: rows.reduce((n, r) => n + r.tokens, 0),
        estimated: rows.some((r) => r.estimated),
        rows,
      };
    }),
    innerCalls: [...main.inner]
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || (a.name < b.name ? -1 : 1)),
    innerCommands: [...main.innerCommands]
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || (a.name < b.name ? -1 : 1)),
    subagents,
  };
}

const num = (n) => Number(n).toLocaleString("en-US");
const fig = (n, est) => (est ? "~" : "") + num(n);
const pad = (s, w) => s + " ".repeat(Math.max(0, w - s.length));
const lpad = (s, w) => " ".repeat(Math.max(0, w - s.length)) + s;

const plural = (n, word) => n + " " + word + (n === 1 ? "" : "s");
const rowName = (row) =>
  row.name +
  (row.loads !== undefined ? " (" + plural(row.loads, "load") + ")" : "") +
  (row.files !== undefined ? " (" + plural(row.files, "file") + ")" : "");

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
    for (const row of g.rows)
      out.push("    " + pad(rowName(row), width - 2) + lpad(fig(row.tokens, row.estimated), 12));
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
  if (r.innerCommands.length) {
    out.push("Code Mode inner Bash calls by command (counts only: their output is counted under REPL/Poll above):");
    out.push("  " + r.innerCommands.map((c) => c.name + " " + c.count).join(", "));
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
