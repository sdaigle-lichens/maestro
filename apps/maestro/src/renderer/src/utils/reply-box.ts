// `270`: the manager reply box's pure state pieces: the per-manager draft store and the completion list built from
// `managers.completions(key)`. No React, no IPC. Token grammar and insertion live in `reply-tokens.ts`.

import type { CompletionEntry, ManagerCompletions } from "../../../shared/ipc";
import { AGENT_TOKEN_PREFIX, agentToken, fileToken, matchNames, type ActiveTrigger } from "./reply-tokens";

// ---------------------------------------------------------------------------------------------------------------
// Drafts: an unsent reply per manager key, kept while the app is open (module memory, never written to disk).
// The manager page remounts per key, so the box reads its draft back from here when the user returns.
// ---------------------------------------------------------------------------------------------------------------

const drafts = new Map<string, string>();

/** The unsent text for this manager, "" when none. */
export function readDraft(key: string): string {
  return drafts.get(key) ?? "";
}

/** Keeps `text` as this manager's draft; blank text forgets it. */
export function saveDraft(key: string, text: string): void {
  if (text.trim() === "") drafts.delete(key);
  else drafts.set(key, text);
}

/**
 * `435`: moves the unsent draft from one key to another (a session key whose session now manages an epic: the page
 * moves to the epic's key). A draft already kept under `to` stays first, the moved one after it.
 */
export function moveDraft(from: string, to: string): void {
  if (from === to) return;
  const moved = readDraft(from);
  drafts.delete(from);
  if (moved.trim() === "") return;
  const kept = readDraft(to);
  saveDraft(to, kept.trim() === "" ? moved : `${kept}\n\n${moved}`);
}

/** Forgets this manager's draft (after a send). */
export function clearDraft(key: string): void {
  drafts.delete(key);
}

// ---------------------------------------------------------------------------------------------------------------
// The completion list
// ---------------------------------------------------------------------------------------------------------------

export type CompletionOptionKind = "skill" | "command" | "agent" | "file";

export interface CompletionOption {
  /** What picking inserts: `/name`, `@agent-<name>` or a file token (`@src/a.ts`, `@"my file.md"`). */
  token: string;
  /** The name shown (without the trigger). */
  label: string;
  description: string;
  kind: CompletionOptionKind;
  /** Where it comes from (`project`, `user`, a plugin name); "" for a file. */
  source: string;
}

/** How many options the list shows at most. */
export const COMPLETION_LIMIT = 50;

function fromEntries(
  entries: readonly CompletionEntry[],
  query: string,
  toToken: (name: string) => string,
  limit: number
): CompletionOption[] {
  const byName = new Map(entries.map((e) => [e.name, e] as const));
  return matchNames([...byName.keys()], query, limit).map((name) => {
    const e = byName.get(name)!;
    return { token: toToken(name), label: name, description: e.description, kind: e.kind, source: e.source };
  });
}

/**
 * The options for the word being typed: `/` lists skills and commands; `@` lists agents first, then the files
 * git tracks. Empty when nothing is typed as a trigger or nothing matches.
 */
export function completionOptions(
  trigger: ActiveTrigger | null,
  completions: ManagerCompletions | null,
  limit = COMPLETION_LIMIT
): CompletionOption[] {
  if (!trigger || !completions) return [];
  if (trigger.kind === "/") return fromEntries(completions.slash, trigger.query, (name) => `/${name}`, limit);
  // An agent is inserted as `@agent-<name>`; typing that prefix still matches by the name after it.
  const agentQuery = trigger.query.startsWith(AGENT_TOKEN_PREFIX)
    ? trigger.query.slice(AGENT_TOKEN_PREFIX.length)
    : trigger.query;
  const agents = fromEntries(completions.agents, agentQuery, agentToken, limit);
  const files = matchNames(completions.files, trigger.query, limit - agents.length).map((p): CompletionOption => ({
    token: fileToken(p),
    label: p,
    description: "",
    kind: "file",
    source: "",
  }));
  return [...agents, ...files];
}
