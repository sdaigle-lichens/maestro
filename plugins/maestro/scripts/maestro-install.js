#!/usr/bin/env node
// Scaffolds the Maestro orchestrator into a project. Idempotent — safe to re-run.
//   1. installs templates/maestro/SKILL.md → <project>/.claude/skills/maestro/SKILL.md
//      - absent            → copied whole
//      - has the managed-region markers → the plugin-owned regions (Maestro:STEPS,
//        Maestro:PRINCIPLES) are re-synced from the template, so template improvements
//        reach existing installs. Content outside those regions, and the rendered
//        Maestro:HANDOFFS table nested inside them, is preserved.
//      - predates the markers → backed up to SKILL.md.bak and replaced with the
//        template (there is no safe way to locate the managed regions in it);
//        reported as `migratedOrchestratorSkill` so the skill can tell the user.
//   2. copies runtime scripts → <project>/.claude/scripts/ (always refreshed). Includes the hook scripts
//      (maestro-inject-agent-context, maestro-subagent-log, maestro-session-log,
//      maestro-validate-tasks, maestro-step0 — copied as .cjs) and maestro-session-cleanup.cjs, so every hook
//      this install registers runs from a project-local copy rather than
//      ${CLAUDE_PLUGIN_ROOT} — see apps/maestro/src/core/install.ts's header for why.
//   3. merges the full Maestro hook set into <project>/.claude/settings.json (preserves other
//      keys): UserPromptExpansion/SubagentStart/SubagentStop/PreToolUse/PostToolUse/SessionEnd,
//      mirroring plugins/maestro/hooks/hooks.json one-for-one. Also removes the hooks and scripts
//      of RETIRED_HOOK_SCRIPTS that an earlier release installed.
//   4. adds an `# Maestro` section to the repo-root .gitignore ignoring every nested
//      .claude/maestro_session*.{json,jsonl}, .claude/maestro_sessions/ (`064`) AND
//      .claude/channels/ (`036`), .claude/maestro-tasks/{claims,views}/ (`066`, `172`) across the repo /
//      monorepo (the `**/` glob covers root-level .claude/ too, so no per-package .gitignore is
//      needed)
//   5. seeds <project>/.claude/maestro.json from defaultV3Config — ONLY when absent. An existing
//      config is the user's authored graph and is never touched. `project_tags` is stamped onto
//      that same seed from `--project-tags`, intersected with the live Project Tags catalog.
//
// It does NOT render the orchestrator skill's managed region: rendering consumes maestro.json,
// so it runs afterwards via maestro-render-orchestrator.cjs (the /maestro-install and
// /maestro-update skills both do this as their next step).
//
// This manifest (STATIC_ASSETS / HOOK_SCRIPTS / HOOK_REGISTRATIONS below) mirrors
// apps/maestro/src/core/install.ts's one-for-one. If this list and that one ever diverge again,
// that's a bug in one of them — see that file's `RuntimeAsset`/`HOOK_REGISTRATIONS` for the
// reasoning behind each entry.
//
// EXPORTS `HOOK_REGISTRATIONS`, `STATIC_ASSETS` and `runtimeAssets` (with no other side effect —
// requiring this file does not touch a project) so that maestro-uninstall.js can derive which hook
// scripts and which assets are ITS OWN from this file's manifest, rather than re-typing a second
// list by hand — the `060` fix for that pair drifting. Everything else in this file that reads or
// writes a project only runs when invoked as a CLI (`require.main === module`), which is what
// makes requiring it safe.
//
//   node maestro-install.js [projectDir] [--impl-agents backend,frontend] \
//     [--skill-map '{"frontend":["react"]}'] [--project-tags backend,frontend]
//
// All three flags only affect a fresh seed. The /maestro-install skill fills them in from its repo
// analysis (and, for --project-tags, a confirmation against the live catalog); omitted, the seed
// falls back to ["backend"] with no skills attached and no project_tags recorded. Editing the
// graph afterwards is the desktop app's job (apps/maestro) — or a hand-edit plus /maestro-update;
// project_tags is editable afterward from the app's /maestro page.
//
// `--skill-map` is only HALF of what actually gets seeded: this script also reads
// `~/.claude/maestro-skill-tags.sqlite` (global, keyed by skill id — the Maestro desktop app's
// Skills tab writes it) and unions a tag-derived skillMap in on top, so a skill the user has
// already tagged with a project tag AND an agent type is wired to every seeded agent instance
// whose own stored attributes (`~/.claude/maestro-agent-types.sqlite`,
// `~/.claude/maestro-agent-project-tags.sqlite`) match both — no Claude session involved at all.
// The SKILL.md only needs to best-fit-guess (via AskUserQuestion) whatever `--skill-map` doesn't
// already cover from tags.
//
// `--project-tags` is intersected against `~/.claude/maestro-project-tags.sqlite` (the same global
// catalog the Maestro desktop app's /templates page edits), read fresh via
// lib/maestro-project-tags.cjs — same "seed guards against a stale/hand-typed flag value" the
// app's installRuntime() applies, and same degrade-on-old-`node` discipline as the skill-tags read
// above.
//
// `--ignore-mode committed|ignored|maestro-only` (default `committed`, today's behaviour): `ignored`
// records `.claude/` in the clone-local git exclude file (`git rev-parse --git-path info/exclude`)
// instead of writing the committed repo-root .gitignore `# Maestro` block. Idempotent; skipped if
// `.claude/` is already ignored. `maestro-only` writes a marked block there listing only the paths
// Maestro owns (MAESTRO_OWNED_PATHS plus each forked agent file), rewritten on every run, so the
// project's own `.claude/` files stay committable; it replaces an `ignored` pair, and the hand-made
// layout (marker, `/.claude/`, `!/.claude/`, paths), reported as `gitExcludeMigrated`. Both exclude
// modes put hooks and the channel rules in settings.local.json and leave the tracked settings.json and
// .gitignore alone; a flagless run keeps whichever the exclude file shows. Summary fields: ignoreMode,
// wroteGitExclude, gitExcludePath, gitExcludeMigrated. Refusal: `{ ok:false, refused:"ignore-mode",
// reason }`. The desktop app's installRuntime() has no equivalent.
//
// `--allow-downgrade` (`087`, a bare flag): without it, a project whose maestro.json `runtimeVersion`
// is NEWER than this plugin's version is refused before anything is written — JSON
// `{ ok:false, refused:"downgrade", projectRuntimeVersion, pluginVersion, reason }`, exit 1.
//
// `--checkout-seeds` (`171`, a bare flag): sync `.claude/handoffs/` and `.claude/reports/` from THIS
// plugin checkout's own bundled seeds and never open a machine-wide `~/.claude/*.sqlite` store (the
// first-install tag and catalog reads are skipped too). The stores are shared by every checkout on
// the machine, and each one's build moves a store row still holding an older seed forward to ITS
// seed whenever it opens the store, so a sync read from them hands a checkout another branch's
// handoff body. `pnpm refresh:runtime`, which regenerates a checkout's TRACKED runtime, passes it.
//
// `--secret-scan on|off` (`432`): records the answer as `secret_scan` in maestro.json and applies it in the same
// run. On, every run writes or refreshes the secret scan's pre-commit hook in the repository's git hooks folder
// (lib/maestro-skill-availability.cjs's applySecretScan, the app's too); off writes nothing and says when
// Maestro's hook is still installed; no value (no flag and no setting) installs nothing, and the skill asks.
// Summary field: secretScan { setting, state, lines, findings, hooksDir, userHookLine }. Refusal for another
// value: `{ ok:false, refused:"secret-scan", reason }`, before anything is written.
//
// `--skip-settings` (`437`, a bare flag): write neither `.claude/settings.json` nor `.claude/settings.local.json`,
// nor the git exclude file, nor the git hooks folder (the secret scan is not applied: `secretScan` is null).
// Every other step runs as without it, in the same order. `pnpm refresh:runtime` passes it in a Docker worker,
// where those files are not the worker's to write; no other caller does, and without it nothing changes.
// Summary field: settingsSkipped.
//
// Prints a JSON summary to stdout.

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const childProcess = require("child_process");
// `289`: every git call is an argv call, bound at call time, so the installer's git folder pinning
// (`pinInstallerGit`) sees exactly which git runs and from which folder. Never a shell string.
const execGit = (args, opts) => childProcess.execFileSync("git", args, opts);
const { syncManagedRegions, syncOrchestratorDescription } = require("./lib/maestro-skill-regions.cjs");
const {
  defaultV3Config,
  seededAgentNames,
  seedMissingSkillLists,
  maestroConfigRefusal,
} = require("./lib/maestro-seed.cjs");
const { seedSkillsFor } = require("./lib/maestro-skill-availability.cjs");
// `319`: every write of a file a session depends on (settings.json, settings.local.json, maestro.json, the git
// exclude file) goes through the shared `writeAtomic` (a temp file in the same folder, then a rename), so a
// crash midway never leaves a half-written file.
const { walkProjectSkillIds, compareRuntimeVersions, writeAtomic } = require("./lib/maestro-session.cjs");

/**
 * Project skill ids from EVERY `.claude/skills` in the tree — not only the root's, which in a
 * monorepo is blind to a skill living beside the code it documents. `walkProjectSkillIds`
 * (`apps/maestro/src/core/skill-resolve.ts`, generated into `lib/maestro-session.cjs`) owns the
 * walk itself — shared with `maestro-resolve-skill-path.cjs` and `maestro-inject-agent-context.js`
 * (`061`) so a skill's recorded directory can never disagree between the three of them.
 *
 * A name collision between two directories keeps the root's copy (or, absent a root copy,
 * whichever directory the walk reaches first) and reports the rest via stderr rather than
 * resolving silently.
 */
function discoverProjectSkillIds(root) {
  const ids = [];
  for (const { id, dirs } of walkProjectSkillIds(root)) {
    ids.push(id);
    if (dirs.length > 1) {
      process.stderr.write(
        `[maestro-install] skill id "${id}" is defined in more than one .claude/skills directory (${dirs.join(", ")}) — using "${dirs[0]}"\n`
      );
    }
  }
  return ids;
}

// `036`: not everything under this header is removed at SessionEnd any more — a channel file
// survives it (only `.consumed/` and anything past the age cap is swept) — so the header no
// longer claims that of the whole block.
const GITIGNORE_HEADER = "# Maestro ephemeral session state — recreated as needed, never committed";

function ensureDir(d) {
  if (!fs.existsSync(d)) fs.mkdirSync(d, { recursive: true });
}

// Install / refresh the orchestrator skill. Returns one of:
//   { action: "installed" }                     — first install, template copied whole
//   { action: "synced", regions: [...] }        — plugin-owned regions refreshed in place (and the
//                                                 frontmatter description moved forward when it
//                                                 still equals a known earlier one, `278`)
//   { action: "unchanged" }                     — already identical to the template
//   { action: "migrated", backup: "<path>" }    — pre-markers install, backed up + replaced
function installOrchestratorSkill(templatePath, destPath) {
  const template = fs.readFileSync(templatePath, "utf8");
  if (!fs.existsSync(destPath)) {
    fs.writeFileSync(destPath, template);
    return { action: "installed" };
  }

  const installed = fs.readFileSync(destPath, "utf8");
  const { text: regionsSynced, synced, missing } = syncManagedRegions(installed, template);

  if (missing.length > 0) {
    // No markers to sync into: an install from before managed regions existed.
    // Keep the old body next to the new one so custom prose isn't just lost.
    const backup = `${destPath}.bak`;
    fs.writeFileSync(backup, installed);
    fs.writeFileSync(destPath, template);
    return { action: "migrated", backup };
  }

  const { text } = syncOrchestratorDescription(regionsSynced, template);
  if (text === installed) return { action: "unchanged" };
  fs.writeFileSync(destPath, text);
  return { action: "synced", regions: synced };
}

