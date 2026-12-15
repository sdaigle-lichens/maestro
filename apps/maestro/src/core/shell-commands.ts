// `194`: a small reader of shell command text, for the approval guard. It splits a command line into
// the simple commands it would run, with quoting removed, so the guard judges what is executed rather
// than how it is spelled. It is not a shell: variables, globs and aliases stay as written.
//
// No imports, so the bundle that carries it runs under bare node.

export interface ShellCommand {
  /** The words, quotes and backslashes removed. A word built by `$(...)` or backticks contains `$`. */
  words: string[];
  /** Targets of `<` redirections. */
  inputs: string[];
  /** Bodies of the here-documents and here-strings fed to the command. */
  heredocs: string[];
  /** The earlier commands of the same pipeline. */
  piped: ShellCommand[];
  /** The commands of the process substitutions, `<(...)`, it is given. */
  substituted: ShellCommand[];
  /** `316`: targets of `>`, `>>`, `>|` and `&>` redirections. */
  outputs?: string[];
  /**
   * `316`: the command reads a pipe: it stands after a `|` (even when what is piped is a group or subshell, which
   * `piped` does not hold), or inside a group, subshell or loop that stands after one (`x | (true; bash)`).
   */
  pipedIn?: boolean;
  /** `316`: the words built by a `$(...)`, backtick or process substitution. */
  substitutedWords?: string[];
  /** `316`: the words (here-strings included) holding a parameter expansion: `$X`, `${...}`, `$1`, `$@`. */
  parameterWords?: string[];
  /**
   * `316`: the words (here-strings and input names included) the shell decodes before use: a `$'...'` holding a
   * backslash escape (`$'\x62ash'`), or a `$"..."`. Kept as written, escapes undecoded.
   */
  decodedWords?: string[];
}

