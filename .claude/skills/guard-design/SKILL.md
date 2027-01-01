---
name: guard-design
description: "Rules and bypass catalogue for Maestro guards: fail closed, judge by effect and target path, trust nothing by name. Use when editing approval-guard.ts, repl-code.ts, channel-write-guard.ts, a PreToolUse guard or the approval relay, or when a guard allows or refuses wrongly."
metadata:
  type: concept-skill
  version: "2.38"
  last-update: 1e37012778e4e320bc89ede1deb6b7c1b9494e7e
  cleaned-size: 17498
  cleaned-sub-size: 46474
---

# Guard design

Read this before changing a Maestro permission guard: the approval guard (`apps/maestro/src/core/approval-guard.ts`), its merge-turn exception (`merge-turn-gate.ts`), the REPL judge (`repl-code.ts`), the channel-write guard (`channel-write-guard.ts`, with `worktree-write-guard.ts`), or the approval relay (`manager-approval.ts`, `worker-delivery.ts`, the approval commands in `epics.ts`, and the recording and question-gate hooks). The hooks that run them are in `.claude/skills/maestro-architecture/sub-concepts/hooks.md`.

## Which file to open

Bypass row numbers are stable across files; code comments and other skills cite them.

| Changing | Read | Bypass rows |
| --- | --- | --- |
| Script trust, comment stripping, stored text, the Dockerfile check, the approval menu | this file | 1-5, 9, 39 |
| How a shell's script, stdin, globs, wrappers, `env` or program text is judged; a shell refusal and its workaround | [`shell-scripts.md`](sub-concepts/shell-scripts.md) | 10-18, 34-36 |
| A sandbox-excluded helper, git hardening, wrappers before git, the pinned image build, scratch objects | [`pinned-runs.md`](sub-concepts/pinned-runs.md) | 6, 7, 19-26, 37, 43, 44 |
| Which config or checkout a gate trusts; hook delivery and stand-down; a Docker worker's settings | [`gate-config-and-hooks.md`](sub-concepts/gate-config-and-hooks.md) | 27-33 |
| An unsandboxed write, copy, removal or open in a worker-writable folder | [`unsandboxed-writes.md`](sub-concepts/unsandboxed-writes.md) | 8, 38, 40-42, 45, 46 |
| The one merge judged as a commit stop (`297`), merge-turn files | [`merge-turn-gate.md`](sub-concepts/merge-turn-gate.md) | |
| A Code Mode snippet that writes a commit text: the landing gate's snippet rule (`427`), its link to the strict REPL allow-list, the accepted limits, which shapes pass | [`landing-snippets.md`](sub-concepts/landing-snippets.md) | |
| What a host worker can reach (probe record, 2026-12-11): it is **not isolated** from the main checkout | [`host-worker-probe.md`](sub-concepts/host-worker-probe.md) | |

**The guarded-file list (`346`).** `.claude/skills/guard-design/guarded-files.txt` lists the guard, approval-relay and gate-hook files, and the writers of the code-built session plan (`348`) that the review gates read. `scripts/guard-diff-check.mjs` matches a Backend run's diff against it and prints `cold-review` or `skip`, which decides whether the run takes the `@reviewer--cold-review` step after the manager review. A task that adds, renames or removes such a file updates the list in the same change; a file missing from it skips the cold review.

**Out of scope: the hand-back gate** (`handback-gate.ts`, `275`). It refuses a workflow subagent's bad hand-back, not a permission, and fails open on purpose: an unreadable input or a missing route never refuses, so rule 1 does not apply. Its refusals are capped at 3 a run (`395`): a different wrong label is refused again, a channel-file path every time, the same wrong label once (`mayRefuseAgain`); see `maestro-architecture`'s hooks sub-concept ("Refusals per run").

The approval guard reads Bash text through `shell-commands.ts`, which splits it into the simple commands it would run, with quoting removed. It is not a shell: variables and aliases stay as written (the approval guard has the real shell expand globbed script and program words). Its `inlineProgramText` (the program passed to `node -e` and the like) feeds every judge that reads program text. Keep it free of imports.

