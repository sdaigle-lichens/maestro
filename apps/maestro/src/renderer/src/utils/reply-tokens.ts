// `270`: pure helpers behind the manager reply box's completions and drop. No React, no IPC, no
// node: the renderer imports this directly. The lists come from `managers.completions(key)`.
//
// Grammar (what counts as a token):
// - `/name`: a slash token only at the very start of the text (Claude Code reads a slash command or skill only
//   as the prompt's first word). Elsewhere (`see /usr/lib`) it is plain text.
// - `@name`: at the start of the text or after whitespace (an e-mail's `a@b` is not one). `name` runs to the next
//   whitespace, or is a double-quoted path (`@"my file.md"`) when it holds whitespace.
// - `@agent-<name>` names an agent (the form Claude Code's own @ typeahead inserts), any other `@name` a file.

/** What the user is typing at the cursor: a `/` or `@` word, its text after the trigger, and where it starts. */
export interface ActiveTrigger {
  kind: "/" | "@";
  query: string;
  /** Index of the `/` or `@` in the text. */
  start: number;
}

/** Text with the cursor after an edit. */
export interface TextEdit {
  text: string;
  cursor: number;
}

const WS = /\s/;

/** The `/` or `@` word that ends at `cursor`, or null when the cursor is not in one (see the grammar above). */
export function activeTrigger(text: string, cursor: number): ActiveTrigger | null {
  const at = Math.max(0, Math.min(cursor, text.length));
  let start = at;
  while (start > 0 && !WS.test(text[start - 1])) start--;
  const word = text.slice(start, at);
  if (word.startsWith("/") && start === 0) return { kind: "/", query: word.slice(1), start };
  if (word.startsWith("@") && !word.slice(1).includes("@")) return { kind: "@", query: word.slice(1), start };
  return null;
}

/** The prefix Claude Code's own @ typeahead puts before an agent's name (`@agent-reviewer`). */
export const AGENT_TOKEN_PREFIX = "agent-";

/** An agent as an `@` token: `@agent-<name>`. */
export function agentToken(name: string): string {
  return `@${AGENT_TOKEN_PREFIX}${name}`;
}

/** A path as an `@` token: `@src/a.ts`, or `@"my file.md"` when it holds whitespace. */
export function fileToken(p: string): string {
  return WS.test(p) ? `@"${p}"` : `@${p}`;
}

/** Replaces the trigger word under the cursor (all of it, also past the cursor) with `token` and one space. */
export function applyCompletion(text: string, cursor: number, trigger: ActiveTrigger, token: string): TextEdit {
  let end = Math.max(trigger.start, Math.min(cursor, text.length));
  while (end < text.length && !WS.test(text[end])) end++;
  const rest = text.slice(end);
  const glue = rest.startsWith(" ") || rest.startsWith("\n") ? "" : " ";
  const before = text.slice(0, trigger.start) + token + glue;
  return { text: before + rest, cursor: before.length + (glue ? 0 : 1) };
}

/** Inserts `token` at `cursor` as its own word: a space before it when glued to a word, one space after it. */
export function insertToken(text: string, cursor: number, token: string): TextEdit {
  const at = Math.max(0, Math.min(cursor, text.length));
  const head = text.slice(0, at);
  const tail = text.slice(at);
  const lead = head === "" || WS.test(head[head.length - 1]) ? "" : " ";
  const trail = tail.startsWith(" ") || tail.startsWith("\n") ? "" : " ";
  const before = head + lead + token + trail;
  return { text: before + tail, cursor: before.length + (trail ? 0 : 1) };
}

function toSlashes(p: string): string {
  return p.replace(/\\/g, "/");
}

/**
 * A dropped file's `@` token: relative to the manager's `projectRoot` when inside it (`@src/a.ts`), its absolute
 * path otherwise (`@/tmp/x.log`). The root itself is `@.`. Backslashes become `/`; `a/b` is not inside `a/bc`.
 */
export function dropToken(absPath: string, projectRoot: string): string {
  const file = toSlashes(absPath);
  const root = toSlashes(projectRoot).replace(/\/+$/, "");
  if (root && file === root) return "@.";
  if (root && file.startsWith(root + "/")) return fileToken(file.slice(root.length + 1));
  return fileToken(file);
}

/**
 * Up to `limit` names matching `query` (case-insensitive): names starting with it first, then names with a
 * `/` or `:` segment starting with it, then any containing it, each group in list order. An empty query
 * returns the first `limit` names.
 */
export function matchNames(names: readonly string[], query: string, limit = 50): string[] {
  const q = query.toLowerCase();
  if (!q) return names.slice(0, limit);
  const prefix: string[] = [];
  const segment: string[] = [];
  const inside: string[] = [];
  for (const name of names) {
    const n = name.toLowerCase();
    if (n.startsWith(q)) prefix.push(name);
    else if (n.split(/[/:]/).some((part) => part.startsWith(q))) segment.push(name);
    else if (n.includes(q)) inside.push(name);
    if (prefix.length >= limit) break;
  }
  return [...prefix, ...segment, ...inside].slice(0, limit);
}