/** `316`: what may follow a `$` to make a parameter expansion. */
const PARAMETER = /[A-Za-z_{0-9@*#?$!-]/;

/** `316`: the words that open and close a compound command, for what a piped-in group feeds. */
const OPENS = /^(?:\{|while|until|if|for|case|select)$/;
const CLOSES = /^(?:\}|done|fi|esac)$/;

/** Every simple command in `text`, those inside substitutions and subshells included. */
/** An argument that is program text rather than one plain word. */
export const isProgramText = (word: string): boolean => /[\s(]/.test(word);

/**
 * The program text another language or runner is given: its arguments that are text, its heredocs,
 * and the same from every piped or substituted command. Shared by the two judges that read it.
 */
export function inlineProgramText(command: ShellCommand, args: string[]): string {
  const sources = [...command.piped, ...command.substituted];
  return [
    ...args.filter(isProgramText),
    ...command.heredocs,
    ...sources.flatMap((p) => [...p.words.filter(isProgramText), ...p.heredocs]),
  ].join("\n");
}

export function shellCommands(text: string): ShellCommand[] {
  const out: ShellCommand[] = [];
  read(text, 0, "", out);
  return out;
}

/** Read from `start` up to the unmatched `closer` (`)`, a backtick, or none); returns the next index. */
function read(text: string, start: number, closer: "" | ")" | "`", out: ShellCommand[]): number {
  const fresh = (piped: ShellCommand[] = [], pipedIn = false): ShellCommand => ({
    words: [],
    inputs: [],
    heredocs: [],
    piped,
    substituted: [],
    outputs: [],
    pipedIn,
    substitutedWords: [],
    parameterWords: [],
    decodedWords: [],
  });
  let command = fresh();
  let word: string | null = null;
  let wordSubstituted = false;
  let wordParameter = false;
  let wordDecoded = false;
  /** A `|` ended the last command, and no command has stood since (`x | (`, `x |\n`). */
  let pendingPipe = false;
  /** The open groups and loops, and those of them that stand after a `|`: everything inside reads the pipe. */
  let groups = 0;
  const fedGroups: number[] = [];
  const feeding = () => pendingPipe || fedGroups.length > 0;
  const open = () => {
    groups += 1;
    if (command.pipedIn) fedGroups.push(groups);
  };
  const close = () => {
    if (fedGroups.at(-1) === groups) fedGroups.pop();
    groups = Math.max(0, groups - 1);
  };
  let redirect: "" | "in" | "out" | "here" | "doc" = "";
  let waiting: { delimiter: string; command: ShellCommand }[] = [];
  let depth = 0;
  let i = start;

  const add = (s: string) => {
    word = (word ?? "") + s;
  };
  const endWord = () => {
    if (word === null) return;
    if (wordParameter) command.parameterWords?.push(word);
    if (wordDecoded) command.decodedWords?.push(word);
    wordParameter = false;
    wordDecoded = false;
    if (redirect === "in") command.inputs.push(word);
    else if (redirect === "here") command.heredocs.push(word);
    else if (redirect === "doc") waiting.push({ delimiter: word, command });
    else if (redirect === "") {
      command.words.push(word);
      if (wordSubstituted) command.substitutedWords?.push(word);
    } else if (redirect === "out") command.outputs?.push(word);
    word = null;
    wordSubstituted = false;
    redirect = "";
  };
  const endCommand = (pipe = false) => {
    endWord();
    redirect = "";
    const used = command.words.length || command.inputs.length || command.heredocs.length;
    const waited = waiting.some((w) => w.command === command);
    if (used || waited) {
      out.push(command);
      const first = command.words[0] ?? "";
      if (OPENS.test(first)) open();
      else if (CLOSES.test(first)) close();
      pendingPipe = pipe;
    } else pendingPipe ||= pipe;
    // `316`: what follows a `|` reads it, also after a group or a line break (`(cat f) | bash`, `a |\nb`).
    command = fresh(pipe && (used || waited) ? [...command.piped, command] : [], feeding());
  };
  const substitution = (from: number, end: ")" | "`") => {
    add("$");
    wordSubstituted = true;
    return read(text, from, end, out);
  };
  /** The bodies of the pending here-documents, which begin at `from`. */
  const bodies = (from: number): number => {
    let at = from;
    for (const doc of waiting) {
      const lines: string[] = [];
      while (at < text.length) {
        const newline = text.indexOf("\n", at);
        const line = text.slice(at, newline === -1 ? text.length : newline);
        at = newline === -1 ? text.length : newline + 1;
        if (line.trim() === doc.delimiter) break;
        lines.push(line);
      }
      doc.command.heredocs.push(lines.join("\n"));
    }
    waiting = [];
    return at;
  };

  while (i < text.length) {
    const c = text[i] as string;
    const next = text[i + 1];
    if (c === closer && (c !== ")" || depth === 0)) {
      endCommand();
      return i + 1;
    }
    if (c === "\\") {
      if (next !== undefined && next !== "\n") add(next);
      i += 2;
    } else if (c === "'") {
      const end = text.indexOf("'", i + 1);
      add(text.slice(i + 1, end === -1 ? text.length : end));
      i = end === -1 ? text.length : end + 1;
    } else if (c === '"') {
      add("");
      i += 1;
      while (i < text.length && text[i] !== '"') {
        if (text[i] === "\\" && /["\\$`\n]/.test(text[i + 1] ?? "")) {
          if (text[i + 1] !== "\n") add(text[i + 1] as string);
          i += 2;
        } else if (text[i] === "$" && text[i + 1] === "(") i = substitution(i + 2, ")");
        else if (text[i] === "`") i = substitution(i + 1, "`");
        else {
          if (text[i] === "$" && PARAMETER.test(text[i + 1] ?? "")) wordParameter = true;
          add(text[i++] as string);
        }
      }
      i += 1;
    } else if (c === "$" && next === "(") i = substitution(i + 2, ")");
    else if (c === "$" && next === "'") {
      // `316`: ANSI-C quoting. `\'` does not end it; a backslash escape makes the word one the shell decodes.
      let end = i + 2;
      while (end < text.length && text[end] !== "'") end += text[end] === "\\" ? 2 : 1;
      const body = text.slice(i + 2, Math.min(end, text.length));
      if (body.includes("\\")) wordDecoded = true;
      add(body);
      i = end + 1;
    } else if (c === "$" && next === '"') {
      // `316`: a locale-translated string: the shell may replace its text.
      wordDecoded = true;
      i += 1;
    } else if (c === "$" && next !== undefined && PARAMETER.test(next)) {
      wordParameter = true;
      add(c);
      i += 1;
    } else if (c === "`") i = substitution(i + 1, "`");
    else if (c === "#" && word === null) {
      const newline = text.indexOf("\n", i);
      i = newline === -1 ? text.length : newline;
    } else if (c === " " || c === "\t" || c === "\r") {
      endWord();
      i += 1;
    } else if ((c === "<" || c === ">") && next === "(") {
      const from = out.length;
      i = substitution(i + 2, ")");
      command.substituted.push(...out.slice(from));
    } else if (c === "<" || c === ">" || (c === "&" && next === ">")) {
      // A number right before the operator is a file descriptor, not a word.
      if (word !== null && /^\d+$/.test(word)) word = null;
      endWord();
      const op = /^(<<<|<<-?|<&|<>|<|&>>?|>>|>&|>\||>)/.exec(text.slice(i, i + 3))?.[0] ?? c;
      redirect = op === "<<<" ? "here" : op.startsWith("<<") ? "doc" : op === "<" || op === "<>" ? "in" : "out";
      i += op.length;
    } else if (c === "\n") {
      endCommand();
      i = bodies(i + 1);
    } else if (c === "|") {
      endCommand(next !== "|");
      i += next === "|" || next === "&" ? 2 : 1;
    } else if (c === "(" && word !== null && /[@+?*!]$/.test(word)) {
      // `316`: an extglob (`@(a|b)`, live under `shopt -s extglob`) or a zsh glob qualifier (`*(.)`) is part of
      // the word, not a subshell. Kept as written up to its balanced `)`, for the guard to refuse it.
      let level = 0;
      do {
        if (text[i] === "(") level += 1;
        else if (text[i] === ")") level -= 1;
        add(text[i] as string);
        i += 1;
      } while (i < text.length && level > 0);
    } else if (c === ";" || c === "&" || c === "(" || c === ")") {
      if (c === "(") depth += 1;
      if (c === ")") depth -= 1;
      endCommand();
      if (c === "(") open();
      if (c === ")") {
        close();
        command.pipedIn = feeding();
      }
      i += 1;
    } else {
      add(c);
      i += 1;
    }
  }
  endCommand();
  return i;
}
