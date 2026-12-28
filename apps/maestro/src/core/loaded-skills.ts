// `425`: the skills a subagent run really loaded, read from its own transcript by the SubagentStop hook
// (maestro-subagent-log.js), which records them on the run's `kind:"handoff"` log entry as
// `loaded_skills`. It replaces the agent-written `skillsTriage` field of the old JSON report.
//
// Three ways count as a load, each a `tool_use` whose `tool_result` is not an error:
//   - a `Skill` call: its `input.skill`, offered or not;
//   - a `Read` (or a `Bash` command) of `<dir>/SKILL.md` whose folder name is an offered skill's
//     (confined agents get SKILL.md paths instead of the Skill tool, `358`);
//   - inside a Code Mode snippet (`REPL`'s `input.code`): a `Skill({ skill: "<id>" })` call, or a
//     mention of an offered skill's `<dir>/SKILL.md` path.
// The whole transcript counts, so a resumed run lists the skills its earlier runs loaded: they are
// still in its context.
//
// A transcript that cannot be read, or that is not complete yet, gives "unknown", never an empty list:
// an empty list says the agent loaded nothing. Complete means this run's hand-back call is there, or
// the last assistant text block is the stop's final message. `fs`-free: callers pass the text.

import { hasHandbackCall } from "./handoff-label.js";

/** What a log entry records: the loaded skill ids in first-load order, or "unknown". */
export type LoadedSkills = string[] | "unknown";

type Block = {
  type?: unknown;
  name?: unknown;
  id?: unknown;
  input?: unknown;
  is_error?: unknown;
  tool_use_id?: unknown;
  text?: unknown;
};
type Entry = { type?: unknown; message?: { role?: unknown; content?: unknown }; content?: unknown };

const SKILL_MD_RE = /([A-Za-z0-9_.@-]+)\/SKILL\.md\b/g;
const SNIPPET_SKILL_RE = /\bSkill\s*\(\s*\{[^}]*?\bskill\s*:\s*["'`]([^"'`]+)["'`]/g;

function blocksOf(e: Entry): Block[] {
  const c = e?.message?.content ?? e?.content;
  return Array.isArray(c) ? (c.filter((b) => b && typeof b === "object") as Block[]) : [];
}

/** The offered id a SKILL.md folder name stands for: the id itself, or its part after the last ":". */
function offeredFor(dir: string, offered: readonly string[]): string | null {
  for (const id of offered) {
    if (id === dir || id.slice(id.lastIndexOf(":") + 1) === dir) return id;
  }
  return null;
}

function pathLoads(text: string, offered: readonly string[]): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(SKILL_MD_RE)) {
    const id = offeredFor(m[1], offered);
    if (id) out.push(id);
  }
  return out;
}

function callLoads(block: Block, offered: readonly string[]): string[] {
  const input = (block.input && typeof block.input === "object" ? block.input : {}) as Record<string, unknown>;
  const str = (k: string): string => (typeof input[k] === "string" ? (input[k] as string) : "");
  switch (block.name) {
    case "Skill":
      return str("skill").trim() ? [str("skill").trim()] : [];
    case "Read":
      return str("file_path").endsWith("/SKILL.md") ? pathLoads(str("file_path"), offered) : [];
    case "Bash":
      return pathLoads(str("command"), offered);
    case "REPL": {
      const code = str("code");
      const direct = [...code.matchAll(SNIPPET_SKILL_RE)].map((m) => m[1].trim()).filter(Boolean);
      return [...direct, ...pathLoads(code, offered)];
    }
    default:
      return [];
  }
}

/** The last assistant text block in the transcript, trimmed, or "". */
function lastAssistantText(entries: Entry[]): string {
  for (let i = entries.length - 1; i >= 0; i--) {
    const e = entries[i];
    if (e.type !== "assistant" && e.message?.role !== "assistant") continue;
    const texts = blocksOf(e).filter((b) => b.type === "text" && typeof b.text === "string");
    if (texts.length > 0) return String(texts[texts.length - 1].text).trim();
  }
  return "";
}

/**
 * Is the transcript complete as far as this stop goes? This run's hand-back call is in it, or its last
 * assistant text block is the stop's final message (`finalText`, `last_assistant_message`).
 */
function isComplete(
  transcript: string,
  entries: Entry[],
  finalText: string | null,
  sinceMs: number | null,
  refusedIds: Iterable<string>
): boolean {
  if (hasHandbackCall(transcript, sinceMs, refusedIds)) return true;
  const final = typeof finalText === "string" ? finalText.trim() : "";
  const last = lastAssistantText(entries);
  return final !== "" && last !== "" && (last === final || final.endsWith(last));
}

/**
 * The skills the run loaded, from its JSONL transcript, or "unknown" when the transcript is null
 * (unreadable), holds no parsable entry, or is not complete yet. `offered` is the dispatch entry's
 * `offered_skills` (loaded and referenced), used to map a SKILL.md path to its skill id.
 */
export function loadedSkillsFromTranscript(
  transcript: string | null,
  offered: readonly string[],
  finalText: string | null,
  sinceMs: number | null = null,
  refusedIds: Iterable<string> = []
): LoadedSkills {
  if (typeof transcript !== "string") return "unknown";
  const entries: Entry[] = [];
  for (const line of transcript.split("\n")) {
    if (!line.trim()) continue;
    try {
      const e = JSON.parse(line) as Entry;
      if (e && typeof e === "object") entries.push(e);
    } catch {
      // A torn or foreign line: skipped, as every transcript reader does.
    }
  }
  if (entries.length === 0) return "unknown";
  if (!isComplete(transcript, entries, finalText, sinceMs, refusedIds)) return "unknown";
  const failed = new Set<string>();
  for (const e of entries)
    for (const b of blocksOf(e))
      if (b.type === "tool_result" && b.is_error === true && typeof b.tool_use_id === "string")
        failed.add(b.tool_use_id);
  const seen = new Set<string>();
  const out: string[] = [];
  for (const e of entries)
    for (const b of blocksOf(e)) {
      if (b.type !== "tool_use" || (typeof b.id === "string" && failed.has(b.id))) continue;
      for (const id of callLoads(b, offered)) {
        if (seen.has(id)) continue;
        seen.add(id);
        out.push(id);
      }
    }
  return out;
}

/**
 * `loadedSkillsFromTranscript` over a transcript that may not be flushed yet (`124`: SubagentStop fires
 * before the last turn reaches the file). Re-reads until it is complete or `waitMs` has passed; an
 * unreadable transcript ends the wait at once. `read` returns the text or null; `sleep` is injected.
 */
export async function awaitLoadedSkills(
  read: () => string | null,
  sleep: (ms: number) => Promise<void>,
  offered: readonly string[],
  finalText: string | null,
  waitMs = 3000,
  pollMs = 100,
  sinceMs: number | null = null,
  refusedIds: Iterable<string> = []
): Promise<LoadedSkills> {
  const attempts = Math.max(1, Math.ceil(waitMs / pollMs) + 1);
  let result: LoadedSkills = "unknown";
  for (let i = 0; i < attempts; i++) {
    const transcript = read();
    if (transcript === null) return "unknown";
    result = loadedSkillsFromTranscript(transcript, offered, finalText, sinceMs, refusedIds);
    if (result !== "unknown") return result;
    if (i < attempts - 1) await sleep(pollMs);
  }
  return result;
}