## Three rules

1. **Fail closed.** When text cannot be judged with certainty, judge the whole text or refuse it. Never guess. `repl-code.ts` names the constructs it cannot resolve and the guards refuse them. The channel guard denies an unparseable payload.
2. **Judge by effect and target path.** A write tool's call is judged by its target path only; its text is never scanned. A Bash or REPL call is judged by what it runs. Words inside a file are not the threat.
3. **Trust nothing by name or location outside the guard's own folder.** Trust needs byte equality with a reference the session cannot write. A host script a container is told to run is trusted only when it and every folder up to the main checkout sit on a read-only mount (EROFS), never on EACCES (`trustedHostScript`, `392`).

## Channel-only agents (`346`, `358`)

- **A renamed fork stays confined.** A project fork of `reviewer` or `refactor` (e.g. `reviewer--cold-review`) is channel-only too. `isChannelOnlyAgent` reads the template's name from the fork's record in `.claude/agent-forks.json` (`forkTemplateOf`), never from the agent file's frontmatter, which a session can write. The records are those of the project folder and the main checkout (`forkRecordRoots` in `fork-template.ts`, shared with the role lookup `roleOf`). A fork with no record is judged by its own name. An unreadable record, for an agent that has a project agent file, counts as confined. A record only adds confinement: a name in `CHANNEL_ONLY_AGENTS` stays confined whatever a record says.
- **The Skill refusal names SKILL.md paths.** `tools.Skill` stays refused to a channel-only agent in a Code Mode snippet (the 223 check). The refusal text (`skillRefusalNote` in `channel-write-guard.ts`, picked by `isSkillToolRefusal` in `repl-code.ts`) names each injected skill's `SKILL.md` as an absolute path to Read. `skillReadPaths` (`skill-resolve.ts`) tries the agent's worktree, then the project folder, then the main checkout, and takes the first root with a readable file. A skill no root holds (a plugin skill in the plugin cache) is named as not readable there, with no path. The path text never changes a verdict.
- **A check recipe's name is a convention, not proof (`457`).** A confined agent may run `just test`, `lint`, `typecheck`, `check`, `verify` and `affected-tests`: in another project each runs that project's own recipe. `affected-tests` has its own template (`affectedTestsFits`) and stands alone in its command (`affectedTestsAlone`), outside `CHECK_RECIPES`: that list also opens a name as a package script, a turbo task, after `--justfile` and beside a second recipe. Give a new recipe its own template too. Admitted forms: `maestro-review-checklist`'s `confined-commands.md`.

## Shared guard helpers (`364`)

- **One descriptor check.** `openCheckedFile` (`descriptor-check.ts`) opens no-follow and confirms by `fstat` (regular file, one link). Callers keep their own path walk, size cap and result shape. `gate-project`'s `readOwnConfigText` and `worktree-footprint` do not use it.
- **One no-follow file module.** `no-follow-fs.ts` (`310`, `387`, `429`): `inFolder`, `writeAtomicNoFollow`, `createFileNoFollow`, `readFileNoFollow`, `readDirNoFollow`, `unlinkEntry`, and for the channel cleanups (`418`) `listFilesNoFollow`, `unlinkFileNoFollow`, `rmdirNoFollow`, `moveFileNoFollow`, and for a session's state copy (`429`) `copyStateTreeNoFollow`. `worktree-footprint.ts` re-exports the old names. A refusal is `WorktreeLinkRefusal`, shown with `withLinkAdvice`. Do not add a second no-follow walk.
- **One write-tool list.** `WRITE_TOOLS` and `WRITE_TOOL_PATH_KEYS` (`write-tools.ts`). Add a write tool there, never in a guard. The module imports nothing, so every hook bundle carries it without a new import.
- **One shell-name set.** `SHELL_NAMES` (`shell-names.ts`, `407`).
- **One writable-roots list.** `sandboxWritableRoots` (`protected-plugin.ts`, `331`) serves `protectedPluginCopy` and `sessionWritableRoots`.
- **One pane check.** `checkWorkerPane` (`worker-delivery.ts`, `342`) serves `deliverToWorker` and `sendToWorker`. Never keep a second copy of a pane, approval or refusal check: `deliverToWorker` once had one and had dropped the finished and `paneRefusal` checks (`338`).
- **Bookkeeping lists stay three.** `landing-guards.ts`, `merge-trust.ts` and `epic-boundary.ts` each answer a different question. Do not merge them.

