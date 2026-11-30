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
  /\.config|[\\/](?:keys|approvals)\b|\b(?:keys|approvals)[\\/]|approv|signing|maestro-(?:e|h)|APPROVALS_DIR/i;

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