// Append any missing `entries` to the .gitignore at `gitignorePath`, under the
// Maestro header (added only if not already present). Returns true if it changed.
function appendGitignoreEntries(gitignorePath, entries) {
  const existed = fs.existsSync(gitignorePath);
  const existing = existed ? fs.readFileSync(gitignorePath, "utf8") : "";
  const present = new Set(existing.split(/\r?\n/).map((l) => l.trim()));
  const missing = entries.filter((e) => !present.has(e));
  if (missing.length === 0) return false;
  const needsHeader = !present.has(GITIGNORE_HEADER);
  let block = (needsHeader ? GITIGNORE_HEADER + "\n" : "") + missing.join("\n") + "\n";
  if (existed && existing && !existing.endsWith("\n")) block = "\n" + block;
  ensureDir(path.dirname(gitignorePath));
  fs.appendFileSync(gitignorePath, block);
  return true;
}

// Keep the ephemeral session state out of version control. The files are
// Resolve the git toplevel from the project dir, or null if not a git repo.
function findRepoRoot(startDir) {
  try {
    return execGit(["rev-parse", "--show-toplevel"], {
      cwd: startDir,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    return null;
  }
}

// Belt-and-suspenders for monorepos: ignore EVERY nested .claude session file
// across the whole tree from the repo-root .gitignore. The `**/` globs match
// .claude/ at any depth (including the root), so a session log left behind in
// any package is covered without a per-package .claude/.gitignore.
// Mirrors `GITIGNORE_ENTRIES` in apps/maestro/src/core/install.ts (a test checks the two agree).
const GITIGNORE_ENTRIES = [
  "**/.claude/maestro_session.json",
  "**/.claude/maestro_session.log.jsonl",
  "**/.claude/maestro_session_tasks.json",
  "**/.claude/channels/",
  // `064`: the per-session replacement for the three flat names above. Appended at install time
  // only, so `ensureSessionsRoot` ALSO writes a `.gitignore` containing "*" into the directory as
  // it creates it — that is what covers a project installed before `064` and never re-installed.
  "**/.claude/maestro_sessions/",
  // `066`: task claims — nested under maestro-tasks/ (user-authored, committed content) rather
  // than directly under .claude/, so it needs its own line rather than reusing that directory's
  // rules. `ensureClaimsDir()`'s own `*` .gitignore, written into the directory as it's created,
  // is the mechanism for a project installed before this line existed.
  "**/.claude/maestro-tasks/claims/",
  // `420`: the test record of a task in no epic (lone-test-record.ts), which writes its own `*` .gitignore too.
  "**/.claude/maestro-tasks/tested/",
  // `172`: the generated HTML plan pages /to-maestro-tasks writes (plan-view.md). Regenerated on
  // demand, so never committed. Appended on a re-install too (`/maestro-update`), idempotently.
  "**/.claude/maestro-tasks/views/",
  // `080`: durable run metrics; recordRun also writes its own `*` .gitignore into the directory.
  "**/.claude/maestro-metrics/",
  // `197`: holds the machine-specific absolute channel allow rule, so it must never be committed.
  "**/.claude/settings.local.json",
  // `204`: the channel-write guard's log (`202`), written under `.claude/logs/`. Never committed.
  "**/.claude/logs/",
];

function ensureRepoRootGitignore(repoRoot) {
  if (!repoRoot) return false;
  return appendGitignoreEntries(path.join(repoRoot, ".gitignore"), GITIGNORE_ENTRIES);
}

// `--ignore-mode ignored`: Maestro is installed but kept out of version control for everyone but this
// clone. The root `.claude` folder is recorded in the clone-local, never-committed git exclude file
// (resolved with `git rev-parse --git-path info/exclude`, which is right for worktrees and
// submodules too) and the committed repo-root `.gitignore` `# Maestro` block is NOT written.
// The marker is written on the line directly above the entry so maestro-uninstall.js can tell an
// entry THIS installer added from one the user wrote themselves, and remove only the former.
const EXCLUDE_ENTRY = ".claude/";
const EXCLUDE_MARKER = "# Maestro (added by maestro-install)";
const IGNORE_MODES = ["committed", "ignored", "maestro-only"];
// `--ignore-mode maestro-only`: the project commits its own `.claude/` files (rules, hooks, skills,
// settings.json) and only the paths Maestro owns go in the exclude file, between these two lines.
// Everything between them is the installer's: each run rewrites the block, so a path a newer version
// owns is covered on the next update, and a purge removes the whole block.
const MAESTRO_ONLY_BEGIN =
  "# Maestro begin (added by maestro-install --ignore-mode maestro-only; rewritten on every install)";
const MAESTRO_ONLY_END = "# Maestro end";

function gitOut(cwd, args) {
  try {
    return execGit(args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return null;
  }
}

// Is the project's `.claude/` already ignored by any git ignore source?
function claudeDirIsIgnored(projectDir) {
  try {
    execGit(["check-ignore", "-q", "--", ".claude/"], { cwd: projectDir, stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

// The exclude mode this installer left in the checkout's exclude file, or null (none, or not a git repo).
function previousIgnoreMode(projectDir) {
  const p = resolveGitExcludePath(projectDir);
  if (!p || !fs.existsSync(p)) return null;
  return excludeModeOf(fs.readFileSync(p, "utf8"));
}

// Absolute path of this checkout's info/exclude, or null outside a git repo.
function resolveGitExcludePath(projectDir) {
  const p = gitOut(projectDir, ["rev-parse", "--git-path", "info/exclude"]);
  return p ? path.resolve(projectDir, p) : null;
}

// Record `.claude/` in the exclude file unless `.claude` is already ignored. Creates the file and
// its directory if missing. Returns { wrote, excludePath }.
function ensureGitExclude(projectDir, excludePath) {
  if (claudeDirIsIgnored(projectDir)) return { wrote: false, excludePath };
  const existed = fs.existsSync(excludePath);
  const existing = existed ? fs.readFileSync(excludePath, "utf8") : "";
  const present = new Set(existing.split(/\r?\n/).map((l) => l.trim()));
  if (present.has(EXCLUDE_ENTRY) || present.has(".claude") || present.has("/.claude/") || present.has("/.claude")) {
    return { wrote: false, excludePath };
  }
  const prefix = existed && existing && !existing.endsWith("\n") ? "\n" : "";
  writeAtomic(excludePath, `${existing}${prefix}${EXCLUDE_MARKER}\n${EXCLUDE_ENTRY}\n`);
  return { wrote: true, excludePath };
}

// The `maestro-only` block's path lines, anchored at the project's `.claude/` below the git toplevel
// (exclude patterns are relative to the worktree root, so a monorepo package gets its own prefix).
function maestroOnlyExcludeLines(projectDir) {
  let prefix = "";
  const top = gitOut(projectDir, ["rev-parse", "--show-toplevel"]);
  if (top) {
    const real = (p) => {
      try {
        return fs.realpathSync(p);
      } catch {
        return path.resolve(p);
      }
    };
    const rel = path.relative(real(top), real(projectDir)).split(path.sep).join("/");
    if (rel && !rel.startsWith("..")) prefix = `${rel}/`;
  }
  const paths = [...MAESTRO_OWNED_PATHS];
  try {
    const forks = JSON.parse(fs.readFileSync(path.join(projectDir, ".claude", "agent-forks.json"), "utf8"));
    for (const name of Object.keys(forks || {}).sort()) {
      if (/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(name)) paths.push(`.claude/agents/${name}.md`);
    }
  } catch {
    // No fork record, or one that does not parse: no forked agents to hide.
  }
  return [...new Set(paths)].map((p) => `/${prefix}${p}`);
}

// Which exclude mode this installer left in the exclude file's text, or null. `maestro-only` is also
// what the hand-made layout some projects used before this mode existed reads as: the legacy marker
// followed by `/.claude/` and `!/.claude/` (ignore the folder, then un-ignore it, then list paths).
function excludeModeOf(text) {
  const lines = text.split(/\r?\n/).map((l) => l.trim());
  if (lines.includes(MAESTRO_ONLY_BEGIN)) return "maestro-only";
  const at = lines.indexOf(EXCLUDE_MARKER);
  if (at === -1) return null;
  if (isHandMadeMaestroOnly(lines, at)) return "maestro-only";
  return "ignored";
}

const CLAUDE_DIR_LINES = new Set([".claude/", ".claude", "/.claude/", "/.claude"]);
// A blank line or a comment the user put inside the hand-made layout; never one of this installer's
// own marker lines, which always start a layout of their own.
function isLayoutFiller(t) {
  return t === "" || (t.startsWith("#") && t !== EXCLUDE_MARKER && t !== MAESTRO_ONLY_BEGIN && t !== MAESTRO_ONLY_END);
}
function skipFiller(trimmed, from) {
  let j = from;
  while (j < trimmed.length && isLayoutFiller(trimmed[j])) j++;
  return j;
}
// Index of the hand-made layout's `!/.claude/` line when one starts at `markerAt`, else -1. Blank and
// comment lines between the marker, `/.claude/` and `!/.claude/` are allowed.
function handMadeNegationAt(trimmed, markerAt) {
  const dir = skipFiller(trimmed, markerAt + 1);
  if (!CLAUDE_DIR_LINES.has(trimmed[dir] ?? "")) return -1;
  const neg = skipFiller(trimmed, dir + 1);
  return /^!\/?\.claude\/?$/.test(trimmed[neg] ?? "") ? neg : -1;
}
function isHandMadeMaestroOnly(trimmed, markerAt) {
  return handMadeNegationAt(trimmed, markerAt) !== -1;
}
// A line of the hand-made layout's path list: a pattern under some `.claude/` folder.
function isClaudePathLine(t) {
  return !t.startsWith("#") && /(^|\/)\.claude(\/|$)/.test(t.replace(/^!/, ""));
}

// Rewrite exclude-file `text` for `maestro-only` mode. Removes, in this order of what can be there:
// an earlier block (everything from BEGIN to END), the `ignored` mode's marker + `.claude/` pair, and
// the hand-made layout (marker, `/.claude/`, `!/.claude/` with any comment between them, and those
// lines of its path list that the new block repeats; any other line there is the user's and stays).
// The block goes where the first removed line was, else at the end. Pure: text in, text out.
function rewriteExcludeForMaestroOnly(text, blockPaths) {
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  const lines = text === "" ? [] : text.split(/\r?\n/);
  const hadFinalNewline = lines.length > 0 && lines[lines.length - 1] === "";
  if (hadFinalNewline) lines.pop();
  const trimmed = lines.map((l) => l.trim());
  const owned = new Set(blockPaths);
  const out = [];
  let insertAt = -1;
  let migrated = null;
  for (let i = 0; i < lines.length; i++) {
    const t = trimmed[i];
    if (t === MAESTRO_ONLY_BEGIN) {
      if (insertAt === -1) insertAt = out.length;
      const end = trimmed.indexOf(MAESTRO_ONLY_END, i + 1);
      if (end !== -1) {
        i = end;
        continue;
      }
      // No END line: drop only the lines the block would hold, so nothing of the user's is lost.
      while (i + 1 < lines.length && owned.has(trimmed[i + 1])) i++;
      continue;
    }
    if (t === EXCLUDE_MARKER && isHandMadeMaestroOnly(trimmed, i)) {
      if (insertAt === -1) insertAt = out.length;
      migrated = "hand-made";
      // The marker, `/.claude/`, `!/.claude/` and any comment between them go.
      i = handMadeNegationAt(trimmed, i);
      // Then its path list: through blank and comment lines, up to the first line that is not a
      // `.claude/` pattern. A path the block repeats goes; anything else is the user's and stays.
      while (i + 1 < lines.length && (isLayoutFiller(trimmed[i + 1]) || isClaudePathLine(trimmed[i + 1]))) {
        i++;
        if (!owned.has(trimmed[i])) out.push(lines[i]);
      }
      continue;
    }
    if (t === EXCLUDE_MARKER && trimmed[i + 1] === EXCLUDE_ENTRY) {
      if (insertAt === -1) insertAt = out.length;
      migrated = migrated || "ignored";
      i++;
      continue;
    }
    out.push(lines[i]);
  }
  const block = [MAESTRO_ONLY_BEGIN, ...blockPaths, MAESTRO_ONLY_END];
  if (insertAt === -1) insertAt = out.length;
  out.splice(insertAt, 0, ...block);
  return { text: out.join(eol) + eol, migrated };
}

// Remove the `maestro-only` block (BEGIN to END) from exclude-file `text`. A BEGIN with no END is left
// alone: without the END line the installer cannot tell where its lines stop.
function stripMaestroOnlyBlock(text) {
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  const lines = text.split(/\r?\n/);
  const trimmed = lines.map((l) => l.trim());
  const begin = trimmed.indexOf(MAESTRO_ONLY_BEGIN);
  if (begin === -1) return { text, removed: false };
  const end = trimmed.indexOf(MAESTRO_ONLY_END, begin + 1);
  if (end === -1) return { text, removed: false };
  lines.splice(begin, end - begin + 1);
  return { text: lines.join(eol), removed: true };
}

// Write the `maestro-only` block into the exclude file. Returns { wrote, excludePath, migrated }, where
// `migrated` is "hand-made" or "ignored" when an earlier layout was replaced, else null.
function ensureMaestroOnlyExclude(projectDir, excludePath) {
  const existing = fs.existsSync(excludePath) ? fs.readFileSync(excludePath, "utf8") : "";
  const next = rewriteExcludeForMaestroOnly(existing, maestroOnlyExcludeLines(projectDir));
  if (next.text === existing) return { wrote: false, excludePath, migrated: null };
  writeAtomic(excludePath, next.text);
  return { wrote: true, excludePath, migrated: next.migrated };
}

// Formatter ignore files. A formatter (prettier on save, lint-staged, CI) that rewrites a managed
// file changes its bytes, so its hash matches no seed and the sync reports it stale-customized
// forever. Append the managed paths to each ignore file that ALREADY exists; never create one.
const FORMATTER_IGNORE_FILES = [".prettierignore", ".eslintignore", ".biomeignore"];
const FORMATTER_IGNORE_PATHS = [
  ".claude/reports/",
  ".claude/handoffs/",
  ".claude/maestro.json",
  ".claude/maestro_sessions/",
  ".claude/channels/",
  ".claude/maestro-tasks/",
  ".claude/maestro-metrics/",
  ".claude/skills/maestro/",
];
// Every path under `.claude/` that Maestro writes, for the `maestro-only` exclude block: the formatter
// paths above plus what a formatter never sees but git must not either. Forked agents are added per
// file from `.claude/agent-forks.json` (`maestroOnlyExcludeLines`), never `.claude/agents/` as a whole,
// which also holds the user's own agents.
const MAESTRO_OWNED_PATHS = [
  ...FORMATTER_IGNORE_PATHS,
  ".claude/maestro.json.*",
  ".claude/maestro_session*",
  ".claude/scripts/",
  ".claude/epics/",
  ".claude/managed-tasks/",
  ".claude/logs/",
  ".claude/maestro-sandbox/",
  ".claude/agent-forks.json",
  ".claude/settings.local.json",
];
// Files whose presence means the project runs a formatter that may touch .claude/.
const FORMATTER_CONFIG_FILES = [
  ".prettierrc",
  ".prettierrc.json",
  ".prettierrc.yml",
  ".prettierrc.yaml",
  ".prettierrc.js",
  ".prettierrc.cjs",
  ".prettierrc.mjs",
  ".prettierrc.toml",
  "prettier.config.js",
  "prettier.config.cjs",
  "prettier.config.mjs",
  "biome.json",
  "biome.jsonc",
  ".lintstagedrc",
  ".lintstagedrc.json",
  ".lintstagedrc.js",
  ".lintstagedrc.cjs",
  ".lintstagedrc.mjs",
  ".lintstagedrc.yaml",
  ".lintstagedrc.yml",
  "lint-staged.config.js",
  "lint-staged.config.cjs",
  "lint-staged.config.mjs",
];

function normalizeIgnoreLine(line) {
  return line
    .trim()
    .replace(/^\//, "")
    .replace(/\/\*{0,2}$/, "");
}

// Is `p` (".claude/reports/") named by an existing line, directly or through a parent directory?
function ignoreLinesCover(lines, p) {
  const covered = new Set();
  for (const raw of lines) {
    const l = raw.trim();
    if (!l || l.startsWith("#") || l.startsWith("!")) continue;
    covered.add(normalizeIgnoreLine(l));
  }
  const parts = normalizeIgnoreLine(p).split("/");
  for (let i = 1; i <= parts.length; i++) {
    if (covered.has(parts.slice(0, i).join("/"))) return true;
  }
  return false;
}

function projectHasFormatter(projectDir) {
  if (FORMATTER_CONFIG_FILES.some((f) => fs.existsSync(path.join(projectDir, f)))) return true;
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(projectDir, "package.json"), "utf8"));
    const scripts = pkg.scripts || {};
    return Boolean(
      pkg.prettier || pkg["lint-staged"] || pkg.biome || scripts.format || scripts.prettier || scripts["format:check"]
    );
  } catch {
    return false;
  }
}

// Returns { files: { <ignoreFile>: [lines added] }, failed: [{file, reason}], formatterDetected,
// paths }. `failed` lists existing ignore files that could not be edited. Idempotent.
function ensureFormatterIgnore(projectDir) {
  const files = {};
  const failed = [];
  let anyIgnoreFile = false;
  for (const name of FORMATTER_IGNORE_FILES) {
    const file = path.join(projectDir, name);
    if (!fs.existsSync(file)) continue;
    anyIgnoreFile = true;
    try {
      const existing = fs.readFileSync(file, "utf8");
      const lines = existing.split(/\r?\n/);
      const missing = FORMATTER_IGNORE_PATHS.filter((p) => !ignoreLinesCover(lines, p));
      files[name] = missing;
      if (missing.length === 0) continue;
      const eol = existing.includes("\r\n") ? "\r\n" : "\n";
      const prefix = existing && !existing.endsWith("\n") ? eol : "";
      fs.appendFileSync(file, prefix + missing.join(eol) + eol);
    } catch (err) {
      files[name] = [];
      failed.push({ file: name, reason: err.code || err.message });
    }
  }
  const formatterDetected = anyIgnoreFile || projectHasFormatter(projectDir);
  return { files, failed, formatterDetected, paths: FORMATTER_IGNORE_PATHS };
}

// Rooted at the git toplevel, not $CLAUDE_PROJECT_DIR: in a monorepo Claude may be launched from a
// subfolder with its own .claude/, where $CLAUDE_PROJECT_DIR points at a dir without our scripts.
// Mirrors install.ts's SCRIPTS_VAR; outside a git repo it falls back to $CLAUDE_PROJECT_DIR.
const SCRIPTS_VAR = '$(git rev-parse --show-toplevel 2>/dev/null || echo "$CLAUDE_PROJECT_DIR")/.claude/scripts';
const LEGACY_SCRIPTS_VAR = "$CLAUDE_PROJECT_DIR/.claude/scripts";

// Hook scripts earlier releases registered and copied that this one no longer ships. Dropping a
// script from the manifest only stops NEW installs getting it; a project installed before keeps the
// settings.json entry and the file. Install removes both (removeRetiredHooks), and maestro-uninstall
// still recognises these names for a project that was never re-installed. Mirrors
// apps/maestro/src/core/install.ts's RETIRED_HOOK_SCRIPTS.
const RETIRED_HOOK_SCRIPTS = ["bash-validation.sh"];

function nodeHook(event, matcher, script) {
  return { event, matcher, script, command: `node "${SCRIPTS_VAR}/${script}"`, id: `${event}:${script}` };
}

// What this install registers in the project's `.claude/settings.json`. Mirrors
// plugins/maestro/hooks/hooks.json one-for-one (see apps/maestro/src/core/install.ts's
// HOOK_REGISTRATIONS, which this list is kept in lockstep with) — every hook the plugin would
// otherwise run from ${CLAUDE_PLUGIN_ROOT}.
//
// EXPORTED (below) so maestro-uninstall.js can derive its own removal set — `HOOK_REGISTRATIONS
// .map(r => r.script)` — from THIS list, rather than hand-typing a second one that silently falls
// behind whenever a hook is added here.
const HOOK_REGISTRATIONS = [
  // The orchestrator's Step 0. Two events because there are two entrances: the user typing
  // `/maestro` (UserPromptExpansion, matched on the command name) and the model invoking the skill
  // through the Skill tool (PreToolUse) — see the script's own header.
  nodeHook("UserPromptExpansion", "maestro", "maestro-step0.cjs"),
  nodeHook("PreToolUse", "Skill", "maestro-step0.cjs"),
  // `047`: the same two entrances, watching for /to-maestro-tasks instead of /maestro.
  nodeHook("UserPromptExpansion", "to-maestro-tasks", "maestro-enable-task-routing.cjs"),
  nodeHook("PreToolUse", "Skill", "maestro-enable-task-routing.cjs"),
  // Same two entrances again, watching for /maestro-post-mortem.
  nodeHook("UserPromptExpansion", "maestro-post-mortem", "maestro-post-mortem-context.cjs"),
  nodeHook("PreToolUse", "Skill", "maestro-post-mortem-context.cjs"),
  // `113`: session names. ONE UserPromptExpansion entry for both /maestro and /maestro-manager:
  // hasHook keys on event + script, so a second entry for the same script would never be written.
  nodeHook("UserPromptExpansion", "^(maestro|(maestro:)?maestro-manager)$", "maestro-session-name.cjs"),
  nodeHook("PreToolUse", "Skill", "maestro-session-name.cjs"),
  nodeHook("UserPromptSubmit", "", "maestro-session-name.cjs"),
  // `348`: a subagent report arriving as a prompt gets its next action from code.
  nodeHook("UserPromptSubmit", "", "maestro-next-action.cjs"),
  nodeHook("SessionStart", "", "maestro-session-name.cjs"),
  // `141`: the session heartbeat (claim liveness while the session waits on the user).
  nodeHook("SessionStart", "", "maestro-session-heartbeat.cjs"),
  nodeHook("SubagentStart", ".*", "maestro-inject-agent-context.cjs"),
  nodeHook("SubagentStart", ".*", "maestro-subagent-log.cjs"),
  nodeHook("SubagentStop", ".*", "maestro-subagent-log.cjs"),
  nodeHook("PreToolUse", ".*", "maestro-session-log.cjs"),
  nodeHook("PostToolUse", "TaskCreate", "maestro-validate-tasks.cjs"),
  // `121`: the channel write guard — see install.ts's HOOK_SCRIPTS for why it is project-local too.
  nodeHook("PreToolUse", "Write|Edit|MultiEdit|NotebookEdit|REPL", "maestro-channel-write-guard.cjs"),
  // `194`: the approval guard.
  nodeHook("PreToolUse", "Write|Edit|MultiEdit|NotebookEdit|Bash|Monitor|REPL", "maestro-approval-guard.cjs"),
  // `233`: the secret-file guard (acts only in a Docker worker).
  nodeHook("PreToolUse", "Read|Edit|MultiEdit|Write|NotebookEdit|Bash|Monitor|REPL", "maestro-secret-guard.cjs"),
  // `351`: refuses dispatching a named step whose generated agent file this checkout lacks.
  nodeHook("PreToolUse", "Agent|Task", "maestro-agent-step-guard.cjs"),
  // `130`: denies AskUserQuestion at a human review until that round's review file exists; `132`:
  // at a manager review, a SendMessage to the epic's manager too.
  nodeHook("PreToolUse", "AskUserQuestion|SendMessage", "maestro-human-review-gate.cjs"),
  // `177`: the same script records the user's answer to a manager's escalation question.
  nodeHook("PostToolUse", "AskUserQuestion", "maestro-human-review-gate.cjs"),
  nodeHook("PreToolUse", "AskUserQuestion", "maestro-worker-question-gate.cjs"),
  // `266`: with manager_plain_questions on, the epic manager asks in plain marked text, not the menu.
  nodeHook("PreToolUse", "AskUserQuestion", "maestro-manager-question-gate.cjs"),
  // `275`: refuses a workflow subagent's unroutable hand-back once per wrong label and run, naming the accepted labels.
  nodeHook("PreToolUse", "SubagentHandback|SendMessage", "maestro-handback-gate.cjs"),
  nodeHook("SessionEnd", "", "maestro-session-cleanup.cjs"),
];

// Is `reg` already registered in `settings`? Keyed on the script's basename appearing anywhere in
// a command string for the same event, not on an exact match — a user who re-quoted the command by
// hand shouldn't get a duplicate that fires the hook twice.
function hasHook(settings, reg) {
  const entries = settings.hooks && settings.hooks[reg.event];
  if (!Array.isArray(entries)) return false;
  return entries.some(
    (e) =>
      e &&
      Array.isArray(e.hooks) &&
      e.hooks.some((h) => h && typeof h.command === "string" && h.command.includes(reg.script))
  );
}

// Add every missing registration to `settings` in place. Returns the ids added.
function addMissingHooks(settings, other) {
  const added = [];
  for (const reg of HOOK_REGISTRATIONS) {
    if (hasHook(settings, reg) || (other && hasHook(other, reg))) continue;
    settings.hooks = settings.hooks || {};
    const list = settings.hooks[reg.event] || (settings.hooks[reg.event] = []);
    // Reuse an existing entry for the same matcher rather than adding a second one, so a user's
    // own hook and ours live side by side under one matcher — as the legacy installer did for Bash.
    let entry = list.find((e) => e && e.matcher === reg.matcher && Array.isArray(e.hooks));
    if (!entry) {
      entry = { matcher: reg.matcher, hooks: [] };
      list.push(entry);
    }
    entry.hooks.push({ type: "command", command: reg.command });
    added.push(reg.id);
  }
  return added;
}

// Move each of our hooks registered under an older matcher to its current one, in place (`132`: the
// review gate went from `AskUserQuestion` to `AskUserQuestion|SendMessage`). addMissingHooks skips
// a script already registered on its event whatever the matcher, so without this a re-install keeps
// the old one. An entry holding only our hook has its matcher rewritten; from a shared entry ours is
// removed and addMissingHooks adds it back. Mirrors install.ts's updateHookMatchers. Returns the ids moved.
function updateHookMatchers(settings) {
  const moved = [];
  for (const reg of HOOK_REGISTRATIONS) {
    const entries = settings.hooks && settings.hooks[reg.event];
    if (!Array.isArray(entries)) continue;
    const ours = (h) => !!h && typeof h.command === "string" && h.command.includes(`.claude/scripts/${reg.script}`);
    if (entries.some((e) => e && e.matcher === reg.matcher && Array.isArray(e.hooks) && e.hooks.some(ours))) continue;
    for (const entry of entries) {
      if (!entry || entry.matcher === reg.matcher || !Array.isArray(entry.hooks) || !entry.hooks.some(ours)) continue;
      if (entry.hooks.every(ours)) entry.matcher = reg.matcher;
      else entry.hooks = entry.hooks.filter((h) => !ours(h));
      moved.push(reg.id);
      break;
    }
  }
  return moved;
}

// Rewrite our hooks still carrying the legacy $CLAUDE_PROJECT_DIR command to the current one, in place
// (exact legacy string only). Mirrors install.ts's updateHookCommands. Returns the ids updated.
function updateHookCommands(settings) {
  const updated = [];
  for (const reg of HOOK_REGISTRATIONS) {
    const legacy = `node "${LEGACY_SCRIPTS_VAR}/${reg.script}"`;
    const entries = settings.hooks && settings.hooks[reg.event];
    if (!Array.isArray(entries)) continue;
    for (const entry of entries) {
      if (!entry || !Array.isArray(entry.hooks)) continue;
      for (const h of entry.hooks) {
        if (h && h.command === legacy) {
          h.command = reg.command;
          updated.push(reg.id);
        }
      }
    }
  }
  return updated;
}

// Strip every retired script's hook from `settings` in place. Returns the ids removed. A command is
// ours only if it points into `.claude/scripts/` and names a retired script; an entry or event list
// is dropped only where WE emptied it.
function removeRetiredHooks(settings) {
  const removed = [];
  const hooks = settings.hooks;
  if (!hooks || typeof hooks !== "object") return removed;
  const retiredScriptIn = (command) =>
    typeof command === "string"
      ? RETIRED_HOOK_SCRIPTS.find((name) => command.includes(`.claude/scripts/${name}`)) || null
      : null;
  for (const event of Object.keys(hooks)) {
    const entries = hooks[event];
    if (!Array.isArray(entries)) continue;
    let touched = false;
    for (const entry of entries) {
      if (!entry || !Array.isArray(entry.hooks)) continue;
      const before = entry.hooks.length;
      entry.hooks = entry.hooks.filter((h) => {
        const script = h && retiredScriptIn(h.command);
        if (script) removed.push(`${event}:${script}`);
        return !script;
      });
      if (entry.hooks.length !== before) touched = true;
    }
    if (!touched) continue;
    const kept = entries.filter((e) => !(e && Array.isArray(e.hooks) && e.hooks.length === 0));
    if (kept.length === 0) delete hooks[event];
    else hooks[event] = kept;
  }
  if (removed.length > 0 && Object.keys(hooks).length === 0) delete settings.hooks;
  return removed;
}

// The permission allow rules for agent channel writes (`139`, corrected by `197`); mirrors install.ts's
// CHANNEL_WRITE_ALLOW_RULE / channelAllowRules / addChannelAllowRule. The classifier intermittently
// denied a worktree agent's write into the main checkout's .claude/channels/; an allow rule is
// evaluated before it. A `Write(path)` rule never matches (file rules are checked as `Edit(path)`), and
// a single leading slash anchors at the session's primary working directory, so a second rule names
// the main checkout's channels directory absolutely (`//path`).
const CHANNEL_WRITE_ALLOW_RULE = "Edit(/.claude/channels/**)";
const LEGACY_CHANNEL_WRITE_ALLOW_RULE = "Write(/.claude/channels/**)";

// The main checkout's real root for projectRoot: parent of the git common dir, else projectRoot.
function mainCheckoutRoot(projectRoot) {
  const real = (p) => {
    try {
      return fs.realpathSync(p);
    } catch {
      return path.resolve(p);
    }
  };
  try {
    const common = execGit(["rev-parse", "--git-common-dir"], {
      cwd: projectRoot,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
    const abs = real(path.resolve(projectRoot, common));
    if (path.basename(abs) === ".git") return path.dirname(abs);
  } catch {
    // not a git checkout: fall through
  }
  return real(projectRoot);
}

function channelAllowRules(projectRoot) {
  const root = mainCheckoutRoot(projectRoot).replace(/^\/+/, "").replace(/\/+$/, "");
  return [CHANNEL_WRITE_ALLOW_RULE, `Edit(//${root}/.claude/channels/**)`];
}

// Put `rules` in permissions.allow in place and drop the legacy Write rule; mirrors install.ts's
// addChannelAllowRules. The portable anchored rule belongs in the committed settings.json and the
// absolute one in the gitignored settings.local.json (`197`), so each caller passes its own file's
// rules. Returns the rules added and whether the file changed (dropping the legacy rule alone is a
// change). A non-object permissions or non-array allow is the user's and is left alone.
function addChannelAllowRules(settings, other, rules, drop = []) {
  const otherAllow = (other && other.permissions && other.permissions.allow) || [];
  const permissions = settings.permissions;
  if (
    permissions !== undefined &&
    (permissions === null || typeof permissions !== "object" || Array.isArray(permissions))
  )
    return { added: [], changed: false };
  const perms = permissions || {};
  if (perms.allow !== undefined && !Array.isArray(perms.allow)) return { added: [], changed: false };
  const before = perms.allow || [];
  // `drop`: rules that must not live in this file (the absolute rule in the committed settings.json,
  // where an earlier build put it); removed on every install so an update migrates them out.
  const allow = before.filter((r) => r !== LEGACY_CHANNEL_WRITE_ALLOW_RULE && !drop.includes(r));
  const added = rules.filter((r) => !allow.includes(r) && !(Array.isArray(otherAllow) && otherAllow.includes(r)));
  const changed = added.length > 0 || allow.length !== before.length;
  if (!changed) return { added, changed };
  perms.allow = [...allow, ...added];
  settings.permissions = perms;
  return { added, changed };
}

// `248`, `271`: the sandbox entries for this project's workers cache folder
// (~/.cache/maestro/workers/<project>-<hash8>) and its worker-modules project folder
// (~/.cache/maestro/worker-modules/<project>-<hash8>); mirror install.ts's workersCacheAllowEntries,
// workerModulesAllowEntries and workerSandboxEntries. The folder name is worker-runtime.ts's
// workerProjectSegment: the folder's basename (directory-safe) plus the first 8 hex of the sha256 of its
// path. finish-worker deletes folders under both, and the worker-image lock lives in the first (.locks).
function homeRelativeEntries(projectRoot, rel) {
  const safe = (v) => v.replace(/[^A-Za-z0-9_.-]/g, "-").replace(/^\.+/, "_") || "_";
  const roots = [mainCheckoutRoot(projectRoot), path.resolve(projectRoot)];
  return [...new Set(roots)].map(
    (r) => `~/${rel}/${safe(path.basename(r))}-${crypto.createHash("sha256").update(r).digest("hex").slice(0, 8)}`
  );
}
function workersCacheAllowEntries(projectRoot) {
  return homeRelativeEntries(projectRoot, ".cache/maestro/workers");
}
function workerModulesAllowEntries(projectRoot) {
  return homeRelativeEntries(projectRoot, ".cache/maestro/worker-modules");
}
function workerSandboxEntries(projectRoot) {
  return [...workersCacheAllowEntries(projectRoot), ...workerModulesAllowEntries(projectRoot)];
}
// `327`: the host launch-record folder close-worker reads (merge-trust.ts's launchesDir:
// ~/.config/maestro/launches, or MAESTRO_LAUNCHES_DIR when set), for sandbox.filesystem.allowRead ONLY: a
// sandboxed session must never write a launch record. Never the whole ~/.config/maestro (signing keys and
// approvals stay denied). Mirrors install.ts's launchesAllowReadEntries.
function launchesAllowReadEntries(env = process.env) {
  const override = (env.MAESTRO_LAUNCHES_DIR || "").trim();
  return [override || "~/.config/maestro/launches"];
}

// `248`, `271`: put `entries` in sandbox.filesystem.<key> in place (key: allowWrite or allowRead); mirrors
// install.ts's addSandboxList. Anything not an object/array there is the user's and is left alone.
function addSandboxList(settings, key, entries) {
  const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
  if (settings.sandbox !== undefined && !isObj(settings.sandbox)) return [];
  const sandbox = settings.sandbox || {};
  if (sandbox.filesystem !== undefined && !isObj(sandbox.filesystem)) return [];
  const fsPart = sandbox.filesystem || {};
  if (fsPart[key] !== undefined && !Array.isArray(fsPart[key])) return [];
  const current = fsPart[key] || [];
  const added = entries.filter((e) => !current.includes(e));
  if (!added.length) return [];
  fsPart[key] = [...current, ...added];
  sandbox.filesystem = fsPart;
  settings.sandbox = sandbox;
  return added;
}
// Both lists at once; returns the distinct entries added to either (install.ts's addSandboxReadWrite).
function addSandboxReadWrite(settings, entries) {
  return [
    ...new Set([...addSandboxList(settings, "allowWrite", entries), ...addSandboxList(settings, "allowRead", entries)]),
  ];
}

// `248`, `271`: write the worker folders' sandbox entries (read and write) into the gitignored settings.local.json.
function mergeLocalSandboxWrite(localPath, projectDir) {
  const settings = readSettingsFile(localPath);
  const added = [
    ...addSandboxReadWrite(settings, workerSandboxEntries(projectDir)),
    // `327`: read only, never allowWrite.
    ...addSandboxList(settings, "allowRead", launchesAllowReadEntries()),
  ];
  if (added.length) writeAtomic(localPath, JSON.stringify(settings, null, 2));
  return added;
}

// `194`: deny rules for the approval records and the signing key; mirrors install.ts's
// APPROVAL_DENY_RULES / addApprovalDenyRules.
const APPROVAL_DENY_RULES = [
  "Read(~/.config/maestro/keys/**)",
  "Edit(~/.config/maestro/keys/**)",
  "Edit(~/.config/maestro/approvals/**)",
];

// Add the missing deny rules to permissions.deny in place. Returns the rules added.
function addApprovalDenyRules(settings, other) {
  const otherDeny = other && other.permissions && other.permissions.deny;
  const permissions = settings.permissions;
  if (
    permissions !== undefined &&
    (permissions === null || typeof permissions !== "object" || Array.isArray(permissions))
  )
    return [];
  const perms = permissions || {};
  if (perms.deny !== undefined && !Array.isArray(perms.deny)) return [];
  const deny = perms.deny || [];
  const missing = APPROVAL_DENY_RULES.filter(
    (r) => !deny.includes(r) && !(Array.isArray(otherDeny) && otherDeny.includes(r))
  );
  if (!missing.length) return [];
  perms.deny = [...deny, ...missing];
  settings.permissions = perms;
  return missing;
}

// Merge every missing hook registration and the permission rules into settings.json, preserving all other keys.
// `otherPath` is the sibling settings file Claude Code also merges (hook arrays concatenate across
// files): anything already registered there is not registered again here, so a project that moved
// between ignore modes never fires a hook twice. It is only read, never written.
function readSettingsFile(settingsPath) {
  if (!fs.existsSync(settingsPath)) return {};
  try {
    return JSON.parse(fs.readFileSync(settingsPath, "utf8"));
  } catch {
    return {};
  }
}

// `channelRules` are the channel allow rules THIS file gets (see addChannelAllowRules).
// `290`: with `pluginHooks` (the protected plugin delivers every hook, see hookDelivery) no Maestro hook is
// registered or moved here; migrateToPluginHooks has already removed the ones found.
function mergeSettings(settingsPath, otherPath, channelRules, dropRules = [], pluginHooks = false) {
  const settings = readSettingsFile(settingsPath);
  const other = otherPath ? readSettingsFile(otherPath) : null;
  const merged = mergeSettingsInto(settings, other, channelRules, dropRules, pluginHooks);
  if (merged.changed) writeAtomic(settingsPath, JSON.stringify(settings, null, 2));
  return {
    hooksAdded: merged.hooksAdded,
    hooksRemoved: merged.hooksRemoved,
    permissionsAdded: merged.permissionsAdded,
  };
}

// mergeSettings' edits on a settings object in memory, with no file read or written. `changed`: the install
// would rewrite the file.
function mergeSettingsInto(settings, other, channelRules, dropRules = [], pluginHooks = false) {
  const hooksRemoved = removeRetiredHooks(settings);
  const hooksMoved = pluginHooks ? [] : [...updateHookMatchers(settings), ...updateHookCommands(settings)];
  const hooksAdded = pluginHooks ? [] : addMissingHooks(settings, other);
  const channel = addChannelAllowRules(settings, other, channelRules, dropRules);
  const permissionsAdded = [...channel.added, ...addApprovalDenyRules(settings, other)];
  const changed =
    hooksRemoved.length > 0 ||
    hooksMoved.length > 0 ||
    hooksAdded.length > 0 ||
    permissionsAdded.length > 0 ||
    channel.changed;
  return { hooksAdded, hooksRemoved, permissionsAdded, changed };
}

// `437`: what a flagless install would leave in `projectDir`'s tracked `.claude/settings.json`, computed in
// memory: the `290` migration to plugin hooks, then the committed-mode merge (an exclude-mode install changes the
// shared file only by that migration). Reads both settings files and the git exclude file; writes nothing. The
// gitignored settings.local.json is only read, as the install reads it (hooks or rules already there are not
// added to the shared file). `pnpm refresh:runtime` in a Docker worker compares this with the file on disk to
// know whether the host is still needed. Returns the settings object (`{}` for an absent or unparsable file, as
// the install reads it).
function plannedSharedSettings(projectDir, { env = process.env } = {}) {
  const claudeDir = path.join(projectDir, ".claude");
  const settings = readSettingsFile(path.join(claudeDir, "settings.json"));
  const other = readSettingsFile(path.join(claudeDir, "settings.local.json"));
  const skillAvailability = require("./lib/maestro-skill-availability.cjs");
  const delivery = skillAvailability.hookDelivery(projectDir, { env });
  const isObject = (s) => s && typeof s === "object" && !Array.isArray(s);
  if (delivery.protected) for (const s of [settings, other]) if (isObject(s)) skillAvailability.removeMaestroHooks(s);
  if ((previousIgnoreMode(projectDir) || "committed") === "committed") {
    const [anchoredRule, absoluteRule] = channelAllowRules(projectDir);
    mergeSettingsInto(settings, other, [anchoredRule], [absoluteRule], delivery.protected);
  }
  return settings;
}

// `290`: remove every Maestro hook registration (the replaceable `.claude/scripts` form) from each settings
// file, keeping the project's own hooks. Writes a file only when something was removed. Returns the ids.
function migrateToPluginHooks(paths) {
  const { removeMaestroHooks } = require("./lib/maestro-skill-availability.cjs");
  const removed = [];
  for (const file of paths) {
    if (!fs.existsSync(file)) continue;
    let settings;
    try {
      settings = JSON.parse(fs.readFileSync(file, "utf8"));
    } catch {
      continue;
    }
    if (!settings || typeof settings !== "object" || Array.isArray(settings)) continue;
    const ids = removeMaestroHooks(settings);
    if (ids.length === 0) continue;
    writeAtomic(file, JSON.stringify(settings, null, 2));
    removed.push(...ids);
  }
  return [...new Set(removed)];
}

// `197`: in a committed-mode install the machine-specific absolute channel rule goes in the
// gitignored settings.local.json (hooks stay in settings.json). Writes only that file, and only
// when something changed. Returns the rules added.
function mergeLocalChannelRule(localPath, sharedPath, projectDir) {
  const settings = readSettingsFile(localPath);
  const other = readSettingsFile(sharedPath);
  const channel = addChannelAllowRules(settings, other, [channelAllowRules(projectDir)[1]]);
  if (channel.changed) writeAtomic(localPath, JSON.stringify(settings, null, 2));
  return channel.added;
}

// The hook scripts the plugin runs as `.js`, copied into the project as `.cjs` — see
// apps/maestro/src/core/install.ts's HOOK_SCRIPTS comment for why the extension changes.
const HOOK_SCRIPTS = [
  "maestro-inject-agent-context",
  "maestro-subagent-log",
  "maestro-session-log",
  "maestro-validate-tasks",
  "maestro-step0",
  // Auto-enables Step 4 task routing the first time /to-maestro-tasks is invoked (047).
  "maestro-enable-task-routing",
  // Injects the active task's Post-Mortem section + postmortems.log tail before /maestro-post-mortem runs.
  "maestro-post-mortem-context",
  // Records and applies the deterministic session name `maestro[-mgr]-<id8>` (113).
  "maestro-session-name",
  // Settles a subagent report arriving as a prompt and prints the next action (348).
  "maestro-next-action",
  // Confines the reviewer/refactor agents and meeting participants; refuses worktree-run writes
  // into the main checkout (078/082/121).
  "maestro-channel-write-guard",
  // Keeps sessions off the approval records and the signing key, the manager excepted (194).
  "maestro-approval-guard",
  // Refuses file tools and commands naming .env and other secret files, in a Docker worker only (233).
  "maestro-secret-guard",
  "maestro-agent-step-guard",
  // Blocks AskUserQuestion at a human review until the round's review file exists (130).
  "maestro-human-review-gate",
  "maestro-worker-question-gate",
  // `266`: with manager_plain_questions on, refuses the epic manager's question menu.
  "maestro-manager-question-gate",
  // `275`: refuses a workflow subagent's unroutable hand-back once per wrong label and run.
  "maestro-handback-gate",
  // SessionStart: spawns the detached session heartbeat that keeps an open session's claim live (141).
  "maestro-session-heartbeat",
];

// Every file this install copies into a project, `{ src, dest, executable? }` relative to the
// plugin root / project root respectively.
//
// EXPORTED (below, via runtimeAssets()) so maestro-uninstall.js's purge can target exactly what
// THIS release installs, without re-typing the list.
const STATIC_ASSETS = [
  { src: "scripts/maestro-set-session-workflow.cjs", dest: ".claude/scripts/maestro-set-session-workflow.cjs" },
  { src: "scripts/maestro-render-orchestrator.cjs", dest: ".claude/scripts/maestro-render-orchestrator.cjs" },
  { src: "scripts/maestro-task-status.cjs", dest: ".claude/scripts/maestro-task-status.cjs" },
  { src: "scripts/maestro-check-runtime.cjs", dest: ".claude/scripts/maestro-check-runtime.cjs" },
  // Forked-agent sync (031) — see apps/maestro/src/core/install.ts's STATIC_ASSETS for why it is
  // copied into the project rather than run from ${CLAUDE_PLUGIN_ROOT}.
  { src: "scripts/maestro-agent-forks.cjs", dest: ".claude/scripts/maestro-agent-forks.cjs" },
  // Report reconcile (340) — see apps/maestro/src/core/install.ts's STATIC_ASSETS.
  { src: "scripts/maestro-report-reconcile.cjs", dest: ".claude/scripts/maestro-report-reconcile.cjs" },
  // Step 1's gate configuration (032) — see apps/maestro/src/core/install.ts's STATIC_ASSETS for
  // why its absence is the one that breaks an invocation outright.
  { src: "scripts/maestro-step1-gates.cjs", dest: ".claude/scripts/maestro-step1-gates.cjs" },
  // The orchestrator's end-skills line — same shape as maestro-step1-gates.cjs above.
  { src: "scripts/maestro-end-skills.cjs", dest: ".claude/scripts/maestro-end-skills.cjs" },
  // Step 4's task-routing configuration (046) — see apps/maestro/src/core/install.ts's
  // STATIC_ASSETS for the full rationale; same shape as maestro-step1-gates.cjs above.
  { src: "scripts/maestro-step4-gate.cjs", dest: ".claude/scripts/maestro-step4-gate.cjs" },
  // Resume-target lookup (039) — see apps/maestro/src/core/install.ts's STATIC_ASSETS for why it
  // is a project copy invoked directly by the orchestrator rather than a hook.
  { src: "scripts/maestro-resume-target.cjs", dest: ".claude/scripts/maestro-resume-target.cjs" },
  // Skill-id -> SKILL.md path resolver (061) — see apps/maestro/src/core/install.ts's
  // STATIC_ASSETS for why it's a project copy invoked directly rather than a hook.
  { src: "scripts/maestro-resolve-skill-path.cjs", dest: ".claude/scripts/maestro-resolve-skill-path.cjs" },
  // The `create-workflow`/`update-workflow` skills' CLI — see apps/maestro/src/core/install.ts's
  // STATIC_ASSETS for the full rationale; same read/mutate/write/re-render shape as
  // maestro-render-orchestrator.cjs above.
  { src: "scripts/maestro-workflow-spec.cjs", dest: ".claude/scripts/maestro-workflow-spec.cjs" },
  // The epics CLI (`084`) — see apps/maestro/src/core/install.ts's STATIC_ASSETS.
  { src: "scripts/maestro-epic.cjs", dest: ".claude/scripts/maestro-epic.cjs" },
  // The read-only workflow drift report run by maestro-update (`162`) — see
  // apps/maestro/src/core/install.ts's STATIC_ASSETS.
  { src: "scripts/maestro-workflow-drift.cjs", dest: ".claude/scripts/maestro-workflow-drift.cjs" },
  // The containerized worker launcher (`175`) — see apps/maestro/src/core/install.ts's STATIC_ASSETS.
  { src: "scripts/maestro-worker-runtime.cjs", dest: ".claude/scripts/maestro-worker-runtime.cjs" },
  { src: "scripts/lib/maestro-worker-runtime.cjs", dest: ".claude/scripts/lib/maestro-worker-runtime.cjs" },
  { src: "scripts/lib/maestro-session.cjs", dest: ".claude/scripts/lib/maestro-session.cjs" },
  { src: "scripts/lib/maestro-tasks.cjs", dest: ".claude/scripts/lib/maestro-tasks.cjs" },
  { src: "scripts/lib/maestro-skill-regions.cjs", dest: ".claude/scripts/lib/maestro-skill-regions.cjs" },
  { src: "scripts/lib/maestro-agent-sync.cjs", dest: ".claude/scripts/lib/maestro-agent-sync.cjs" },
  // Backs maestro-workflow-spec.cjs above, generated from apps/maestro/src/core/workflow-spec.ts.
  { src: "scripts/lib/maestro-workflow-spec.cjs", dest: ".claude/scripts/lib/maestro-workflow-spec.cjs" },
  // Backs maestro-epic.cjs above (`084`).
  { src: "scripts/lib/maestro-epic.cjs", dest: ".claude/scripts/lib/maestro-epic.cjs" },
  // Backs maestro-workflow-drift.cjs above (`162`): the seed builder.
  { src: "scripts/lib/maestro-seed.cjs", dest: ".claude/scripts/lib/maestro-seed.cjs" },
  // Backs maestro-step1-gates.cjs and maestro-end-skills.cjs above.
  { src: "scripts/lib/maestro-skill-lists.cjs", dest: ".claude/scripts/lib/maestro-skill-lists.cjs" },
  // Backs `maestro-task-status.cjs pr-plan` (`193`).
  { src: "scripts/lib/maestro-skill-availability.cjs", dest: ".claude/scripts/lib/maestro-skill-availability.cjs" },
  // Backs `maestro-task-status.cjs stop <name>` (`373`).
  { src: "scripts/lib/maestro-stop-instructions.cjs", dest: ".claude/scripts/lib/maestro-stop-instructions.cjs" },
  // Named-step agents (`351`) — see apps/maestro/src/core/install.ts's STATIC_ASSETS.
  { src: "scripts/lib/maestro-generated-agents.cjs", dest: ".claude/scripts/lib/maestro-generated-agents.cjs" },
  // The two global sqlite tiers maestro-inject-agent-context requires (035) — see
  // apps/maestro/src/core/install.ts's STATIC_ASSETS for why a lib missing from this list fails
  // silently, and why the handoff store is copied even though its seed would have covered it.
  { src: "scripts/lib/maestro-report-defaults.cjs", dest: ".claude/scripts/lib/maestro-report-defaults.cjs" },
  { src: "scripts/lib/maestro-report-reconcile.cjs", dest: ".claude/scripts/lib/maestro-report-reconcile.cjs" },
  { src: "scripts/lib/maestro-handoff-defaults.cjs", dest: ".claude/scripts/lib/maestro-handoff-defaults.cjs" },
  // SessionEnd cleanup. NOT the plugin's maestro-session-cleanup.sh — that one also tears down the
  // per-project web-app container, which is the plugin's business and not a project-local install's.
  { src: "scripts/maestro-session-cleanup.cjs", dest: ".claude/scripts/maestro-session-cleanup.cjs" },
  ...HOOK_SCRIPTS.map((name) => ({ src: `scripts/${name}.js`, dest: `.claude/scripts/${name}.cjs` })),
];

// The handoff templates USED TO BE COPIED HERE, into `.claude/templates/handoffs/`. They are gone
// (`033`) — see apps/maestro/src/core/install.ts's runtimeAssets() for the argument. What replaces
// them is syncProjectHandoffs() below, which materializes `.claude/handoffs/<sender>/<receiver>.md`
// for the routes the project's workflows actually wire and records what it copied.
function runtimeAssets() {
  return [...STATIC_ASSETS];
}

// Report sync — mirrors apps/maestro/src/core/report-sync.ts's syncProjectReports() (see that
// file's header for the full reasoning). Runs on both /maestro-install and /maestro-update, since
// /maestro-update just re-runs this script. Wrapped by the caller in try/catch: an older `node` on
// this session's PATH (< 22.5, no node:sqlite) degrades to "nothing synced" rather than failing the
// install, same as the skill-tags read above.
//
// Since `059` this uses `decideSync` (from lib/maestro-agent-sync.cjs, the same compiled
// sync-decision.ts the app runs and the handoff sync below already uses) rather than restating its
// own branches by hand — the report path and the handoff path share one decision function so they
// cannot drift on the new `adopt` verdict either.
function sha256(s) {
  return crypto.createHash("sha256").update(s).digest("hex");
}

// `171`: the template a `--checkout-seeds` run syncs from, in place of the store row: this
// checkout's own seed body, numbered the way a store holding it would be. Unchanged from what the
// project tracks keeps the tracked version (decideSync sees nothing new); a different body is one
// past it (a refresh, unless the project file was customized). Null when this checkout seeds nothing.
function checkoutTemplate(content, entry) {
  if (typeof content !== "string") return null;
  const synced = entry && entry.syncedFrom;
  if (!synced) return { content, version: 1 };
  // `340`: a reconciled copy's hash is the merged text; the default it was rebased onto is `baseHash`.
  const base = synced.baseHash || synced.hash;
  return { content, version: sha256(content) === base ? synced.version : synced.version + 1 };
}

function syncProjectReports(configPath, projectDir, checkoutSeeds = false) {
  const summary = { materialized: [], refreshed: [], adopted: [], staleCustomized: [], unchanged: [] };
  if (!fs.existsSync(configPath)) return summary;
  const cfg = JSON.parse(fs.readFileSync(configPath, "utf8"));
  if (cfg.version !== 3) return summary;

  const { decideSync } = require("./lib/maestro-agent-sync.cjs");

  let readAgentReportDefault, priorReportSeeds, seededReportDefault, isKnownBody;
  try {
    ({
      readAgentReportDefault,
      priorReportSeeds,
      seededReportDefault,
      isKnownBody,
    } = require("./lib/maestro-report-defaults.cjs"));
  } catch {
    return summary; // no node:sqlite on this node — degrade to nothing synced
  }

  const reports = { ...(cfg.reports || {}) };
  const candidateAgents = new Set([...Object.keys(reports), ...(cfg.agents_available || [])]);
  const reportsDir = path.join(projectDir, ".claude", "reports");
  let changed = false;

  for (const agentName of candidateAgents) {
    const entry = reports[agentName];
    const reportId = entry ? entry.id : agentName;
    const global = checkoutSeeds
      ? checkoutTemplate(seededReportDefault(agentName), entry)
      : readAgentReportDefault(agentName);

    const filePath = path.join(reportsDir, `${reportId}.md`);
    const onDisk = fs.existsSync(filePath) ? fs.readFileSync(filePath, "utf8") : null;
    const localHash = onDisk === null ? null : sha256(onDisk);

    // `340`: a reconciled copy (`syncedFrom.baseHash`) carries project edits: never refreshed silently. Mirrors
    // sync-decision.ts's `trackingOf`.
    const tracking = entry
      ? entry.syncedFrom
        ? entry.syncedFrom.baseHash
          ? { kind: "tracked", hash: entry.syncedFrom.hash, carriesEdits: true }
          : { kind: "tracked", hash: entry.syncedFrom.hash }
        : { kind: "detached" }
      : { kind: "untracked" };

    // Known versions of this agent's report: the CURRENT global content, plus every body this
    // agent's superseded seeds still recorded (at most two). Mirrors report-sync.ts's own known-body check exactly:
    // `430`: a known body saved with a trailing newline (or CRLF) is still that body (`isKnownBody`).
    const knownBodies = global ? [global.content, ...priorReportSeeds(agentName)] : [];

    const verdict = decideSync({
      tracking,
      localHash,
      hasTemplate: global !== null,
      templateAdvanced: !!global && !!(entry && entry.syncedFrom) && global.version > entry.syncedFrom.version,
      matchesKnownVersion: onDisk !== null && isKnownBody(onDisk, knownBodies),
    });

    if (verdict === "detached" || verdict === "no-template") continue;

    if (verdict === "materialize" || verdict === "refresh" || verdict === "adopt") {
      fs.mkdirSync(reportsDir, { recursive: true });
      fs.writeFileSync(filePath, global.content);
      reports[agentName] = { id: reportId, syncedFrom: { version: global.version, hash: sha256(global.content) } };
      summary[verdict === "materialize" ? "materialized" : verdict === "refresh" ? "refreshed" : "adopted"].push(
        agentName
      );
      changed = true;
      continue;
    }

    if (verdict === "stale-customized") {
      summary.staleCustomized.push(agentName);
      continue;
    }

    summary.unchanged.push(agentName);
  }

  if (changed) {
    writeAtomic(configPath, JSON.stringify({ ...cfg, reports }, null, 2));
  }
  return summary;
}

// Handoff sync — mirrors apps/maestro/src/core/handoff-sync.ts's syncProjectHandoffs() (see that
// file's header for the full reasoning). Like the report sync above, this does NOT restate
// `decideSync`'s branches: it comes out of lib/maestro-agent-sync.cjs, which is the same compiled
// `sync-decision.ts` the app runs, and `handoffRoutes` out of lib/maestro-session.cjs, so the
// terminal path and the app cannot disagree about either the candidate routes or the verdict.
//
// The store read is the one thing wrapped in its own try/catch: `node:sqlite` may not exist on
// this session's `node`, and with no global tier there is nothing to sync FROM — the seed still
// reaches agents through the hook, which requires it out of maestro-session.cjs.
function syncProjectHandoffs(configPath, projectDir, checkoutSeeds = false) {
  const summary = { materialized: [], refreshed: [], adopted: [], staleCustomized: [], unchanged: [] };
  if (!fs.existsSync(configPath)) return summary;
  const cfg = JSON.parse(fs.readFileSync(configPath, "utf8"));
  if (cfg.version !== 3) return summary;

  const {
    handoffRoutes,
    handoffPairs,
    isValidHandoffId,
    PRIOR_HANDOFF_SEEDS,
    SEED_HANDOFFS,
    roleResolver,
    roleRoots,
  } = require("./lib/maestro-session.cjs");
  const { decideSync } = require("./lib/maestro-agent-sync.cjs");

  // `171`: --checkout-seeds never loads the store bundle, so the store is never opened (opening it
  // is what moves its rows to this build's seed, for every other checkout to read).
  let readHandoffDefault;
  if (checkoutSeeds) {
    readHandoffDefault = (id) =>
      checkoutTemplate(
        Object.prototype.hasOwnProperty.call(SEED_HANDOFFS, id) ? SEED_HANDOFFS[id] : null,
        handoffs[id]
      );
  } else {
    try {
      ({ readHandoffDefault } = require("./lib/maestro-handoff-defaults.cjs"));
    } catch {
      return summary; // no node:sqlite on this node — degrade to nothing synced
    }
  }

  const handoffs = { ...(cfg.handoffs || {}) };
  // `350`: a pair with a renamed fork at either end gets no file (mirrors handoff-sync.ts's
  // `isForkPair`): the hooks resolve it through its template's pair.
  const roleOf =
    typeof roleResolver === "function" && typeof roleRoots === "function"
      ? roleResolver(roleRoots(projectDir))
      : (agent) => agent;
  const isForkPair = (id) => id.split("/").some((end) => (roleOf(end) || end) !== end);
  const wired = handoffPairs(handoffRoutes(cfg.workflows, cfg.workflow_instances)).filter((id) => !isForkPair(id));
  const candidates = [...new Set([...Object.keys(handoffs), ...wired])].filter(isValidHandoffId);
  let changed = false;

  for (const id of candidates) {
    const entry = handoffs[id];
    const global = readHandoffDefault(id);

    const [sender, receiver] = id.split("/");
    const filePath = path.join(projectDir, ".claude", "handoffs", sender, `${receiver}.md`);
    const onDisk = fs.existsSync(filePath) ? fs.readFileSync(filePath, "utf8") : null;
    const localHash = onDisk === null ? null : sha256(onDisk);

    const tracking = entry
      ? entry.syncedFrom
        ? { kind: "tracked", hash: entry.syncedFrom.hash }
        : { kind: "detached" }
      : { kind: "untracked" };

    // Known versions of this route's protocol: the CURRENT global body, plus every body this
    // route has ever been seeded with. Mirrors handoff-sync.ts's own known-hash set exactly.
    const knownHashes = global ? [global.content, ...(PRIOR_HANDOFF_SEEDS[id] || [])].map(sha256) : [];

    const verdict = decideSync({
      tracking,
      localHash,
      hasTemplate: global !== null,
      templateAdvanced: !!global && !!(entry && entry.syncedFrom) && global.version > entry.syncedFrom.version,
      matchesKnownVersion: localHash !== null && knownHashes.includes(localHash),
    });

    // `no-template` is the only silent branch that still writes. A global row deleted on the app's
    // /templates Handoffs tab leaves this project's entry tracking a version that no longer exists
    // and can never advance; the file stays (the project tier is the user's own and wins at the
    // hook either way) and the dead tracking is cleared. Mirrors handoff-sync.ts exactly.
    // Under --checkout-seeds "no template" only means this checkout seeds no body for the route, not
    // that a store row was deleted, so the tracking is left exactly as it is.
    if (verdict === "no-template") {
      if (!checkoutSeeds && entry && entry.syncedFrom) {
        handoffs[id] = { id };
        changed = true;
      }
      continue;
    }
    if (verdict === "detached") continue;

    if (verdict === "materialize" || verdict === "refresh" || verdict === "adopt") {
      fs.mkdirSync(path.dirname(filePath), { recursive: true });
      fs.writeFileSync(filePath, global.content);
      handoffs[id] = { id, syncedFrom: { version: global.version, hash: sha256(global.content) } };
      summary[verdict === "materialize" ? "materialized" : verdict === "refresh" ? "refreshed" : "adopted"].push(id);
      changed = true;
      continue;
    }

    if (verdict === "stale-customized") {
      summary.staleCustomized.push(id);
      continue;
    }

    summary.unchanged.push(id);
  }

  if (changed) {
    writeAtomic(configPath, JSON.stringify({ ...cfg, handoffs }, null, 2));
  }
  return summary;
}

// ── the manifest is importable with no side effect; everything below runs the CLI only ──────────

module.exports = {
  GITIGNORE_ENTRIES,
  HOOK_REGISTRATIONS,
  RETIRED_HOOK_SCRIPTS,
  STATIC_ASSETS,
  runtimeAssets,
  EXCLUDE_ENTRY,
  EXCLUDE_MARKER,
  MAESTRO_ONLY_BEGIN,
  MAESTRO_ONLY_END,
  MAESTRO_OWNED_PATHS,
  excludeModeOf,
  rewriteExcludeForMaestroOnly,
  stripMaestroOnlyBlock,
  resolveGitExcludePath,
  channelAllowRules,
  workersCacheAllowEntries,
  workerModulesAllowEntries,
  workerSandboxEntries,
  launchesAllowReadEntries,
  LEGACY_CHANNEL_WRITE_ALLOW_RULE,
  plannedSharedSettings,
};

// The refusal `main()` prints when the project's stamped runtime is NEWER than this plugin, or null.
function downgradeRefusal(projectDir, pluginRoot) {
  let projectRuntimeVersion = null;
  let pluginVersion = null;
  try {
    projectRuntimeVersion = JSON.parse(
      fs.readFileSync(path.join(projectDir, ".claude", "maestro.json"), "utf8")
    ).runtimeVersion;
    pluginVersion = JSON.parse(fs.readFileSync(path.join(pluginRoot, ".claude-plugin", "plugin.json"), "utf8")).version;
  } catch {
    return null;
  }
  if (typeof compareRuntimeVersions !== "function") return null;
  if (compareRuntimeVersions(projectRuntimeVersion, pluginVersion) !== "newer") return null;
  return {
    ok: false,
    refused: "downgrade",
    projectRuntimeVersion,
    pluginVersion,
    reason:
      `this project's runtime ${projectRuntimeVersion} is newer than this maestro plugin ${pluginVersion}; ` +
      `installing would downgrade it. Update the maestro plugin instead, or re-run with --allow-downgrade ` +
      `only if you really want to roll the project back to ${pluginVersion}.`,
  };
}

/** The process runner the secret scan helper is given: never throws, null when the program cannot start. */
function runProcess(cmd, args, opts) {
  const r = childProcess.spawnSync(cmd, args, {
    cwd: opts.cwd,
    env: opts.env,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
    stdio: ["ignore", "pipe", "pipe"],
  });
  if (r.error) return null;
  return { status: r.status, stdout: r.stdout || "", stderr: r.stderr || "" };
}

function main() {
  // argv: [projectDir] [--impl-agents a,b] [--skill-map '{"agent":["skill"]}']
  // Parsed positionally-first so the long-standing `maestro-install.js <dir>` call still works.
  const argv = process.argv.slice(2);
  const positional = [];
  const flags = {};
  for (let i = 0; i < argv.length; i++) {
    // `--allow-downgrade` is a bare boolean; every other flag takes the next argument as its value.
    if (argv[i] === "--allow-downgrade") flags["allow-downgrade"] = true;
    else if (argv[i] === "--checkout-seeds") flags["checkout-seeds"] = true;
    else if (argv[i] === "--skip-settings") flags["skip-settings"] = true;
    else if (argv[i].startsWith("--")) flags[argv[i].slice(2)] = argv[++i] ?? "";
    else positional.push(argv[i]);
  }

  const projectDir = positional[0] || process.env.CLAUDE_PROJECT_DIR || process.cwd();
  const pluginRoot = path.resolve(__dirname, "..");

  // `289`: the install exclusion runs this file unsandboxed as `node <installed plugin>/scripts/maestro-install.js
  // <main> *`. With an absolute project that has a git folder of its own, every git below gets that verified
  // git folder (main's `.git`, or a registered worktree's admin folder) and hooks, fsmonitor and the other git
  // programs off, so a `.git` planted in a subfolder is never searched for. A relative or worktree project
  // (`pnpm refresh:runtime`, a manual run) is unchanged.
  if (positional[0]) require("./lib/maestro-skill-availability.cjs").pinInstallerGit(childProcess, projectDir);

  // `087`: refuse a DOWNGRADE before the first byte is written. A project whose stamped runtime is
  // newer than this plugin got it from a newer app or plugin checkout; re-copying this plugin's
  // scripts over it would silently roll the runtime back. Only an explicit `--allow-downgrade`
  // (the user asked for it) proceeds. Unstamped/unparseable versions are not judged, as before.
  const refusal = downgradeRefusal(projectDir, pluginRoot);
  if (refusal && !flags["allow-downgrade"]) {
    process.stdout.write(JSON.stringify(refusal) + "\n");
    process.stderr.write(`maestro-install: ${refusal.reason}\n`);
    process.exit(1);
  }

  // `096`: an existing maestro.json that is unparseable or not version 3 is the user's authored
  // graph. Refuse before the first write — same definition (maestroConfigRefusal) and wording as
  // the app's installRuntime(), and never an unhandled exception.
  let existingConfigText = null;
  try {
    existingConfigText = fs.readFileSync(path.join(projectDir, ".claude", "maestro.json"), "utf8");
  } catch (err) {
    if (err.code !== "ENOENT") {
      process.stderr.write(`maestro-install: cannot read .claude/maestro.json: ${err.message}\n`);
      process.stdout.write(JSON.stringify({ ok: false, refused: "config", reason: err.message }) + "\n");
      process.exit(1);
    }
  }
  const configRefusal = existingConfigText === null ? null : maestroConfigRefusal(existingConfigText);
  if (configRefusal) {
    process.stdout.write(
      JSON.stringify({
        ok: false,
        refused: "config",
        kind: configRefusal.kind,
        file: configRefusal.file,
        problem: configRefusal.problem,
        reason: configRefusal.message,
      }) + "\n"
    );
    process.stderr.write(`maestro-install: ${configRefusal.message}\n`);
    process.exit(1);
  }

  // Absent flag = today's behaviour ("committed"). An unknown value or "ignored" outside a git repo is
  // refused before any write.
  // An absent flag on a project this installer already put in `ignored` or `maestro-only` mode (its
  // marker or block is in the exclude file) keeps that mode, so /maestro-update, which runs the
  // installer without a flag, never writes the tracked settings.json or the committed .gitignore block.
  const previousMode = previousIgnoreMode(projectDir);
  const ignoreMode = flags["ignore-mode"] === undefined ? previousMode || "committed" : flags["ignore-mode"];
  // Both exclude-file modes keep Maestro out of the tracked settings.json and .gitignore.
  const excludeMode = ignoreMode !== "committed";
  let gitExcludePath = null;
  if (!IGNORE_MODES.includes(ignoreMode)) {
    const reason = `--ignore-mode must be one of ${IGNORE_MODES.join(", ")} (got "${ignoreMode}")`;
    process.stdout.write(JSON.stringify({ ok: false, refused: "ignore-mode", reason }) + "\n");
    process.stderr.write(`maestro-install: ${reason}\n`);
    process.exit(1);
  }
  if (excludeMode) {
    gitExcludePath = resolveGitExcludePath(projectDir);
    if (!gitExcludePath) {
      const reason = `--ignore-mode ${ignoreMode} needs a git repository to hold the exclude entry, and this project is not in one`;
      process.stdout.write(JSON.stringify({ ok: false, refused: "ignore-mode", reason }) + "\n");
      process.stderr.write(`maestro-install: ${reason}\n`);
      process.exit(1);
    }
  }

  // `432`: the secret scan answer, checked before the first write.
  const secretScanFlag = flags["secret-scan"];
  if (secretScanFlag !== undefined && secretScanFlag !== "on" && secretScanFlag !== "off") {
    const reason = `--secret-scan must be on or off (got "${secretScanFlag}")`;
    process.stdout.write(JSON.stringify({ ok: false, refused: "secret-scan", reason }) + "\n");
    process.stderr.write(`maestro-install: ${reason}\n`);
    process.exit(1);
  }

  const implAgents = (flags["impl-agents"] || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  // Independent of --impl-agents — this is the confirmed selection from the Project Tags catalog,
  // not necessarily the same set as the implementation chain (the catalog can hold more than
  // backend/frontend/mobile). Intersected against the LIVE catalog below, same guard the app's
  // installRuntime() applies, so a stale or hand-typed flag value can't record a tag that was
  // removed from (or never added to) `~/.claude/maestro-project-tags.sqlite`.
  const projectTagsFlag = (flags["project-tags"] || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  // Wrapped in try/catch: an older `node` on this session's PATH (no node:sqlite) or a store that's
  // never been written to just means an empty catalog — the install proceeds with no project_tags
  // recorded, same as omitting the flag entirely.
  // `171`: --checkout-seeds reads no machine-wide store, this one included.
  const checkoutSeeds = flags["checkout-seeds"] === true;
  // `437`: --skip-settings writes neither settings file, the git exclude file nor the git hooks folder.
  const skipSettings = flags["skip-settings"] === true;
  let projectTagsCatalog = [];
  try {
    if (!checkoutSeeds) {
      const { readAllProjectTags } = require("./lib/maestro-project-tags.cjs");
      projectTagsCatalog = readAllProjectTags();
    }
  } catch {
    // node:sqlite unavailable, or the catalog store doesn't exist yet.
  }
  const projectTags = projectTagsFlag.filter((t) => projectTagsCatalog.includes(t));

  let claudeSkillMap = {};
  if (flags["skill-map"]) {
    try {
      const parsed = JSON.parse(flags["skill-map"]);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) claudeSkillMap = parsed;
    } catch {
      // A malformed skill map seeds an empty one rather than failing the install — the user can
      // still attach skills in the desktop app, and losing the install over a quoting mistake in a
      // prompt-built argument is the worse outcome.
    }
  }

  // The tag-derived half of the skillMap — deterministic, no Claude session involved. Read fresh
  // from the global `~/.claude/maestro-skill-tags.sqlite` store REGARDLESS of what `--skill-map`
  // carries, so a skill the user has already tagged in the Maestro desktop app's Skills tab lands in
  // the right agent's referenced_skills even if the SKILL.md step that built `--skill-map` never
  // looked at it. A skill's tags are matched against each seeded agent INSTANCE's own stored type
  // (maestro-agent-types.cjs) and project tag (maestro-agent-project-tags.cjs) — the same two
  // attributes `apps/maestro/src/main/ipc.ts`'s `skillMapForSeed` reads, so both installers converge
  // on the same seed given the same global stores. Wrapped in try/catch: an older `node` on this
  // session's PATH (this script runs under whatever `node` invoked it, not Electron's bundled one) or
  // a missing db file just means no tags to add — the install proceeds exactly as it did before this
  // feature existed.
  let tagSkillMap = {};
  try {
    if (checkoutSeeds) throw new Error("--checkout-seeds: no store reads");
    const { readAllSkillTags, skillMapFromTags } = require("./lib/maestro-skill-tags.cjs");
    const { readAllAgentTypes } = require("./lib/maestro-agent-types.cjs");
    const { readAllAgentProjectTags } = require("./lib/maestro-agent-project-tags.cjs");
    const types = readAllAgentTypes();
    const projectTagsByAgent = readAllAgentProjectTags();
    const agentAttrs = {};
    for (const name of seededAgentNames(implAgents)) {
      agentAttrs[name] = { type: types[name] || "developer", projectTag: projectTagsByAgent[name] || "global" };
    }
    tagSkillMap = skillMapFromTags(readAllSkillTags(), discoverProjectSkillIds(projectDir), agentAttrs);
  } catch {
    // node:sqlite unavailable, or no tags have ever been set — proceed with Claude's map alone.
  }

  // Union, not override: an agent may pick up skills from both sources, deduped by `defaultV3Config`
  // itself (`skillsFor` runs every agent's list through `new Set`).
  const skillMap = {};
  for (const map of [tagSkillMap, claudeSkillMap]) {
    for (const agent of Object.keys(map)) {
      (skillMap[agent] ??= []).push(...map[agent]);
    }
  }

  try {
    // First write of the run: the ignore entry lands before anything under .claude/ exists.
    // Switching from `maestro-only` to `ignored` drops the block first; `maestro-only` replaces an
    // `ignored` pair or the hand-made layout itself (`migrated`).
    let gitExclude = null;
    if (skipSettings) {
      // `437`: the git exclude file is left as it is.
    } else if (ignoreMode === "ignored") {
      if (fs.existsSync(gitExcludePath)) {
        const stripped = stripMaestroOnlyBlock(fs.readFileSync(gitExcludePath, "utf8"));
        if (stripped.removed) writeAtomic(gitExcludePath, stripped.text);
      }
      gitExclude = { ...ensureGitExclude(projectDir, gitExcludePath), migrated: null };
    } else if (ignoreMode === "maestro-only") {
      gitExclude = ensureMaestroOnlyExclude(projectDir, gitExcludePath);
    }

    const claudeDir = path.join(projectDir, ".claude");
    const orchestratorSkillDir = path.join(claudeDir, "skills", "maestro");
    const scriptsDir = path.join(claudeDir, "scripts");
    ensureDir(orchestratorSkillDir);
    ensureDir(scriptsDir);
    ensureDir(path.join(scriptsDir, "lib"));

    const orchestratorSkill = installOrchestratorSkill(
      path.join(pluginRoot, "templates", "maestro", "SKILL.md"),
      path.join(orchestratorSkillDir, "SKILL.md")
    );

    // Runtime scripts the orchestrator / hooks invoke via $CLAUDE_PROJECT_DIR.
    // They run in-place inside the project, whose package.json may declare "type": "module" — so
    // hook scripts are copied as .cjs to stay CommonJS regardless. Only files that differ are
    // rewritten, so a second run reports nothing left to do.
    const scriptsWritten = [];
    for (const asset of runtimeAssets()) {
      const from = path.join(pluginRoot, ...asset.src.split("/"));
      const to = path.join(projectDir, ...asset.dest.split("/"));
      const source = fs.readFileSync(from);
      if (fs.existsSync(to) && fs.readFileSync(to).equals(source)) continue;
      ensureDir(path.dirname(to));
      fs.writeFileSync(to, source);
      if (asset.executable) fs.chmodSync(to, 0o755);
      scriptsWritten.push(asset.dest);
    }

    // `ignored` mode hides `.claude/` via .git/info/exclude, which does not hide an already-tracked
    // file. A tracked settings.json would pick up a Maestro diff teammates never opted into, so the
    // hooks go to the clone-local settings.local.json instead.
    const sharedSettings = path.join(claudeDir, "settings.json");
    const localSettings = path.join(claudeDir, "settings.local.json");
    // `197`: `ignored` mode puts both channel rules in the local file; `committed` mode keeps only the
    // portable anchored rule in the shared file and the absolute one in the (gitignored) local file.
    const [anchoredRule, absoluteRule] = channelAllowRules(projectDir);
    // `290`: when the protected, enabled plugin delivers every hook, settings register none of them (a
    // `.claude/scripts` hook runs a file a sandboxed session can replace) and the ones found are removed.
    const skillAvailability = require("./lib/maestro-skill-availability.cjs");
    const delivery = skillAvailability.hookDelivery(projectDir);
    const hooksMigrated =
      delivery.protected && !skipSettings ? migrateToPluginHooks([sharedSettings, localSettings]) : [];
    const oldFormWorktrees = delivery.protected
      ? skillAvailability.oldFormWorktrees(skillAvailability.linkedWorktrees(projectDir))
      : [];
    // `437`: --skip-settings leaves both files untouched, by this option and never by a caught write error, so
    // every later step still runs.
    const { hooksAdded, hooksRemoved, permissionsAdded } = skipSettings
      ? { hooksAdded: [], hooksRemoved: [], permissionsAdded: [] }
      : excludeMode
        ? mergeSettings(localSettings, sharedSettings, [anchoredRule, absoluteRule], [], delivery.protected)
        : mergeSettings(sharedSettings, localSettings, [anchoredRule], [absoluteRule], delivery.protected);
    if (!skipSettings) {
      if (!excludeMode) permissionsAdded.push(...mergeLocalChannelRule(localSettings, sharedSettings, projectDir));
      // `248`: both modes keep the workers cache allowed write in the (gitignored) local file.
      permissionsAdded.push(...mergeLocalSandboxWrite(localSettings, projectDir));
    }
    // After the settings write: a crash between the two leaves a harmless unreferenced file, never
    // a hook pointing at a file that is gone.
    const retiredScriptsRemoved = [];
    for (const name of RETIRED_HOOK_SCRIPTS) {
      const rel = `.claude/scripts/${name}`;
      const abs = path.join(projectDir, ...rel.split("/"));
      if (!fs.existsSync(abs)) continue;
      fs.rmSync(abs, { force: true });
      retiredScriptsRemoved.push(rel);
    }
    // Neither exclude-file mode touches the committed .gitignore.
    const wroteRepoGitignore = excludeMode ? false : ensureRepoRootGitignore(findRepoRoot(projectDir));

    // Seed maestro.json only when there isn't one. An existing config is the user's own graph —
    // re-seeding it would silently discard every workflow and rule assignment they authored.
    // The format matches apps/maestro/src/core's writeConfig exactly (2-space indent, NO trailing
    // newline), so a project seeded here and then saved from the desktop app shows no diff.
    const configPath = path.join(claudeDir, "maestro.json");
    let seededConfig = false;
    if (!fs.existsSync(configPath)) {
      const seeded = { ...defaultV3Config(implAgents, skillMap, seedSkillsFor(projectDir)), project_tags: projectTags };
      writeAtomic(configPath, JSON.stringify(seeded, null, 2));
      seededConfig = true;
    }

    // Re-install into a config that predates start_skills / end_skills: fill in what is missing with
    // the fresh-seed defaults and drop the dead `gates` key. Mirrors installRuntime() in
    // apps/maestro/src/core/install.ts. A config that does not parse (or is not version 3) is left
    // alone, present lists are never touched, and the file is rewritten only when something changed.
    let skillListsSeeded = null;
    if (!seededConfig) {
      let existing = null;
      try {
        existing = JSON.parse(fs.readFileSync(configPath, "utf8"));
      } catch {
        // Unparseable: not ours to repair.
      }
      if (existing && existing.version === 3) {
        const fill = seedMissingSkillLists(existing, seedSkillsFor(projectDir));
        if (fill.changed) {
          writeAtomic(configPath, JSON.stringify(fill.config, null, 2));
          skillListsSeeded = fill.seeded;
        }
      }
    }

    // `432`: record the secret scan answer, then apply the setting (both installers share applySecretScan).
    let secretScanConfig = null;
    if (fs.existsSync(configPath)) {
      try {
        secretScanConfig = JSON.parse(fs.readFileSync(configPath, "utf8"));
      } catch {
        secretScanConfig = null;
      }
      if (secretScanConfig && secretScanConfig.version === 3 && secretScanFlag !== undefined) {
        const value = secretScanFlag === "on";
        if (secretScanConfig[skillAvailability.SECRET_SCAN_KEY] !== value) {
          secretScanConfig[skillAvailability.SECRET_SCAN_KEY] = value;
          writeAtomic(configPath, JSON.stringify(secretScanConfig, null, 2));
        }
      }
    }
    // `437`: --skip-settings never writes the git hooks folder.
    const secretScan = skipSettings
      ? null
      : skillAvailability.applySecretScan(projectDir, {
          setting: skillAvailability.secretScanSetting(secretScanConfig),
          run: runProcess,
          node: process.execPath,
        });

    // Stamp runtimeVersion last, after every file it describes is current on disk. Mirrors
    // apps/maestro/src/core/install.ts's installRuntime() so both delivery paths produce the same
    // result — see that file's writeRuntimeVersion for why this no-ops when maestro.json is still
    // absent (a missing --impl-agents/no-git-repo edge case) rather than half-seeding one here.
    const { version: runtimeVersion } = JSON.parse(
      fs.readFileSync(path.join(pluginRoot, ".claude-plugin", "plugin.json"), "utf8")
    );
    let runtimeVersionUpdated = false;
    if (fs.existsSync(configPath)) {
      const current = JSON.parse(fs.readFileSync(configPath, "utf8"));
      if (current.runtimeVersion !== runtimeVersion) {
        current.runtimeVersion = runtimeVersion;
        writeAtomic(configPath, JSON.stringify(current, null, 2));
        runtimeVersionUpdated = true;
      }
    }

    const reportsSync = syncProjectReports(configPath, projectDir, checkoutSeeds);
    const handoffsSync = syncProjectHandoffs(configPath, projectDir, checkoutSeeds);
    const formatterIgnoreResult = ensureFormatterIgnore(projectDir);

    process.stdout.write(
      JSON.stringify({
        ok: true,
        installedOrchestratorSkill: orchestratorSkill.action === "installed",
        orchestratorSkill,
        scriptsWritten,
        hooksAdded,
        permissionsAdded,
        hooksRemoved,
        retiredScriptsRemoved,
        hooksProtected: delivery.protected,
        hooksDelivery: delivery.delivery,
        hooksWhy: delivery.why,
        hooksMigrated,
        oldFormWorktrees,
        wroteRepoGitignore,
        ignoreMode,
        wroteGitExclude: gitExclude ? gitExclude.wrote : false,
        gitExcludePath: gitExclude ? gitExclude.excludePath : null,
        gitExcludeMigrated: gitExclude ? gitExclude.migrated : null,
        seededConfig,
        skillListsSeeded,
        implAgents: seededConfig ? implAgents : undefined,
        projectTags: seededConfig ? projectTags : undefined,
        runtimeVersion,
        runtimeVersionUpdated,
        checkoutSeeds,
        settingsSkipped: skipSettings,
        reportsSync,
        handoffsSync,
        formatterIgnore: formatterIgnoreResult.files,
        formatterIgnoreFailed: formatterIgnoreResult.failed,
        formatterDetected: formatterIgnoreResult.formatterDetected,
        formatterIgnorePaths: formatterIgnoreResult.paths,
        secretScan,
      }) + "\n"
    );
  } catch (err) {
    process.stderr.write(`maestro-install: ${err.message}\n`);
    process.exit(1);
  }
}

if (require.main === module) {
  main();
}