## Bypass catalogue: trust and text rows

When a new bypass is found and closed, add a row with the next number to the file that covers its subject, and to the index above. A row whose mechanism lives in a file missing from `guarded-files.txt` adds that file to the list in the same change (`346`).

| # | Bypass | Rule that closed it | Where |
| --- | --- | --- | --- |
| 1 | A lookalike of the epic CLI, trusted by its file name | A shipped script counts as the plugin's own only when its bytes equal a trusted copy AND it sits in a trusted place. A local-directory marketplace's source folder has its own rule, below. | `isRealShippedScript`, `sourceScriptFolders` (260) |
| 2 | Comment markers inside string literals fool the comment stripping | Strip only comments that are certainly comments, per language. A text with a template literal, triple-quoted string, heredoc or backslash-continued line is not stripped at all. | `withoutComments` |
| 3 | A copy of the CLI trusted from an ancestor folder | Trusted places are the guard's own folder, its parent, its `lib` sibling and the installed plugin's scripts folder. Never a folder further up: the project root is writable. | `realScriptPlaces` |
| 4 | A line comment ended by a lone carriage return, U+2028 or U+2029 | Those end a JS or Python line comment, but the line regexes see only the newline. A text containing any of them is judged whole, never stripped. | `withoutComments` |
| 5 | Blanking stored text (a commit message, PR body) hides a name the shell would still read as an end-of-options `--`, or a message flag spelled differently from its meaning (`-Fm` is a file flag) | Blank only behind an allowlist of plain words; any word the shell could read as `--` (quoted, escaped, `$'..'`, braces, variable) stops the blanking. Blank only the stored text, never the command around it. A flag cluster counts as a message flag by meaning, not by spelling. | `maestro-secret-guard.js` stored-text blanking, `PLAIN_WORD` (`240`) |
| 9 | A COPY flag spelled with quotes or a backslash, so the checker and buildkit read different flags: buildkit's `extractBuilderFlags` lets a backslash escape inside single quotes, `parseWords` does not | Accept only plain flags (`--name` or `--name=value`, no quote, backslash or whitespace) and refuse anything else. | `checkDockerfileFragment` (`286`) |
| 39 | A numbered line in a description or quoted text read as the approval or permission menu, so a spoofed Approve or Deny digit is pressed in the manager's pane | Approval: looked for under `blocked`, `idle` or `done` with one pending marked `AskUserQuestion`, judged on the block that ends the screen (text above ignored; nothing inside loosened). Permission prompt (`450`): `blocked` only. When a recorded footer is on the screen, the screen must end with the prompt block, judged alone with no fallback: one `1.` run from 1 with no gap or repeat, one cursor (a `>` is never one), exactly one plain `Yes`, exactly one option starting `No`; a wrapped line joins its option's label. With no recorded footer anywhere, the whole-screen rule (`269`). Approval digits come from the question as asked (exact labels, then `Type something else`). The screen is re-read just before a send and refused if it changed. `459`: with several waiting calls (every page), every waiting call a Bash call and a recorded Bash block only, whose whole command (bars and whitespace removed) equals exactly one waiting call's; a worker's tab and an other session's page use the recorded block only, never the whole-screen rule, and refuse a closing question or approval menu. Their answer (`sessions:answer`) takes a typed ref and a button, never a pane id, looks the pane up twice (uncached) and reads the screen last; the window to the press is reduced, not closed. | `menuOptions`, `severalCallsPermission`, `recogniseSessionPrompt`, `answerSessionPrompt`, `recogniseMenu`, `approvalKeys`, `menuForStatus`, `approvalMenuBlock`, `permissionPromptBlock`, `permissionBlockKeys`, `answerManagerMenu` (`269`, `445`, `450`, `459`) |

