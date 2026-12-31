// `454`: the grammar of a sent message's waiting row, shared by every chat's reply box (the manager's, a worker's, an
// other session's) and by the worker tabs' launch-prompt rule. Pure and import-free, so the renderer imports it too.
//
// A sent text waits in a row until the transcript holds it. Plain text is matched as typed (folded to one line for a
// Docker worker). A `/name args` text that names a custom command or a skill is recorded by Claude Code in its own
// form (`<command-message>..</command-message><command-name>/name</command-name><command-args>args</command-args>`), so
// its row is matched to that form. Any other `/` text (a built-in such as `/clear`) is never recorded as a message:
// it gets no waiting row after a successful send.

/** A `/name args` text: the name without its slash, and the arguments, trimmed ("" when none). */
export interface SlashCommand {
  name: string;
  args: string;
}

/** What a sent text's waiting row waits for, or null: no waiting row (a built-in slash command). */
export type PendingMatch = { kind: "text"; text: string } | { kind: "command"; name: string; args: string };

const SLASH = /^\/([^\s/][^\s]*)(?:\s+([\s\S]*))?$/;

/** The slash command a typed text is, or null for any other text. Leading and trailing blanks are ignored. */
export function slashCommandOf(text: string): SlashCommand | null {
  const m = SLASH.exec(text.trim());
  return m ? { name: m[1] as string, args: (m[2] ?? "").trim() } : null;
}

/**
 * The waiting row of `sent` (the text exactly as it was sent). `customNames`: the custom commands' and skills' names
 * the reply box offers (its completions' `slash` entries, no slash). A slash text naming one of them waits for its
 * recorded form; any other slash text gets none; any other text waits for itself.
 */
export function pendingMatchFor(sent: string, customNames: readonly string[]): PendingMatch | null {
  const command = slashCommandOf(sent);
  if (!command) return { kind: "text", text: sent.trim() };
  return customNames.includes(command.name) ? { kind: "command", ...command } : null;
}

const RECORDED =
  /^<command-message>[^<]*<\/command-message>\s*<command-name>([^<]*)<\/command-name>\s*(?:<command-args>([\s\S]*)<\/command-args>)?$/;

/**
 * A slash command as Claude Code records it in the user's turn, or null. The name loses its slash; the arguments may
 * hold `<` (they run to the last `</command-args>`).
 */
export function recordedCommandOf(text: string): SlashCommand | null {
  const m = RECORDED.exec(text.trim());
  if (!m) return null;
  const name = (m[1] ?? "").trim().replace(/^\//, "");
  return name ? { name, args: (m[2] ?? "").trim() } : null;
}

/** Whether a transcript row's text is what `pending` waits for. */
export function rowMatchesPending(rowText: string, pending: PendingMatch): boolean {
  if (pending.kind === "text") return rowText.trim() === pending.text;
  const recorded = recordedCommandOf(rowText);
  return recorded !== null && recorded.name === pending.name && recorded.args === pending.args;
}
