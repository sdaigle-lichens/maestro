// `187`: how the hooks read the text of a Code Mode `REPL` snippet. A snippet is JavaScript, so a path
// or a program name can be built at run time; no static reading is complete. This file does two things:
// it folds the spellings that CAN be resolved without running the code (concatenated literals, joined
// path segments, the home directory, base64 or hex literals) so the guards judge the resolved text,
// and it names the constructs that cannot be resolved, which the guards then refuse (fail closed)
// when they sit beside file or process use. Shared by the approval guard and the channel write guard.
//
// No imports, so the bundles that carry it run under bare node.

/** A word in a snippet that can change a file or run a process (a plain read or log has none). */
export const REPL_WRITE_WORDS =
  /\b(?:write|append|unlink|rename|copy|mkdir|rmdir|rm|truncate|chmod|symlink|link|exec|spawn|fork|cp|mv|tee|sed)\w*|\w*Write\w*|\bopen(?:Sync)?\s*\([^)]*['"`](?:[wa]|r\+)[^'"`]*['"`]|O_(?:WRONLY|RDWR|CREAT|APPEND|TRUNC)/i;

/** The same, or a shell redirection. */
export const REPL_WRITES = new RegExp(`${REPL_WRITE_WORDS.source}|>`, "i");

/** Does the snippet read or write files, or start a process? */
const FS_OR_PROCESS =
  /\b(?:fs|fsp|child_process|execSync|execFileSync|execFile|spawn|spawnSync|fork|createReadStream|createWriteStream|readFile\w*|writeFile\w*|readdir\w*|openSync|unlink\w*|rename\w*|rmSync|mkdir\w*|copyFile\w*|appendFile\w*)\b|\bexec\s*\(|Bun\s*\.\s*(?:file|write|spawn)|\bDeno\s*\./;

/** Reaching the user's home directory at run time. */
const HOME_DERIVED =
  /\bos\s*\.\s*homedir\b|\bhomedir\s*\(|process\s*\.\s*env\s*(?:\.\s*(?:HOME|USERPROFILE)\b|\[\s*['"`](?:HOME|USERPROFILE))|\$\{?HOME\b|\bUSERPROFILE\b/;

/** Building the text to run or open from pieces the guard cannot see: decoding, `eval`, a computed module. */
const OPAQUE =
  /\beval\s*\(|\bnew\s+Function\b|\bFunction\s*\(|\.constructor\s*\(|\bvm\s*\.|\brequire\s*\(\s*[^'"`\s)]|\bimport\s*\(\s*[^'"`\s)]|\batob\s*\(|\bBuffer\s*\.\s*from\b|fromCharCode|fromCodePoint|\bunescape\s*\(|\.toString\s*\(\s*['"`](?:base64|hex)|\bString\s*\.\s*raw\b/;

/** Running text as code: it can do anything, with or without a visible `fs` word. */
const CODE_EXEC = /\beval\s*\(|\bnew\s+Function\b|\bFunction\s*\(|\bvm\s*\.\s*(?:run|Script|compile)/;

/** Starting a process, and joining array pieces with no separator (a program name built from fragments). */
const PROCESS_START = /\bchild_process\b|\bexec(?:Sync|File|FileSync)?\s*\(|\bspawn(?:Sync)?\s*\(|\bfork\s*\(/;
const EMPTY_JOIN = /\.join\s*\(\s*(['"`])\1\s*\)/;

/** Building a path or program name from parts: substitution, concatenation, `path.join` / `resolve`. */
const BUILT = /\$\{|['"`]\s*\+|\+\s*['"`]|\b(?:path\s*\.\s*)?(?:join|resolve)\s*\(|\.join\s*\(\s*['"`]{2}\s*\)/;

/** What makes a built path worth refusing: it may be aimed at the approvals, the key or the manager's commands. */
const SENSITIVE_HINT =
  /\.config|[\\/](?:keys|approvals)\b|\b(?:keys|approvals)[\\/]|\bapprovals\b|signing|maestro-(?:e|h)|APPROVALS_DIR/i;

/** A read-only git subcommand written out in full; any other `git` beside a built string is not judged. */
const SAFE_GIT =
  /^\s+(?:-\S+\s+)*(?:status|log|diff|show|rev-parse|rev-list|branch|ls-files|ls-tree|cat-file|describe|blame|grep|remote|config\s+--get|worktree\s+list|stash\s+list|merge-base|fetch|add)(?![\w-])/;

/** `'git ' + 'commit'` becomes `git commit`: adjacent literals merge (keeping the spaces inside them), quotes go. */
function joinLiterals(code: string): string {
  return code.replace(/['"`]\s*\+\s*['"`]/g, "").replace(/['"`]/g, "");
}

/** Does the snippet start a process (so a `git` in it may actually run)? */
export function replStartsProcess(code: string): boolean {
  return PROCESS_START.test(code);
}

function decodeLiterals(code: string): string {
  const out: string[] = [];
  for (const m of code.matchAll(
    /(?:\batob\s*\(|\bBuffer\s*\.\s*from\s*\()\s*['"`]([A-Za-z0-9+/=_-]{4,})['"`]\s*(?:,\s*['"`](base64|hex)['"`])?/g
  )) {
    try {
      out.push(Buffer.from(m[1] as string, (m[2] as "base64" | "hex" | undefined) ?? "base64").toString("utf8"));
    } catch {
      // not decodable: nothing to add
    }
  }
  return out.join("\n");
}

/**
 * The snippet with every spelling folded that can be resolved without running it: the home directory
 * written as `os.homedir()` or `process.env.HOME` becomes `home`, quotes and `+` between pieces go,
 * `path.join` arguments become one path, and base64 or hex literals are decoded and appended.
 */
export function foldRepl(code: string, home: string): string {
  // `process.env['HO' + 'ME']`: resolve the key name before looking for the home spellings.
  const named = code.replace(/process\s*\.\s*env\s*\[([^\]]*)\]/g, (all, key: string) =>
    /^(?:HOME|USERPROFILE)$/.test(
      joinLiterals(key)
        .replace(/\s*\+\s*/g, "")
        .trim()
    )
      ? "process.env.HOME"
      : all
  );
  const withHome = named
    .replace(
      /\$\{\s*(?:os\s*\.\s*homedir\s*\(\s*\)|homedir\s*\(\s*\)|process\s*\.\s*env\s*(?:\.\s*(?:HOME|USERPROFILE)|\[\s*['"`](?:HOME|USERPROFILE)['"`]\s*\]))\s*\}/g,
      home
    )
    .replace(
      /\bos\s*\.\s*homedir\s*\(\s*\)|\bhomedir\s*\(\s*\)|process\s*\.\s*env\s*(?:\.\s*(?:HOME|USERPROFILE)\b|\[\s*['"`](?:HOME|USERPROFILE)['"`]\s*\])/g,
      home
    );
  const folded = joinLiterals(withHome)
    .replace(/\s*\+\s*/g, "")
    .replace(/\s*,\s*/g, "/")
    .replace(/\/{2,}/g, "/");
  return `${code}\n${folded}\n${decodeLiterals(code)}`;
}

/**
 * True when the snippet runs text as code, or decodes or computes a module beside file use, or WRITES
 * or starts a process AND builds what it opens or runs in a way that cannot
 * be read statically (the home directory at run time, decoding, `eval`, a computed module), or builds
 * a path or program from parts while mentioning the approvals, the key or the manager's commands, or
 * `git` outside its read-only subcommands. The guards refuse it: plain literal paths and the dedicated
 * tools are always available. A snippet with none of these (logging, a literal read) is not touched.
 */
export function replCannotBeJudged(code: string): boolean {
  if (CODE_EXEC.test(code)) return true;
  if (!FS_OR_PROCESS.test(code)) return false;
  // Decoding and computed modules hide what is opened, so even a read is refused.
  if (OPAQUE.test(code)) return true;
  // A read of a literal or built path (or os/process info) is judged by the precise checks only: the
  // key and record paths it resolves to are denied there. Only a write or a process start fails closed.
  if (!REPL_WRITE_WORDS.test(code)) return false;
  if (HOME_DERIVED.test(code)) return true;
  if (!BUILT.test(code)) return false;
  if (SENSITIVE_HINT.test(code)) return true;
  if (PROCESS_START.test(code) && EMPTY_JOIN.test(code)) return true;
  const folded = joinLiterals(code).replace(/\s*\+\s*/g, "");
  return [...folded.matchAll(/\bgit\b/g)].some((m) => !SAFE_GIT.test(folded.slice((m.index ?? 0) + 3)));
}

// ---------------------------------------------------------------------------------------------------
// 223: what a CHANNEL-ONLY agent (reviewer, refactor) may do in a Code Mode snippet. Its only tools
// there are REPL and Poll, so a snippet is the only way to run its checks. The old rule refused any
// snippet with a word like write, exec, rm or link anywhere in its text (comments, labels and
// tools.Write included), so a reviewer could neither run vitest nor write its channel file through one.
// A snippet's inner tool calls (tools.Write, tools.Edit, tools.Bash) reach the PreToolUse hooks one by
// one, and the Write guard judges the file ones. So the snippet itself is refused only when it changes
// files or starts a process by a route no hook sees, or runs a shell command that is not a read-only
// check. Nothing else is loosened: a file-changing command stays refused.
// ---------------------------------------------------------------------------------------------------

/** Redirections that change nothing a lane or the tree could notice (matched at the start of a word). */
const HARMLESS_REDIRECT = /(?:\d?>\s*\/dev\/null|&>\s*\/dev\/null|\d>&\d)(?![\w/.])/y;

// The COMMAND check is a default-deny table of exact templates, not a judgement of flags: a command is
// admitted only when its program (and git subcommand, or pnpm script) has a template, every option is
// listed for that template, an option that takes a value has a value of the listed kind, and every
// operand has the listed shape. Anything not listed is refused. A path operand is a plain path without a
// leading dash and never under the agent's own channel lane (the lane is written by the agent, so a
// config, recipe or test file there is attacker-controlled).

/** Reporters that print to the console only; any other one (html, json, junit, a path) can write files. */
const CONSOLE_REPORTERS = new Set(["default", "verbose", "dot", "tap", "basic"]);

/** A value an option takes, by kind. */
const VALUE: Record<string, (v: string) => boolean> = {
  path: (v) => pathOk(v),
  num: (v) => /^\d+$/.test(v),
  word: (v) => /^[\w@.:,/+=%-]+$/.test(v) && !v.startsWith("-"),
  text: (v) => !v.startsWith("-"),
  glob: (v) => /^[\w@.+%,*?-]+$/.test(v) && !v.startsWith("-"),
  /**
   * One plain git revision (`457`): a name or id, then only ~N and ^N steps. No range (a..b, and the
   * rev^!, rev^@ and rev^- spellings of one), no leading dash, no rev:path, @{...} or shell character.
   */
  rev: (v) => /^\w(?:[\w./-]*\w)?(?:~\d*|\^\d*)*$/.test(v) && !v.includes(".."),
  range: (v) => /^\d+(?:,\d+)?$/.test(v),
  vreporter: (v) => v.split(",").every((r) => CONSOLE_REPORTERS.has(r) || r === "json"),
  reporter: (v) => v.split(",").every((r) => CONSOLE_REPORTERS.has(r)),
  fmt: (v) => ["stylish", "compact", "unix", "json"].includes(v),
};

type Tpl = {
  /** Options without a value; "-N" admits -5 style counts. */
  flags?: string[];
  /** Options with a value, by kind; the --name=value spelling is read the same way. */
  values?: Record<string, string>;
  /** Operands: plain paths, plain text, anything, or an exact list of words. */
  ops: "paths" | "text" | "any" | string[];
  /** The first operand is a search pattern (any text, no path rules). */
  pattern?: boolean;
  /** A "--" then operands is allowed. */
  dashdash?: boolean;
  max?: number;
  /** At least one of these options must be present. */
  need?: string[];
  /** Operands are allowed only with --list / -l (git branch). */
  listOnly?: boolean;
};

const own = <T>(o: Record<string, T> | undefined, k: string): T | undefined =>
  o !== undefined && Object.prototype.hasOwnProperty.call(o, k) ? o[k] : undefined;

/** The agent's channel lane (and the rest of .claude, bar the folders a reviewer reads). */
const LANE = /(?:^|\/)\.claude(?!\/(?:skills|rules|agents|commands|maestro-tasks)(?:\/|$)|\/maestro\.json$)/i;
/** A glob segment may not start with a dot (it would reach .claude by pattern), and a path may not climb. */
const noLane = (p: string) => !LANE.test(p) && p.split("/").every((s) => !/[*?]/.test(s) || !s.startsWith("."));
function pathOk(p: string): boolean {
  return /^[\w@/.+=%,:*?-]+$/.test(p) && !p.startsWith("-") && !p.split("/").includes("..") && noLane(p);
}

function operandOk(ops: Tpl["ops"], a: string): boolean {
  if (Array.isArray(ops)) return ops.includes(a);
  if (ops === "paths") return pathOk(a);
  if (ops === "text") return !a.startsWith("-") && !/[[\]{}]/.test(a) && noLane(a);
  return ops === "any";
}

function fits(tpl: Tpl, args: string[]): boolean {
  let pattern = tpl.pattern === true;
  let operands = 0;
  let afterDashes = false;
  for (let k = 0; k < args.length; k += 1) {
    const a = args[k] as string;
    if (!afterDashes) {
      if (a === "--") {
        if (!tpl.dashdash) return false;
        afterDashes = true;
        continue;
      }
      if (tpl.flags?.includes(a) || (tpl.flags?.includes("-N") && /^-\d+$/.test(a))) continue;
      const eq = a.indexOf("=");
      const named = eq > 2 && a.startsWith("--") ? a.slice(0, eq) : a;
      const kind = own(tpl.values, named);
      if (kind !== undefined) {
        const v = named === a ? args[(k += 1)] : a.slice(eq + 1);
        if (v === undefined || !(VALUE[kind] as (v: string) => boolean)(v)) return false;
        if (named === "-e") pattern = false;
        continue;
      }
      const glued = /^(-[A-Za-z])(\d+)$/.exec(a);
      if (glued && own(tpl.values, glued[1] as string) === "num") continue;
      const letters = /^-[A-Za-z]{2,}$/.test(a) ? a.slice(1).split("") : [];
      if (letters.length > 0 && letters.every((l) => tpl.flags?.includes("-".concat(l)))) continue;
      if (a.startsWith("-") && tpl.ops !== "any") return false;
    }
    operands += 1;
    if (pattern && !afterDashes) {
      pattern = false;
      if (a.startsWith("-")) return false;
    } else if (!operandOk(tpl.ops, a)) return false;
  }
  if (tpl.max !== undefined && operands > tpl.max) return false;
  if (tpl.need && !tpl.need.some((f) => args.includes(f))) return false;
  return !(tpl.listOnly && operands > 0 && !args.some((a) => a === "--list" || a === "-l"));
}

const CHECK_RECIPES = ["test", "lint", "typecheck", "check", "verify"];
/**
 * Package scripts known to only read (they may refresh a tool cache). A check:* name not named here is
 * refused: check:sandbox writes a temporary AppArmor profile when it fails. Swept for writes: the root
 * and apps/maestro scripts test, lint, check, typecheck, verify, and the just recipes of the same names.
 */
const SCRIPTS = new Set(CHECK_RECIPES);

/** Direct tools (bare, or from node_modules/.bin) and what pnpm exec may run. */
const TOOLS: Record<string, Tpl> = {
  vitest: {
    flags: ["--silent", "--no-color", "--run"],
    values: { "--reporter": "vreporter", "--project": "word", "-t": "text", "--testNamePattern": "text" },
    ops: "paths",
  },
  eslint: {
    flags: ["--quiet", "--no-warn-ignored", "--no-color", "--color"],
    values: { "--max-warnings": "num", "--format": "fmt", "-f": "fmt" },
    ops: "paths",
  },
  prettier: {
    flags: ["--check", "-c", "--list-different", "-l", "--no-color", "--ignore-unknown"],
    need: ["--check", "-c", "--list-different", "-l"],
    ops: "paths",
  },
  tsc: {
    flags: ["--noEmit", "--skipLibCheck"],
    values: { "-p": "path", "--project": "path" },
    need: ["--noEmit"],
    ops: [],
  },
  turbo: { values: { "--filter": "word" }, ops: ["run", ...CHECK_RECIPES] },
};
const JUST: Tpl = {
  flags: ["--list", "-l", "--summary", "--dry-run", "-n", "--evaluate"],
  values: { "--justfile": "path", "-f": "path", "--working-directory": "path", "-d": "path" },
  ops: CHECK_RECIPES,
};
const PKG_SCRIPT: Tpl = { ops: "paths" };
/** What may follow the "--" of a package script: only options that cannot write. */
const PKG_AFTER: Tpl = {
  flags: ["--silent", "--no-color", "--run", "--quiet"],
  values: { "--reporter": "reporter" },
  ops: "paths",
};

const GIT_REV = [
  "--stat",
  "--shortstat",
  "--numstat",
  "--name-only",
  "--name-status",
  "--no-color",
  "--summary",
  "-p",
  "--patch",
];
const GIT: Record<string, Tpl> = {
  status: { flags: ["-s", "--short", "-b", "--branch", "--porcelain"], ops: "text", dashdash: true },
  diff: {
    flags: [
      ...GIT_REV,
      "--cached",
      "--staged",
      "-w",
      "--ignore-all-space",
      "--check",
      "--no-ext-diff",
      "--minimal",
      "--word-diff",
    ],
    values: { "-U": "num", "--unified": "num", "--diff-filter": "word", "--word-diff": "word" },
    ops: "text",
    dashdash: true,
  },
  log: {
    flags: [
      ...GIT_REV,
      "-N",
      "--oneline",
      "--graph",
      "--decorate",
      "--no-decorate",
      "--all",
      "--no-merges",
      "--merges",
      "--reverse",
      "--abbrev-commit",
      "--first-parent",
      "--follow",
    ],
    values: {
      "-n": "num",
      "--max-count": "num",
      "--format": "text",
      "--pretty": "text",
      "--since": "text",
      "--until": "text",
      "--author": "text",
      "--grep": "text",
      "--diff-filter": "word",
      "--date": "word",
      "-S": "text",
      "-G": "text",
    },
    ops: "text",
    dashdash: true,
  },
  show: {
    flags: [...GIT_REV, "--oneline", "--no-patch", "-s"],
    values: { "--format": "text", "--pretty": "text" },
    ops: "text",
    dashdash: true,
  },
  "rev-parse": {
    flags: [
      "--show-toplevel",
      "--abbrev-ref",
      "--short",
      "--verify",
      "--git-dir",
      "--is-inside-work-tree",
      "--show-prefix",
      "--symbolic-full-name",
      "--git-common-dir",
      "--absolute-git-dir",
    ],
    ops: "text",
  },
  branch: {
    flags: ["-a", "-r", "-v", "-vv", "--all", "--remotes", "--list", "-l", "--show-current"],
    values: { "--contains": "text", "--merged": "text", "--no-merged": "text", "--points-at": "text" },
    ops: "text",
    listOnly: true,
  },
  "ls-files": {
    flags: [
      "-m",
      "-o",
      "-d",
      "-s",
      "-c",
      "--cached",
      "--others",
      "--modified",
      "--deleted",
      "--stage",
      "--exclude-standard",
      "--full-name",
      "--error-unmatch",
    ],
    ops: "text",
    dashdash: true,
  },
  grep: {
    flags: ["-n", "-i", "-l", "-L", "-c", "-w", "-v", "-E", "-F", "-P", "-I", "-h", "-H", "-o", "-q", "--no-color"],
    values: { "-e": "text", "-A": "num", "-B": "num", "-C": "num", "-m": "num", "--max-count": "num" },
    pattern: true,
    ops: "text",
    dashdash: true,
  },
  blame: {
    flags: ["-w", "-s", "-e", "-l", "--porcelain", "--line-porcelain"],
    values: { "-L": "range" },
    ops: "text",
    dashdash: true,
  },
  "ls-tree": { flags: ["-r", "-d", "-l", "--name-only", "--full-name"], ops: "text" },
  "cat-file": { flags: ["-p", "-t", "-s", "-e"], ops: "text" },
  "merge-base": { flags: ["--is-ancestor", "--fork-point", "--all"], ops: "text" },
  "rev-list": {
    flags: ["--count", "--reverse", "--no-merges", "--all", "--oneline"],
    values: { "-n": "num", "--max-count": "num" },
    ops: "text",
    dashdash: true,
  },
  "stash list": { flags: ["--stat"], ops: [] },
  "stash show": { flags: ["--stat", "-p"], ops: "text" },
  "worktree list": { flags: ["--porcelain"], ops: [] },
  remote: { flags: ["-v"], ops: [] },
};

function gitFits(args: string[]): boolean {
  let i = 0;
  while (args[i]?.startsWith("-")) {
    const a = args[i] as string;
    if (a === "-C" && args[i + 1] !== undefined && pathOk(args[i + 1] as string)) i += 2;
    else if (a === "--no-pager" || a === "--no-optional-locks" || a === "-P") i += 1;
    else return false; // -c can run a program through an alias or a pager
  }
  const sub = args[i];
  if (!sub) return false;
  const two = own(GIT, sub.concat(" ", args[i + 1] ?? ""));
  if (two) return fits(two, args.slice(i + 2));
  const one = own(GIT, sub);
  return one !== undefined && fits(one, args.slice(i + 1));
}

const GREP_FLAGS = ["-n", "-i", "-c", "-l", "-L", "-w", "-v", "-F", "-H", "-h", "-o", "-q", "-s", "-x", "-I"];
const GREP: Tpl = {
  flags: [...GREP_FLAGS, "-E", "-r", "-R"],
  values: {
    "-e": "text",
    "-A": "num",
    "-B": "num",
    "-C": "num",
    "-m": "num",
    "--include": "glob",
    "--exclude": "glob",
    "--exclude-dir": "glob",
  },
  pattern: true,
  ops: "paths",
};
/** Read-only inspection programs. */
const READ: Record<string, Tpl> = {
  cat: { flags: ["-n", "-b", "-s", "-A", "-E", "-T"], ops: "paths" },
  head: { flags: ["-N"], values: { "-n": "num", "-c": "num" }, ops: "paths" },
  tail: { flags: ["-N"], values: { "-n": "num", "-c": "num" }, ops: "paths" },
  ls: { flags: ["-l", "-a", "-A", "-1", "-h", "-R", "-d", "-t", "-S", "-r", "-F"], ops: "paths" },
  wc: { flags: ["-l", "-w", "-c", "-m"], ops: "paths" },
  grep: GREP,
  egrep: GREP,
  fgrep: GREP,
  rg: {
    flags: [...GREP_FLAGS, "-S", "-N", "-U", "--no-heading", "--files", "--hidden", "--no-line-number"],
    values: {
      "-e": "text",
      "-A": "num",
      "-B": "num",
      "-C": "num",
      "-m": "num",
      "-g": "text",
      "--glob": "text",
      "-t": "word",
      "--type": "word",
    },
    pattern: true,
    ops: "paths",
  },
  sort: {
    flags: ["-n", "-r", "-u", "-f", "-h", "-V", "-b", "-s"],
    values: { "-k": "word", "-t": "word" },
    ops: "paths",
  },
  uniq: { flags: ["-c", "-d", "-u", "-i"], ops: "paths", max: 1 },
  find: {
    flags: ["-print", "-empty", "-o", "-a", "-not", "!", "(", ")"],
    values: {
      "-name": "text",
      "-iname": "text",
      "-path": "text",
      "-ipath": "text",
      "-type": "word",
      "-maxdepth": "num",
      "-mindepth": "num",
      "-newer": "path",
    },
    ops: "paths",
  },
  echo: { flags: ["-n"], ops: "any" },
  printf: { ops: "any" },
  pwd: { ops: [] },
  true: { ops: [] },
  false: { ops: [] },
  sleep: { ops: "any" },
  test: { ops: "any" },
  "[": { ops: "any" },
  diff: { flags: ["-u", "-q", "-r", "-w", "-b"], ops: "paths" },
  stat: { flags: ["-L"], values: { "-c": "text" }, ops: "paths" },
  file: { flags: ["-b", "-i", "-L"], ops: "paths" },
  which: { flags: ["-a"], ops: "text" },
  tr: { flags: ["-d", "-s", "-c"], ops: "any" },
  cut: { values: { "-d": "text", "-f": "word", "-c": "word" }, ops: "paths" },
  nl: { ops: "paths" },
  basename: { ops: "text" },
  dirname: { ops: "text" },
  realpath: { flags: ["-e", "-m", "-s", "-q"], ops: "text" },
  uname: { flags: ["-s", "-n", "-r", "-m", "-a", "-o", "-p", "-v"], ops: [] },
  date: { flags: ["-u", "-R", "-I"], ops: "text" },
  du: { flags: ["-h", "-s", "-a", "-c", "-k"], values: { "-d": "num", "--max-depth": "num" }, ops: "paths" },
  df: { flags: ["-h", "-k", "-T"], ops: "paths" },
};

/** A tool by bare name or from node_modules/.bin, run with these arguments. */
function toolFits(program: string | undefined, args: string[]): boolean {
  const bare = program?.startsWith("node_modules/.bin/") ? program.slice(18) : program;
  const tpl = bare === undefined || bare.includes("/") ? undefined : own(TOOLS, bare);
  return tpl !== undefined && fits(tpl, args);
}

/** pnpm, npm or yarn: a check script (optionally for a package) or an exec of a check tool. */
function packageRunFits(args: string[]): boolean {
  let i = 0;
  while (args[i]?.startsWith("-")) {
    const a = args[i] as string;
    const v = args[i + 1];
    if ((a === "--filter" || a === "-F") && v !== undefined && VALUE.word?.(v)) i += 2;
    else if ((a === "--dir" || a === "-C") && v !== undefined && pathOk(v)) i += 2;
    else return false;
  }
  let sub = args[i];
  if (sub === "run" || sub === "run-script") sub = args[(i += 1)];
  if (sub === "exec") return toolFits(args[i + 1], args.slice(i + 2));
  if (sub === undefined) return false;
  if (!SCRIPTS.has(sub)) return toolFits(sub, args.slice(i + 1));
  const rest = args.slice(i + 1);
  const cut = rest.indexOf("--");
  const after = cut < 0 ? [] : rest.slice(cut + 1);
  return fits(PKG_SCRIPT, rest.slice(0, cut < 0 ? rest.length : cut)) && fits(PKG_AFTER, after);
}

/** sed -n 'A,Bp' paths: a plain range print, no script that can write. */
function sedFits(args: string[]): boolean {
  let k = 0;
  let quiet = false;
  for (; k < args.length; k += 1) {
    const a = args[k];
    if (a === "-n" || a === "--quiet" || a === "--silent") quiet = true;
    else if (a !== "-s") break;
  }
  return quiet && /^(?:\d+|\$)(?:,(?:\d+|\$))?p$/.test(args[k] ?? "") && args.slice(k + 1).every(pathOk);
}

/**
 * `457`: just affected-tests, whole and in three forms only: no argument, --list, or --base with one plain
 * revision. Its name is a convention like test and verify: it runs the project's own recipe. On purpose not
 * in CHECK_RECIPES, which would also admit it as a package script, a turbo task, after a justfile or
 * folder option, or beside a second recipe.
 */
function affectedTestsFits(args: string[]): boolean {
  if (args[0] !== "affected-tests") return false;
  if (args.length === 1) return true;
  if (args.length === 2) return args[1] === "--list";
  return args.length === 3 && args[1] === "--base" && VALUE.rev?.(args[2] as string) === true;
}

/**
 * `457`: just affected-tests stands alone in its command: no second command before or after it, no pipe and
 * no redirection, the harmless ones included. The other recipes may be chained with admitted commands.
 */
const CHAIN_OR_REDIRECT = /[;|&<>\n\r]/;
function affectedTestsAlone(command: string, segs: string[][]): boolean {
  const uses = segs.some(([program, ...args]) => program === "just" && affectedTestsFits(args));
  return !uses || !CHAIN_OR_REDIRECT.test(command.trim());
}

function commandFits(program: string, args: string[]): boolean {
  if (program === "git") return gitFits(args);
  if (program === "pnpm" || program === "npm" || program === "yarn") return packageRunFits(args);
  if (program === "just") return affectedTestsFits(args) || fits(JUST, args);
  if (program === "sed") return sedFits(args);
  if (program.startsWith("node_modules/.bin/") || own(TOOLS, program)) return toolFits(program, args);
  const tpl = own(READ, program);
  return tpl !== undefined && fits(tpl, args);
}

/**
 * Splits a command into simple commands and their words, quotes removed. Returns null when it holds
 * anything the table cannot judge: a substitution, an unquoted redirect or bracket, a variable, a
 * backslash outside single quotes, a comment, or a control character outside single quotes.
 */
function shellSegments(cmd: string): string[][] | null {
  const segs: string[][] = [];
  let words: string[] = [];
  let cur: string | null = null;
  const endWord = () => {
    if (cur !== null) words.push(cur);
    cur = null;
  };
  const endSeg = () => {
    endWord();
    if (words.length > 0) segs.push(words);
    words = [];
  };
  let i = 0;
  while (i < cmd.length) {
    const c = cmd.charAt(i);
    HARMLESS_REDIRECT.lastIndex = i;
    if (cur === null && HARMLESS_REDIRECT.test(cmd)) {
      i = HARMLESS_REDIRECT.lastIndex;
    } else if (c === "'") {
      const j = cmd.indexOf("'", i + 1);
      if (j < 0) return null;
      cur = (cur ?? "").concat(cmd.slice(i + 1, j));
      i = j + 1;
    } else if (c === '"') {
      let j = i + 1;
      let s = "";
      while (j < cmd.length && cmd.charAt(j) !== '"') {
        const d = cmd.charAt(j);
        if (d === BACKSLASH || d === "$" || d === TICK) return null;
        s = s.concat(d);
        j += 1;
      }
      if (j >= cmd.length) return null;
      cur = (cur ?? "").concat(s);
      i = j + 1;
    } else if (c === " " || c === "\t") {
      endWord();
      i += 1;
    } else if (c === NEWLINE || c === ";" || c === "|" || c === "&") {
      endSeg();
      i += 1;
    } else {
      if (c < " " || "<>(){}$".includes(c) || c === TICK || c === BACKSLASH || (c === "#" && cur === null)) return null;
      cur = (cur ?? "").concat(c);
      i += 1;
    }
  }
  endSeg();
  return segs;
}

/**
 * Is this shell command made only of commands that fit a read-only template? Substitutions, a
 * redirection to a file, an environment assignment, an option or operand a template does not list, and any
 * program without a template all make it false.
 */
export function shellCommandIsReadOnly(command: string): boolean {
  const segs = shellSegments(command);
  if (!segs || segs.length === 0) return false;
  if (!affectedTestsAlone(command, segs)) return false;
  return segs.every(([program, ...args]) => program !== undefined && commandFits(program, args));
}

// ---------------------------------------------------------------------------------------------------
// 223: DEFAULT-DENY check of a channel-only agent's Code Mode snippet. The snippet is read as tokens and
// admitted only when every name it reaches is on a short allow-list; there is no list of bad names to
// keep up with. Tool calls it makes (Write, Edit, Read, ...) reach the PreToolUse hook one by one, so the
// Write guard judges their paths; the one tool it cannot judge by name, Bash, must carry a literal command.

type Tok = { k: "id" | "str" | "num" | "p"; v: string; dynamic?: boolean };

class Unreadable extends Error {}

const TICK = String.fromCharCode(96);
const BACKSLASH = String.fromCharCode(92);
const NEWLINE = String.fromCharCode(10);
const PUNCT = "(){}[];:,.?!~%^&|*<>=+-";

/** Words a snippet may use as plain control flow. Everything else not declared in it is a global to refuse. */
const KEYWORDS = new Set([
  "const",
  "let",
  "await",
  "async",
  "return",
  "if",
  "else",
  "for",
  "of",
  "in",
  "while",
  "do",
  "break",
  "continue",
  "try",
  "catch",
  "finally",
  "throw",
  "typeof",
  "void",
  "true",
  "false",
  "null",
]);
/** Globals that are plain values. */
const VALUE_GLOBALS = new Set([
  "undefined",
  "NaN",
  "Infinity",
  "Number",
  "String",
  "Boolean",
  "parseInt",
  "parseFloat",
  "isNaN",
]);
/**
 * Tools a snippet may call: a Write or Edit is judged by the Write guard, the rest only read.
 * `427`: this allow-list (with HELPER_CALLS, NAMESPACES, NEW_OK and the read-only Bash templates) also
 * decides when the approval guard's landing gate stays quiet: `landingStops` reports no commit or merge
 * for a snippet `confinedReplRefusal` admits. Never admit a name here that starts a process directly or
 * runs a commit: the landing gate would stop seeing it (a test pins this).
 */
const TOOL_NAMES = new Set(["Bash", "Write", "Edit", "MultiEdit", "Read", "Grep", "Glob", "Poll"]);
/** Harmless REPL helpers, callable only. */
const HELPER_CALLS = new Set(["log", "preview", "sleep"]);
/** Namespaces reached only through these members (or called, for the ones that are functions). */
const NAMESPACES: Record<string, string[]> = {
  Object: ["keys", "values", "entries", "fromEntries", "assign"],
  Array: ["isArray", "from", "of"],
  JSON: ["parse", "stringify"],
  Promise: ["all", "allSettled", "race", "resolve", "reject"],
  Math: ["abs", "ceil", "floor", "max", "min", "round", "pow", "sign", "sqrt", "trunc"],
  console: ["log", "error", "warn", "info"],
  Date: ["now"],
  fs: ["readFileSync", "readdirSync", "existsSync", "statSync"],
};
/** The only ways from a value to the function constructor or to a call that skips the checks. */
/** Constructors a snippet may call with new (plain data, no code or process). */
const NEW_OK = new Set(["Date", "Set", "Map", "Array", "Error"]);
const REFLECTIVE = new Set(["constructor", "prototype", "call", "apply", "bind", "caller", "callee", "arguments"]);
/** Keys a Bash call may carry; each value must be a literal. Anything else (a sandbox override) is refused. */
const BASH_KEYS = new Set(["command", "description", "timeout"]);

const REFUSE_TEMPLATE =
  "it uses <WHAT>, which a channel-only snippet may not reach, since it can reach code that writes a file or starts a process no guard judges. Use tools.Bash with a literal read-only command, tools.Write for your own channel file, or plain code on data";
function refuse(what: string): string {
  return REFUSE_TEMPLATE.replace("<WHAT>", () => JSON.stringify(what));
}

const isIdStart = (c: string) => /[A-Za-z_$]/.test(c) || c.charCodeAt(0) > 127;
const isIdPart = (c: string) => /[0-9A-Za-z_$]/.test(c) || c.charCodeAt(0) > 127;
const isDigit = (c: string) => c >= "0" && c <= "9";

/** Reads the snippet into tokens; a template literal keeps its text and its expressions in parentheses. */
function tokenize(code: string): Tok[] {
  let i = 0;
  const scan = (out: Tok[], inExpr: boolean): void => {
    let depth = 0;
    while (i < code.length) {
      const c = code.charAt(i);
      const next = code.charAt(i + 1);
      if (c === " " || c === NEWLINE || c === "\t" || c === "\r") {
        i += 1;
      } else if (c === "/" && next === "/") {
        const end = code.indexOf(NEWLINE, i);
        i = end < 0 ? code.length : end;
      } else if (c === "/" && next === "*") {
        const end = code.indexOf("*/", i + 2);
        if (end < 0) throw new Unreadable("it has an unterminated comment");
        i = end + 2;
      } else if (c === "/") {
        const prev = out[out.length - 1];
        const isWord = prev?.k === "id" && !KEYWORDS.has(prev.v);
        const isLiteral = prev?.k === "id" && ["true", "false", "null"].includes(prev.v);
        if (prev && (prev.k === "num" || prev.k === "str" || isWord || isLiteral || prev.v === "]")) {
          out.push({ k: "p", v: "/" });
          i += 1;
        } else if (
          !prev ||
          prev.k === "id" ||
          (prev.k === "p" && ("(,=:[{!&|?;*%<>^~".includes(prev.v) || prev.v === "=>"))
        ) {
          // A regex literal, scanned the way the language scans it, so nothing after it is hidden.
          let j = i + 1;
          let inClass = false;
          for (;;) {
            const ch = code.charAt(j);
            if (j >= code.length || ch === NEWLINE || ch === "\r" || ch.charCodeAt(0) > 0x2027) {
              throw new Unreadable("it has an unterminated regex literal");
            }
            if (ch === BACKSLASH) j += 1;
            else if (ch === "[") inClass = true;
            else if (ch === "]") inClass = false;
            else if (ch === "/" && !inClass) break;
            j += 1;
          }
          let k = j + 1;
          while (k < code.length && isIdPart(code.charAt(k))) k += 1;
          if (code.slice(j + 1, k).includes("v")) throw new Unreadable("it has a regex with the v flag");
          out.push({ k: "num", v: "/regex/" });
          i = k;
        } else {
          throw new Unreadable(
            "it has a slash after a bracket or sign that could be a regex or a division; put the value in a variable first"
          );
        }
      } else if (c === "'" || c === '"') {
        let j = i + 1;
        while (j < code.length && code.charAt(j) !== c) {
          if (code.charAt(j) === NEWLINE) throw new Unreadable("it has an unterminated string");
          j += code.charAt(j) === BACKSLASH ? 2 : 1;
        }
        if (j >= code.length) throw new Unreadable("it has an unterminated string");
        out.push({ k: "str", v: code.slice(i + 1, j) });
        i = j + 1;
      } else if (c === TICK) {
        const inner: Tok[] = [];
        let dynamic = false;
        let j = i + 1;
        const start = j;
        for (;;) {
          if (j >= code.length) throw new Unreadable("it has an unterminated template string");
          const ch = code.charAt(j);
          if (ch === TICK) break;
          if (ch === "$" && code.charAt(j + 1) === "{") {
            dynamic = true;
            i = j + 2;
            inner.push({ k: "p", v: "(" });
            scan(inner, true);
            inner.push({ k: "p", v: ")" });
            j = i;
          } else {
            j += ch === BACKSLASH ? 2 : 1;
          }
        }
        out.push({ k: "str", v: code.slice(start, j), dynamic }, ...inner);
        i = j + 1;
      } else if (isIdStart(c)) {
        let j = i + 1;
        while (j < code.length && isIdPart(code.charAt(j))) j += 1;
        out.push({ k: "id", v: code.slice(i, j) });
        i = j;
      } else if (isDigit(c) || (c === "." && isDigit(next))) {
        let j = i + 1;
        while (j < code.length && (isIdPart(code.charAt(j)) || code.charAt(j) === ".")) j += 1;
        out.push({ k: "num", v: code.slice(i, j) });
        i = j;
      } else if (c === "." && next === "." && code.charAt(i + 2) === ".") {
        out.push({ k: "p", v: "..." });
        i += 3;
      } else if (c === "?" && next === "." && !isDigit(code.charAt(i + 2))) {
        out.push({ k: "p", v: "?." });
        i += 2;
      } else if (c === "=" && next === ">") {
        out.push({ k: "p", v: "=>" });
        i += 2;
      } else if (PUNCT.includes(c)) {
        if (c === "}" && inExpr && depth === 0) {
          i += 1;
          return;
        }
        if (c === "{") depth += 1;
        if (c === "}") depth -= 1;
        out.push({ k: "p", v: c });
        i += 1;
      } else {
        throw new Unreadable("it has a character the guard cannot read");
      }
    }
    if (inExpr) throw new Unreadable("it has an unterminated template expression");
  };
  const out: Tok[] = [];
  scan(out, false);
  return out;
}

const OPENERS = "([{";
const CLOSERS = ")]}";

/** Index of the bracket that closes the one at `open`, or -1. */
function closeOf(toks: Tok[], open: number): number {
  let depth = 0;
  for (let k = open; k < toks.length; k += 1) {
    const t = toks[k] as Tok;
    if (t.k !== "p") continue;
    if (OPENERS.includes(t.v)) depth += 1;
    if (CLOSERS.includes(t.v)) depth -= 1;
    if (depth === 0) return k;
  }
  return -1;
}

/** The names the snippet binds itself: const/let targets, arrow parameters and a catch parameter. */
function declaredNames(toks: Tok[]): Set<string> {
  const names = new Set<string>();
  const bindings = (from: number, to: number) => {
    for (let m = from; m < to; m += 1) {
      const t = toks[m] as Tok;
      const before = (toks[m - 1] as Tok | undefined)?.v;
      const after = (toks[m + 1] as Tok | undefined)?.v;
      const bindsHere = before !== undefined && ["(", ",", "{", "[", ":", "..."].includes(before);
      if (t.k === "id" && bindsHere && ![":", ".", "(", "["].includes(after ?? "")) names.add(t.v);
    }
  };
  toks.forEach((t, k) => {
    const nextTok = toks[k + 1];
    if (t.k === "id" && (t.v === "const" || t.v === "let") && nextTok) {
      if (nextTok.k === "id") names.add(nextTok.v);
      else if (nextTok.v === "{" || nextTok.v === "[") bindings(k + 2, closeOf(toks, k + 1));
    } else if (t.v === "=>" && t.k === "p") {
      const prev = toks[k - 1];
      if (prev?.k === "id") names.add(prev.v);
      else if (prev?.v === ")") {
        let open = k - 1;
        while (open >= 0 && closeOf(toks, open) !== k - 1) open -= 1;
        if (open >= 0) bindings(open + 1, k - 1);
      }
    } else if (t.k === "id" && t.v === "catch" && nextTok?.v === "(") {
      bindings(k + 2, closeOf(toks, k + 1));
    }
  });
  return names;
}

const JS_ESCAPES: Record<string, string> = {
  n: NEWLINE,
  t: "\t",
  r: "\r",
  b: "\b",
  f: "\f",
  v: "\v",
  "\\": BACKSLASH,
  "'": "'",
  '"': '"',
  $: "$",
};
JS_ESCAPES[TICK] = TICK;

/**
 * The command text exactly as the JS runtime builds it from the literal: the one-character escapes are
 * decoded the way JS decodes them, any other escaped character stands for itself, and an escape the guard
 * does not decode (hex, unicode, a digit, a line continuation) or a non-ASCII or NUL character gives null.
 */
function plainCommand(raw: string): string | null {
  let out = "";
  for (let j = 0; j < raw.length; j += 1) {
    const c = raw.charAt(j);
    if (c !== BACKSLASH) {
      out = out.concat(c);
      continue;
    }
    j += 1;
    const e = raw.charAt(j);
    if (e === "" || "0123456789xu\r\n".includes(e)) return null;
    out = out.concat(own(JS_ESCAPES, e) ?? e);
  }
  return Array.from(out).some((ch) => ch.charCodeAt(0) === 0 || ch.charCodeAt(0) > 126) ? null : out;
}

/** A Bash call: a flat object of literals whose command is a read-only check. Returns a refusal or null. */
function bashRefusal(toks: Tok[], at: number): string | null {
  const bad =
    'it calls Bash without naming the command as a literal object. Write tools.Bash({ command: "<one literal command>" })';
  if (toks[at + 1]?.v !== "(" || toks[at + 2]?.v !== "{") return bad;
  let command: string | null = null;
  let k = at + 3;
  while (toks[k] && toks[k]?.v !== "}") {
    const key = toks[k] as Tok;
    const value = toks[k + 2];
    const literal =
      value &&
      (value.k === "num" || (value.k === "str" && !value.dynamic) || ["true", "false", "null"].includes(value.v));
    if ((key.k !== "id" && key.k !== "str") || toks[k + 1]?.v !== ":" || !literal || !BASH_KEYS.has(key.v)) return bad;
    if (key.v === "command") command = value.k === "str" ? plainCommand(value.v) : null;
    k += 3;
    if (toks[k]?.v === ",") k += 1;
  }
  if (toks[k]?.v !== "}" || toks[k + 1]?.v !== ")") return bad;
  if (command === null)
    return "the command has an escape the guard does not decode (hex, unicode, a digit) or a non-ASCII character; write it as plain text";
  if (shellCommandIsReadOnly(command)) return null;
  const shown = command.replace(/\s/g, " ").trim().slice(0, 120);
  return "the shell command <CMD> is not a read-only check".replace("<CMD>", () => JSON.stringify(shown));
}

function checkTokens(toks: Tok[]): string | null {
  const declared = declaredNames(toks);
  const open: string[] = [];
  for (let i = 0; i < toks.length; i += 1) {
    const t = toks[i] as Tok;
    const prev = toks[i - 1];
    const next = toks[i + 1];
    if (t.k === "p") {
      if (OPENERS.includes(t.v)) {
        if (t.v === "[") {
          const afterValue =
            prev !== undefined &&
            ((prev.k === "id" && !KEYWORDS.has(prev.v)) ||
              prev.k === "str" ||
              prev.k === "num" ||
              [")", "]", "?."].includes(prev.v));
          const asKey = (prev?.v === "{" || prev?.v === ",") && open[open.length - 1] === "{";
          const numIndex = next?.k === "num" && toks[i + 2]?.v === "]";
          if ((afterValue && !numIndex) || asKey)
            return "it computes a property name. Use a plain name, a numeric index like lines[0], or .at(-1)";
        }
        open.push(t.v);
      } else if (CLOSERS.includes(t.v)) {
        open.pop();
      }
      continue;
    }
    if (t.k !== "id") continue;
    if (REFLECTIVE.has(t.v) || t.v.startsWith("__")) return refuse(t.v);
    const isProperty = prev?.v === "." || prev?.v === "?.";
    const isKey = next?.v === ":" && (prev?.v === "{" || prev?.v === ",") && open[open.length - 1] === "{";
    if (t.v === "new" && !isProperty && !isKey) {
      if (next?.k !== "id" || !NEW_OK.has(next.v) || toks[i + 2]?.v !== "(") return refuse("new " + (next?.v ?? ""));
      i += 1;
      continue;
    }
    if (t.v === "Bash" && !isKey) {
      const why = bashRefusal(toks, i);
      if (why) return why;
      continue;
    }
    if (isProperty || isKey) continue;
    if (t.v === "tools") {
      const member = toks[i + 2];
      const dotted = next?.v === "." || next?.v === "?.";
      if (!dotted || member?.k !== "id" || !TOOL_NAMES.has(member.v) || toks[i + 3]?.v !== "(") {
        return refuse(member?.k === "id" && dotted ? "tools." + member.v : "tools");
      }
    } else if (TOOL_NAMES.has(t.v) || HELPER_CALLS.has(t.v)) {
      if (next?.v !== "(") return refuse(t.v);
    } else if (NAMESPACES[t.v]) {
      const member = toks[i + 2];
      const ok = next?.v === "." && member?.k === "id" && (NAMESPACES[t.v] as string[]).includes(member.v);
      if (!ok) return refuse(member?.k === "id" && next?.v === "." ? t.v + "." + member.v : t.v);
    } else if (!KEYWORDS.has(t.v) && !VALUE_GLOBALS.has(t.v) && !declared.has(t.v)) {
      return refuse(t.v);
    }
  }
  return null;
}

/**
 * `358`: is this refusal (from `confinedReplRefusal`) the one for a Skill tool call (`tools.Skill`, a bare
 * `Skill`)? Only picks the refusal text's extra lines; it never changes what is refused.
 */
export function isSkillToolRefusal(why: string | null | undefined): boolean {
  return why === refuse("tools.Skill") || why === refuse("Skill");
}

/**
 * 223: why a channel-only agent may NOT run this Code Mode snippet, or null when it may. A snippet is
 * admitted only when it is plain code on data plus calls to the allow-listed tools: Bash with a literal
 * read-only command, Write and Edit (the Write guard judges each path), and the read-only tools. Any other
 * global, any alias of the tools object, a computed property name and the reflective routes to the function
 * constructor are refused. A meeting participant never reaches this check.
 */
export function confinedReplRefusal(code: string): string | null {
  try {
    return checkTokens(tokenize(code));
  } catch (e) {
    if (e instanceof Unreadable) return "it cannot be read as plain code (" + e.message + ")";
    throw e;
  }
}