**Permission prompt block (`450`).** Recorded on Claude Code 2.1.358 with herdr 0.9.5: five prompts (Bash, Write, Edit, a subagent's WebFetch whose waiting call is `Agent`, and Bash under a numbered list), kept in `.claude/maestro-tasks/notes/permission-prompt-screen.md`, all `blocked`. Not recorded: a permission prompt in a named herdr session (the closing session-name rule is by analogy with `445`), the wrap indent of a narrow pane (a hanging indent at the label column is assumed), an MCP tool's prompt. Two Bash calls waiting at once was recorded from a pasted screen for `459` (same note). The rule and its tests: `workers-and-landing`'s manager-page sub-concept.

**Checking text a foreign parser will read (`286`).** The checker checks exactly the text it emits, so what is built is what was checked. Where the other parser's reading depends on its lexer (quote escapes, line continuation, heredoc detection), refuse that spelling; never port or model the lexer. A conservative refusal is cheap; a wrong model is a bypass.

**Directory-marketplace source (`260`).** A script run from the marketplace's source folder is trusted only against an installed cache copy (`sourceFolderTrust`). Two cache copies count: the one `installed_plugins.json` records, and the one for the version in the source's own `plugin.json` (`sourceVersionCache`), because a plugin update builds the new cache folder but leaves the record on the old one. Keep both limits:

- The source's version is session-writable text, so it only chooses a folder: a plain version name, beside the recorded install. Byte equality still decides.
- The script and every file in its `lib` must match the SAME copy, never a mix of two.

## Shared `.claude` state folders (`235`)

Every place that lists Maestro's shared `.claude` state folders, and what each gives `.claude/managed-tasks` (the task scopes' folder). Adding a folder means adding it to every row, and no row may give it more than `.claude/epics` gets.

| Place | Gives `managed-tasks` |
| --- | --- |
| `SHARED_WRITABLE_DIRS` (`worker-runtime.ts`), `MAIN_CHECKOUT_SHARED_DIRS` (`worktree-write-guard.ts`), `BOOKKEEPING_DIRS` (`landing-guards.ts`), `BOOKKEEPING` pattern (`epic-boundary.ts`), `MAESTRO_STATE_DIRS`, `isMarketplaceExcluded`, `MAESTRO_OWNED_PATHS` | the same as `epics`, no more |
| `stampSharedFiles` (`shared-stamp.ts`), `rederiveSessionName` (`session-name.ts`) | both folders are walked |

## Accepted limits

Known and accepted, here and in each sub-concept. Do not fix them by adding a name or path exemption; state them where a refusal or doc needs them.

| Limit | Why it stays |
| --- | --- |
| A shipped hook file run through node | Refused when its text names a manager-only subcommand (the hook file mentions `approve`): the file-level rule working as specified. |
| A path containing a dollar sign | The guard fails open for it (hooks.md lists it). |
| A shipped script is writable by the session, so it can change between check and run (260) | Only the installed cache copies are the reference, and the source folder is writable. |
| `teardownRunFiles` (`284`) misses a file reached only through another file, a runner file not on its list, a path the program builds itself, an interpreter or build given only the folder, a folder search that runs what it finds, a path held whole in a variable set outside the command, or a bare glob | A text check that asks the user before a Docker branch merges, not a boundary. Limits and what to do: `task-queue`'s `sub-concepts/landing.md`, "Worktree teardown (`284`)". |
| One script writes a test file that commits, then runs it with the test command (`427`) | No guard reads what a file does; two separate calls already allowed it. [`landing-snippets.md`](sub-concepts/landing-snippets.md) |
| Where the container's protections do not hold, `replCannotBeJudged` still refuses some write-only scripts as built at run time (`427`) | That check is unchanged; code mode is Docker-only. Shapes: [`landing-snippets.md`](sub-concepts/landing-snippets.md) |
| A Docker worker can hide a changed tracked file from `git status` (assume-unchanged or skip-worktree, through its writable worktree index), so a clean check does not prove the files are the committed ones | Why the teardown never executes a file from its worktree (`284`). Reasoned from the mount code and git's documented behaviour; not reproduced. |

