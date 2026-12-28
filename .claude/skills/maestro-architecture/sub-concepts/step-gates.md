# Injected context: the Step 1, Step 4 and Step 7 lines

The template body holds a `!`-prefixed command line; Claude Code runs it and substitutes its **stdout** before the model sees the prompt. It is the only delivery channel that can abort the invocation.

**The injected line is the whole of Step 1, not a flag the body branches on.** `maestro-step1-gates.cjs` prints the full instruction for the resolved state (which skills, in what order, with the `Skill` tool in the orchestrator's own context, what to do about a low score); the template says only "do exactly what the line above says" plus the fallback below. A branch table in `SKILL.md` would be re-read at every orchestration and could disagree with the code.

- **The command needs a grant.** A permission check answering anything but `allow` aborts the whole invocation. The grant is `allowed-tools` in the *template's frontmatter*, which is a **grant**, not a restriction (`disallowed-tools` restricts). Deliberately **not** a `permissions.allow` entry in `settings.json`: see `installing-maestro`.
- **A non-zero exit aborts it too**, so the script exits 0 unconditionally, writes nothing to stderr, and resolves every degenerate input to the continue-to-Step-2 line.
- **Exactly one line, however long.** `install.test.ts` pins the properties (one line, only the configured skills named, in order, always on to Step 2, four distinct answers), not the wording.
- **A missing script kills `/maestro`**: `node` on an absent file exits 1 and there is no `|| true`. So `maestro-check-runtime.cjs` checks the presence of `SKILL_INVOKED_SCRIPTS` (`maestro-step1-gates.cjs`, `maestro-end-skills.cjs`, `maestro-step4-gate.cjs`, `maestro-set-session-workflow.cjs`, `maestro-task-status.cjs`) and answers `update` when one is absent. That nag is the only thing between a half-installed project and an aborted invocation.
- **Commands use the plain relative form** `node .claude/scripts/<script>`, in the body, the `!` lines and the `allowed-tools` grants (`094`, `101`): permission checks can't resolve a braced `CLAUDE_PROJECT_DIR`, so that form prompts even with a grant. Only the frontmatter change needs a purge and reinstall to reach an existing project. Pinned by `orchestrator-template-commands.test.ts`.
- **`disableSkillShellExecution: true`** replaces the line with `[shell command execution disabled by policy]`. The script cannot speak to that, so the template keeps its own sentence: "If the text below is missing, empty, or reads `[shell command execution disabled by policy]`, this project has no Step 1: go to Step 2."

## A covered Docker worker's Step 1 line (`398`)

For a containerized worker whose launch is covered (the `questionsGoToManager` rule of the question gate), the Step 1 line gets one extra clause before ` Then continue to Step 2.`: the manager-question rule, from `step1ManagerQuestionNote` in `worker-question-gate.ts`. Every other worker, and any failed lookup, keeps the plain line byte for byte. The task is found only from `MAESTRO_WORKER_BRANCH=task-NNN`, resolved to exactly one regular non-review `NNN-*.md` in the main checkout's tasks folder (`workerCoverage`, `worker-coverage.ts`); zero or several matches mean the task is not established. Questions a worker leaves as plain text in its pane are still NOT enforced.

## Start skills are a configured list (`089`)

`maestro.json`'s `start_skills.maestro`, an ordered list of skill ids, is resolved at invocation time through `resolveSkillLists` (bundled as `lib/maestro-skill-lists.cjs`, shared with the desktop app, whose `/maestro` page has the pickers). An empty list, no config, corrupt JSON, `version !== 3`, a non-array and any throw all resolve quietly to the continue-to-Step-2 line.

- **A project with no `start_skills` runs none**: the old `gates` booleans are no longer read (`090`); re-install to get the seeded lists. This repo's `start_skills.maestro` is `confidence-check` only: the design check is not in it.
- `/confidence-check` is bundled in `plugins/maestro/skills/`; the design check ships in the opt-in `code-graph` plugin. If a named skill isn't installed, the orchestrator says so rather than inventing one.
- **`/to-maestro-tasks` runs the plugin's own copy**: `node "${CLAUDE_PLUGIN_ROOT}/scripts/maestro-step1-gates.cjs" --for to_maestro_tasks`, selecting `start_skills.to_maestro_tasks`. A plugin skill must not depend on a project copy. With no `start_skills` it defaults to both gate skills.

**The design gate.** `use-code-architecture-design-check` only decides RUN/SKIP; the pass is `code-graph:code-architecture-design`, invoked with the Skill tool.

- The check is `user-invocable: false`, the design skill is not, so a user can reach the pass without the gate. Both inject the concept list with a `!`-prefixed code-graph command, which is why each carries that exact command in `allowed-tools`.
- **`code-architecture-design` is not `/design`**, which is the Claude Design canvas skill (visual mockups).
- **The seeded Refactor workflow also has a `skill:use-code-architecture-design-check` node** in its success path. That is Step 3's inline-skill mechanism, driven by `workflows`: emptying the start list does not remove it.
- **The rename from `use-design-check` was not migrated.** An old `maestro.json` keeps a `skill:use-design-check` node naming a skill no longer shipped, and a `gates.use_design_check` key nobody reads, so its design gate is silently off. Fix by hand or with a `/maestro` page save; nothing reports it.

## Step 7's end skills and landing

`maestro-end-skills.cjs` prints the `end_skills.maestro` list as one line under the same contract (exit 0, no stderr, a "none configured" line when empty); its absence is likewise fatal.

The later steps: **Step 4 does not commit**; Step 5 is the post-mortem; Step 6 the epic report (`100`: only when `done` printed an epic report command; the mark-task-done node stays open until the report is written); Step 7 runs the end skills (offering a commit if none of them commits); Step 8 merges the worktree.

**When the line is expanded (`170`):** when `/maestro` is invoked, before Step 2 creates any worktree. Its project is `CLAUDE_PROJECT_DIR`, else the cwd, so only a session started *inside* a worktree reads that worktree's `maestro.json`.

**Landing a finished task (`170`).** Each guard is a script refusal, not prose:

| Step | Guard | Refuses with |
| --- | --- | --- |
| 6 report | a done report must name an existing commit on `task-NNN` (or, with no branch, a default-branch commit naming the task); with `origin/HEAD` unset, every done report | nothing written (unset: names `git remote set-head origin --auto`) |
| 8 merge | the main checkout is on the default branch (`origin/HEAD`; unset, refuses naming `git remote set-head origin --auto`) with no tracked changes outside `.claude/maestro-tasks/` and `.claude/epics/` | the reason and the `switch-back` hand-off |
| 8 merge, after | runs the verify command on the merged result | `VERIFY PASSED`, `VERIFY FAILED (exit N)` (the merge stays), or `VERIFY NOT CONFIGURED` |

The landing skill is the single `landing_skill` setting (`192`), not an `end_skills` entry: the orchestrator runs it last. A fresh seed (and this repo) sets `maestro:land-the-task`; install and update move a `maestro:land-the-task` listed in `end_skills.maestro` into `landing_skill` once, so it never runs twice. A project with none sets it to `null`. Landing's own rules are in `task-queue`'s landing sub-concept.

**The verify command (`170`).** `verify_command` in `.claude/maestro.json` wins (hand-edited; `resolveConfiguredVerifyCommand` in `config.ts` is its one reader, and an app save keeps it). Otherwise `verify`, then `test`, in the root `package.json`, run through the lockfile's package manager. With neither, `merge` prints `VERIFY NOT CONFIGURED` and never calls the result passing. A host worker's `tested` record on the same code makes `merge` print `VERIFY SKIPPED` (`298`). This repo sets `pnpm verify`; no Maestro code names a command.

## Step 4's task-routing nudge (`046`, `047`)

`maestro.json`'s top-level `use_maestro_tasks?: boolean`, a SIBLING of the skill lists, is resolved by `resolveUseMaestroTasks` with a strict `=== true` (anything else is off). `maestro-step4-gate.cjs` has the Step 1 script's contract and prints one line: naming `/to-maestro-tasks` when on, neutral when off.

- **What turns it on:** `maestro-enable-task-routing.js`, registered on both entrances (`UserPromptExpansion` on `to-maestro-tasks`, `PreToolUse` on `Skill`), sets it to `true` the first time `/to-maestro-tasks` is invoked and injects nothing. The only other way is hand-editing `maestro.json`.
- **Both gate scripts write a `kind:"phase"` marker to `log.jsonl` (`064`)** with the id from `CLAUDE_CODE_SESSION_ID`, inside a try/catch that cannot touch stdout. `ctx_pct`/`ctx_model` are absent there: they need `transcript_path`.

## The post-mortem prompt is NOT part of that mechanism (`049`)

Step 5's question (whether to run `/maestro-post-mortem` when the session needed a major review fix, a mid-task refactor, or didn't land on the first pass) is plain, always-on template prose in the `Maestro:STEPS` region: no script, no `maestro.json` field. Its gate is prose too: skip it on a clean run.

It is asked only when `done` printed no epic report command. In an epic (`252`) the worker asks nothing: before its done report it records each real problem with `maestro-epic.cjs post-mortem-add`, applies no fix, and does not offer `/maestro-post-mortem`. The manager lists unreviewed items with `post-mortem-review` when the user asks, and records the user's choice with `post-mortem-decide`. A small-fix item is decided by the manager as soon as it is recorded (`small-fixes.md`).