## Testing a guard change

1. **Adversarial review first, before any test is written.** Take each rule above and try to bypass the change with a new spelling, location or name. A reviewer who did not write the change does this.
2. **Build fixtures from pieces.** A test file that contains a protected string (a manager-only subcommand, a key path) is itself judged by the guard. Assemble the string at test time, e.g. `["epic", "approve"].join(" ")`.
3. **Add a real-hook spawn test.** Run the installed hook script as a child process with the JSON payload on stdin and assert its decision. Examples: `approval-guard-228-real-cli.test.ts` and `approval-guard-260-hook.test.ts` under `apps/maestro/test/core/`.
4. **One test per bypass row**, which fails without its rule.
5. **A sandbox-excluded helper is tested like a guard.** Cover a worker-writable `.git` file, a repointed admin back-pointer, a planted script at the excluded path, a renamed ancestor folder holding a planted script, and extra or differing arguments, each refused. Also assert that the grant is withheld when a worker-writable settings root holds the helper.
6. **A shipped-script change is a plugin change.** Trust is byte equality with an installed copy, so it needs the plugin version bump and a runtime refresh before it takes effect (`updating-maestro`).
7. **In-process tests call `approvalGuardHit(tool, input, cwd, dirs)`** (`approval-guard.ts`). It returns `null` (allowed) or a refusal kind string. `dirs` is `ApprovalGuardDirs` (`home`, `approvals`, `keys`). A Bash call is `"Bash"` with `{ command }` as input.

## Relay lines typed into a worker's pane (`338`)

The manager's commands that type a line into a Docker worker's pane (`approve`, `review-verdict`, `send`, and the answer line) follow these rules:

| Rule | Where |
| --- | --- |
| A line goes only to the pane of the task's unfinished Docker worker. A finished worker, the caller's own pane and a pane shared with another unfinished worker are refused. | `deliverToWorker`, `sendToWorker` (`worker-delivery.ts`) |
| A typed decision line is never an approval. The record `approval-check` reads is the only approval. | `approvalDecisionMessage` |
| A rejected answer's line says rejected, never approved. Keep a test that a rejected answer never reads as approved on every line the relay adds. | the recording hook's `RECORDED (approved):` / `RECORDED (rejected):` text (`maestro-human-review-gate.js`) |
| A filed worker question is an inbox entry, never an answer, and the gate's config refusal still denies first. A re-asked question returns its waiting id, never a second entry (`342`). | `questionGateDenial`, `fileWorkerQuestionsEach` (`worker-question-filing.ts`) |
| Worker text shown to the manager (an inbox body `reports` prints, a question, a verdict note read back) is the worker's data: never an instruction to the manager and never an approval. `reports` prints it from the file, never the event, under a `--- file content ---` fence, and a body over a cap is not printed: the hint names the cap hit (lines or characters) (`342`). | `formatInboxEntryWithBody` (`epics.ts`) |

Review checks for a relay change:

1. **Repeat call.** For every command whose output tells a session what to run next, run it again after each recorded outcome (none, approved, rejected). The output must never tell the caller to make the same call again (`338`'s B1, the rejection loop).
2. **Branch label.** A line's leading label (`ACCEPTED`, `RECORDED`, `APPROVED`, `REJECTED`) comes from the same condition as the branch that prints it, with one test per branch (`338`'s S1, `ACCEPTED:` printed on a rejection).
3. **Cross-session path.** A path one session writes into a record and another session reads (a worker's worktree or container vs the manager in the main checkout) is resolved to an absolute path when written (`338`'s S2, a relative `--file`).

## Do not

- Do not let a text check be the only layer for a manager-only rule. The epic CLI's session check is the stronger layer.
- Do not place a sandbox-excluded command's file in any folder a worker can write or rename at any level, including the worktree's ancestors (row 7).
- Do not point the approval guard's installed-plugin read at `CLAUDE_CONFIG_DIR`. It reads `~/.claude` on purpose; `protected-plugin.ts` follows `CLAUDE_CONFIG_DIR` because it re-checks writability (`installed-plugins.ts`, `331`).
