# Task 278 report (backend)

Sizes are JavaScript string lengths (characters) of the files on HEAD (75233409) and in the worktree. The subagent figures quoted under "Removed from bodies" are `wc -c` bytes, so they differ slightly.

## 1. Descriptions (frontmatter `description:` value, quotes included), sorted by size before

| File | Before | After | Change |
|---|---|---|---|
| skills/to-maestro-tasks/SKILL.md | 1113 | 392 | -721 |
| skills/create-workflow/SKILL.md | 751 | 334 | -417 |
| skills/land-the-task/SKILL.md | 729 | 353 | -376 |
| skills/land-the-task-with-pr/SKILL.md | 713 | 377 | -336 |
| skills/update-workflow/SKILL.md | 667 | 257 | -410 |
| skills/maestro-update/SKILL.md | 605 | 357 | -248 |
| skills/maestro-help/SKILL.md | 550 | 286 | -264 |
| skills/maestro-team-meeting/SKILL.md | 538 | 276 | -262 |
| skills/maestro-post-mortem/SKILL.md | 535 | 316 | -219 |
| skills/create-subagent/SKILL.md | 321 | 267 | -54 |
| skills/create-skill/SKILL.md | 313 | 249 | -64 |
| skills/create-marketplace/SKILL.md | 301 | 254 | -47 |
| skills/create-plugin/SKILL.md | 289 | 265 | -24 |
| skills/update-skill-tags/SKILL.md | 275 | 254 | -21 |
| skills/manage-marketplace/SKILL.md | 257 | 218 | -39 |
| templates/maestro/SKILL.md | 226 | 300 | 74 |
| skills/confidence-check/SKILL.md | 75 | 157 | 82 |

Total: 8258 -> 4912 characters.

Two grew on purpose:
- confidence-check (75 -> 157) had no "Use when" clause at all.
- templates/maestro (226 -> 300) gained "Use when the user invokes /maestro or asks to run a task or task file through Maestro, not for ordinary coding requests." This fixes over-triggering.

Excluded:
- maestro-manager: owned by task 332.
- maestro-install and maestro-uninstall: they set disable-model-invocation, so their descriptions are never loaded into a session.

Old descriptions, word for word:
- **skills/to-maestro-tasks/SKILL.md** (old): "Turn a plan or idea into a queue of ready-to-run Maestro task prompts saved under .claude/maestro-tasks/. Runs the project's configured to-maestro-tasks start skills to sharpen intent, sizes the work into as few tasks as it genuinely needs — often one — then writes a numbered, workflow-agnostic prompt file for each, for the Maestro orchestrator to classify and execute. When a design or a list of specs spans several epics, it first agrees the epic list, records each epic's dependencies and coverage, then expands the epics into tasks in dependency order; a plan of several epics gets an independent read-only review with the user as third reviewer before anything is written. It also builds a self-contained HTML plan view on request. Use when the user wants to break work into Maestro tasks, queue up prompts for the /maestro skill, convert a plan/spec/idea into runnable task files, split a design or a set of specs into epics, expand an existing epic into tasks, review a plan before its tasks are written, or explain, show or visualize a plan, an epic list or a single task (drafted or already written)."
- **skills/create-workflow/SKILL.md** (old): "Adds a new workflow to this project's .claude/maestro.json from a compact declarative spec, instead of hand-authoring graph JSON. Handles a concrete request ('a workflow using only the backend and review agents', 'a workflow that goes backend then human review then reviewer') by building the spec directly, and a vague need ('a workflow for when no testing steps are needed', 'a workflow for small doc-only changes') by grounding the choice of steps in the project's actual agents and skills before proposing a spec. Use when the user asks to add, create, or design a new Maestro workflow, wants a workflow for a specific kind of task the existing ones don't cover, or the orchestrator itself offers this when no workflow clearly matches a request."
- **skills/land-the-task/SKILL.md** (old): "Lands a finished Maestro task in order: commits the work on the task branch (task-NNN) with the user's approval, brings in the default branch (in an epic through the merge turn, otherwise by a rebase), applies the project's version-bump rule where it has one, rebuilds generated files, runs the full verification, reports to the epic with the commit SHA, switches the main checkout back to the default branch, and merges only after the user approves. Calls the guarded maestro-task-status.cjs and maestro-epic.cjs scripts, and hands the user the exact `!` command for any git step the sandbox blocks. Use as a project's /maestro landing skill (landing_skill), or when the user asks to commit, land, finish or merge a done task."
- **skills/land-the-task-with-pr/SKILL.md** (old): "Lands a finished Maestro task by opening a pull request instead of merging it: does everything land-the-task does up to and including the epic report (fix the paths, commit on the task branch with the user's approval, rebase onto the default branch, version rule, regenerate, verify, report), then hands the push and the PR to the project's pull-request skill (pr_skill, default git:create-pr) with the default branch passed as its base, and records the result as pr-opened <url>. The user merges the PR later and tells the manager, who runs mark-merged. Use as a project's /maestro landing skill (landing_skill) for a team that reviews through pull requests, or when the user asks to open a PR for a done task."
- **skills/update-workflow/SKILL.md** (old): "Changes an existing workflow in this project's .claude/maestro.json from a compact declarative spec, instead of hand-editing graph JSON. Reads the workflow's CURRENT spec first so the user's request reads as a diff — e.g. 'remove the testing step', 'add a human review before the reviewer', 'route reviewer failures to refactor instead'. Handles a concrete request by editing the spec directly, and a vague need ('a workflow for when no testing steps are needed') by grounding the change in the project's actual agents and skills before proposing it. Use when the user asks to change, edit, add a step to, remove a step from, or rewire an existing Maestro workflow."
- **skills/maestro-update/SKILL.md** (old): "Refreshes the Maestro runtime scripts from the plugin, re-renders the Maestro orchestrator skill (.claude/skills/maestro/SKILL.md) from .claude/maestro.json, and reviews any agent this project forked from a global template that has since fallen behind it. Use after hand-editing maestro.json, when the orchestrator's handoff table looks out of date, to pull script updates from a newer plugin version, or to see which forked agents differ from their template. To edit the config visually, open the project in the Maestro desktop app (apps/maestro) instead — a save there renders the orchestrator itself."
- **skills/maestro-help/SKILL.md** (old): "Answer questions about the Maestro desktop app itself (opening a project, the workflows canvas, rules, the session pane and log, the tools dashboard, the Create flows, runtime install). For general Claude Code questions (plugins, skills, subagents, hooks, marketplaces, rules, MCP, memory, CLI commands) fetch the official Anthropic docs instead of reading a local folder — this repo doesn't ship its own copy. Use when the user asks how something works, wants to understand a concept, or needs guidance on any Maestro or Claude Code tooling topic."
- **skills/maestro-team-meeting/SKILL.md** (old): "Holds a team meeting of the project's Maestro subagents: each reviews the setup from its own role and proposes improvements to workflows, skills, agents, rules, handoffs, reports and start/end skills, optionally focused on the context and flow of reports and handoffs. You moderate; nothing changes until the user approves one batch. Review mode covers the whole setup; post-mortem mode resumes the agents that just ran a workflow. Use when the user asks for a team meeting, an agent review of the Maestro setup, or a retro after a run."
- **skills/maestro-post-mortem/SKILL.md** (old): "Runs a retrospective on the current Maestro session — reads the ephemeral session log (.claude/maestro_sessions/<session_id>/log.jsonl) and couples it with this session's own context to flag what could have gone better (false typecheck/test errors, redundant file reads/edits, wrong decisions or assumptions, bad handoffs), then offers to propose and apply fixes. Use when the user wants a post-mortem, retro, or session review, asks what went wrong / what could have gone better, or wants to tighten their Maestro setup after a run."
- **skills/create-subagent/SKILL.md** (old): "Authors a Claude Code subagent — finishing one the Maestro app has already scaffolded, or creating one from scratch in a conversation, in a marketplace plugin or in the project's own .claude/agents/. Use when the user asks to add a subagent, create an agent, write an AGENTS.md, or scaffold a subagent in a marketplace."
- **skills/create-skill/SKILL.md** (old): "Authors a Claude Code skill — finishing one the Maestro app has already scaffolded, or creating one from scratch in a conversation, in a marketplace plugin or in the project's own .claude/skills/. Use when the user asks to add a new skill, create a skill, write a SKILL.md, or scaffold a skill in a marketplace."
- **skills/create-marketplace/SKILL.md** (old): "Creates or finishes a Claude Code plugin marketplace: the marketplace.json manifest, the plugins/ layout, README and CLAUDE.md, then local testing, remote and private-repo setup, and auto-update. Use when the user asks to create a marketplace, scaffold a marketplace, or set up a plugin marketplace."
- **skills/create-plugin/SKILL.md** (old): "Creates or finishes a plugin in a local marketplace: the plugin.json manifest, the skills/ and agents/ layout, its README, and its registration in marketplace.json. Use when the user asks to add a new plugin, create a plugin, write a plugin README, or register a plugin in a marketplace."
- **skills/update-skill-tags/SKILL.md** (old): "Adds missing descriptions and project-tag / agent-type classifications to a project's own .claude/skills, and re-validates existing ones — driven only by each skill's description, never its body. Use when the user clicks Update skill tags on the Maestro app's /skills page."
- **skills/manage-marketplace/SKILL.md** (old): "Reference for managing Claude Code plugins and marketplaces: install, update, remove plugins; add, update, remove marketplaces. Use when the user asks how to install a plugin, remove a marketplace, update plugins, or manage their Claude Code plugin setup."
- **templates/maestro/SKILL.md** (old): "Orchestrates Maestro workflows: classifies the user's request, runs the project's configured start skills, matches it to a workflow's success path, and manages the task graph. Invoke manually to drive a multi-agent workflow."
- **skills/confidence-check/SKILL.md** (old): Pre-execution confidence assessment with scoring rubric and go/no-go gates.

## 2. Bodies and references (whole files, frontmatter included), sorted by size before

| File | Before | After | Change |
|---|---|---|---|
| templates/maestro/SKILL.md | 50235 | 50309 | 74 |
| skills/land-the-task/SKILL.md | 30569 | 30193 | -376 |
| skills/maestro-update/SKILL.md | 25945 | 25841 | -104 |
| skills/to-maestro-tasks/SKILL.md | 12536 | 11442 | -1094 |
| skills/maestro-team-meeting/SKILL.md | 11263 | 10259 | -1004 |
| skills/create-skill/SKILL.md | 10513 | 9274 | -1239 |
| skills/create-subagent/SKILL.md | 9803 | 9271 | -532 |
| skills/create-marketplace/SKILL.md | 9608 | 8953 | -655 |
| skills/maestro-post-mortem/SKILL.md | 9381 | 8341 | -1040 |
| skills/create-plugin/SKILL.md | 8162 | 7599 | -563 |
| skills/land-the-task-with-pr/SKILL.md | 7954 | 7619 | -335 |
| skills/to-maestro-tasks/references/plan-view.md | 7501 | 7302 | -199 |
| skills/to-maestro-tasks/references/epics.md | 6556 | 6401 | -155 |
| skills/to-maestro-tasks/references/plan-review.md | 6426 | 6311 | -115 |
| skills/update-skill-tags/SKILL.md | 4786 | 3848 | -938 |
| skills/create-workflow/SKILL.md | 4539 | 4010 | -529 |
| skills/update-workflow/SKILL.md | 3990 | 3496 | -494 |
| skills/manage-marketplace/SKILL.md | 3130 | 3003 | -127 |
| skills/maestro-team-meeting/references/proposal-schema.md (unchanged) | 2795 | 2795 | 0 |
| skills/maestro-help/SKILL.md | 2649 | 2386 | -263 |
| skills/maestro-team-meeting/references/apply-kinds.md (unchanged) | 2317 | 2317 | 0 |
| skills/confidence-check/SKILL.md | 1917 | 1768 | -149 |
| skills/maestro-team-meeting/references/participant-brief.md (unchanged) | 1641 | 1641 | 0 |

Total: 234216 -> 224379 characters.

Other notes:
- templates/maestro/SKILL.md changed in its frontmatter description only.
- land-the-task, land-the-task-with-pr and maestro-update changed in their description only. maestro-update also gained one moved sentence in its body (see 4).
- maestro-help's body is unchanged; only its description changed.

## 3. Trigger phrases dropped from descriptions

- **to-maestro-tasks**:
  - No trigger phrase dropped. All are kept: break work into tasks, queue prompts for /maestro, split a design into epics, expand an epic, review a plan, explain/show/visualize. plan-reviewer-157.test.ts still finds explain, show and visualize.
  - Dropped from the description, still in the body: running the start skills (Step 1), sizing into as few tasks as needed (Step 2, "Default to a single task"), workflow-agnostic prompts (intro, Step 4), epic dependencies and coverage (references/epics.md), the read-only review with the user as third reviewer (references/plan-review.md line 3), and the HTML plan view (SKILL.md "Plan view" and references/plan-view.md).
- **create-workflow**:
  - Dropped the example request phrases: 'a workflow using only the backend and review agents', 'a workflow that goes backend then human review then reviewer', 'a workflow for when no testing steps are needed', 'a workflow for small doc-only changes'.
  - The body's step 2 "Concrete or vague?" covers both branches, with the "no testing" example.
  - Kept: add/create/design, a workflow for a kind of task none covers, and the orchestrator offering it when nothing fits.
- **update-workflow**:
  - Dropped the example phrases: 'remove the testing step', 'add a human review before the reviewer', 'route reviewer failures to refactor instead', 'a workflow for when no testing steps are needed'.
  - The body's step 3 still has "remove the testing step", "route reviewer failures…" and "no testing steps needed".
  - Triggers kept: change, edit, rewire, add or remove a step.
- **maestro-help**: dropped "wants to understand a concept, or needs guidance on any … topic" on purpose, because it over-triggered on any conceptual question. Also dropped from the description, still in the body:
  - the list of Claude Code topics (plugins, skills, subagents, hooks, marketplaces, rules, MCP, memory, CLI commands): the body's fetch table;
  - "this repo doesn't ship its own copy": body line 25, "WebFetch the official docs — there is no local copy".
- **maestro-post-mortem**:
  - No trigger dropped. Kept: post-mortem, retro, session review, what went wrong or could have gone better, tighten the setup after a run.
  - Moved to the body (already there): the log path (body line 8) and the flag categories (step 3: redundant work, false/flaky checks, decisions/assumptions, handoff issues).
- **maestro-team-meeting**:
  - No trigger dropped.
  - Dropped from the description, still in the body: the list of what gets reviewed (step 2 agenda), the context-and-flow focus ("Focus: context and flow"), review vs post-mortem mode (steps 1 and 3), and "You moderate" (intro).
- **land-the-task**:
  - No trigger dropped.
  - Dropped from the description, all in the body: the step list, task-NNN, merge turn vs rebase, commit SHA, switching the main checkout back, the guarded scripts, and the `!` command for sandbox-blocked git steps.
- **land-the-task-with-pr**:
  - No trigger dropped.
  - Dropped from the description: the parenthetical step list (it is land-the-task's), "with the default branch passed as its base" (in the body's pr_skill step), and "The user merges the PR later and tells the manager, who runs mark-merged" (the body covers mark-merged).
- **maestro-update**: no trigger dropped. The sentence about the desktop app moved into the body (see 4).
- **create-skill, create-subagent, create-plugin, create-marketplace, manage-marketplace, update-skill-tags**:
  - Wording merged only ("add a new skill, create a skill" -> "add or create a skill").
  - update-skill-tags: "never its body" became "from each skill's description only". Same rule; the body says it three times (lines 10, 51, 69).
- **confidence-check, templates/maestro**: none dropped; triggers were added.

## 4. Instructions removed from bodies, and where each still lives

Body tightening was done by five scoped general-purpose subagents under my brief (no frontmatter, no tests, no other files). I reviewed their diffs.

- **Description move:** maestro-update's "To edit the config visually, open the project in the Maestro desktop app (apps/maestro) instead: a save there renders the orchestrator itself." moved from the description to the body, after the intro paragraph.

### to-maestro-tasks (SKILL.md and references/plan-review.md, epics.md, plan-view.md)
to-maestro-tasks/SKILL.md 12573->12092 bytes from the body pass (after the review fix and the new description: 11442 characters, see the table in 2); references/plan-review.md 6427->6311; references/epics.md 6563->6407; references/plan-view.md 7504->7304.
SKILL.md: Step 2's paragraph under the "Then check the other direction" table keeps its own rule list, word for word as on HEAD: "They follow the same rules as amending (host only, never a claimed or running task, re-sync, note the manager; references/epics.md)", and "A task you close that belongs to an epic". (Review fix: the body pass had shortened this to "follows the amending rules above". That pulled in "add only" from the first paragraph, which contradicts the table, whose actions edit, fold or unblock open tasks. It also widened "A task you close" to "A closed task". Both are restored. Only "Each one waits" became "each waits". I re-checked the other to-maestro-tasks edits for the same kind of "rules above" merge: plan-review.md's "as above" is HEAD text, and no other occurrence exists.); "Decide how many tasks… starting from one" and "Default to a single task" merged, cost reason kept as one clause (full orchestrator run, ~doubles tokens, extra handoff can lose intent); data-source bullet reworded, all of it kept (three source options, write it into whatToBuild and a criterion, blockedBy or what the UI shows meanwhile); dropped the Notes bullet "keep prompts workflow-agnostic so the orchestrator can pick" (reason only; rule "Do not name agents or workflows… choosing the workflow is the orchestrator's job" stays in Step 4); minor wording.
plan-review.md: cut "An ordinary run outside an epic gets no review, no review prompt and no plan-view offer." (still in the table row "An ordinary run (no epic) | never | never offered (nor the plan view)" and SKILL.md "Plan review" paragraph); epic-batch paths sentence and blind-sketch paragraph reworded only (verbatim-to-user, label sketch as the reviewer's, show before reviewer sees draft, same agent ID for later turns all kept).
epics.md: "only durable record" explanation -> one clause (how a deferred-epic session uses it kept); "Amending a ready task" opening no longer repeats Step 2's list ("When SKILL.md Step 2 finds an unclaimed, unspawned ready task…"); Gate 2 sentence merged (kept: opt-in as one line in the Step 3 quiz, automatic when epic has ready/running tasks, reviewer gets paths via epic show <slug>, runs before Step 4, >3 tasks offer).
plan-view.md: "Where" explanation condensed; dropped "a page there is never taken for a task" and "so a page never shows up as an untracked file" (consequences of kept facts: tracker reads only .md files directly in the folder; committed mode ignores **/.claude/maestro-tasks/views/). Kept: never write under maestro_sessions/<session>/ and why, no hook removes the folder, user deletes it.
Not cut: HTML skeleton (byte-identical), JSON example, maestro-write-tasks.cjs line, ! step1-gates line, every table, four-question self-review, parallel-safety check, plan-review.md's fallback section ("When follow-up messages to the reviewer are unavailable"), round steps 1-7, Continue/Fresh rules, referenced step/gate numbers.
plan-reviewer.md contract checked point by point: inputs (request verbatim, spec, Q/A; no plan in first message), blind sketch first, numbering from planner's ID (default F1), maintained/withdrawn/changed vs agreed/disputed, read-only, user's words verbatim and outranking both, categories only in the agent's output format. No matching sentence changed.
Tests: plan-reviewer-157.test.ts (pins trigger|when review runs, Gate 1, Gate 2, equal footing|fresh, blind sketch, numbered, answer, verbatim, disput, reopen, one automatic response, rounds?, Continue, Fresh, unavailable; plan-view skeleton has <!doctype html> and no script/link/img/@import/external URL; SKILL frontmatter matches explain/show/visualize) — passed 4/4 after edits.

### maestro-team-meeting (SKILL.md and references) and maestro-post-mortem
maestro-team-meeting/SKILL.md 11264->10521; references participant-brief.md 1647, apply-kinds.md 2317, proposal-schema.md 2795 (unchanged); maestro-post-mortem/SKILL.md 9422->8574.
team-meeting: deleted the "## Applying the main rows by hand" section (its apply-kinds.md link stays in step 11's main bullet, proposal-schema.md link moved into that bullet); step 11 runs bullet's list of what an owner run gets (own skills, owner-run notice, no HANDOFF routing, no payload, no channel delivery) cut there, still in "Owner runs" section (now also says own skills and short owner-run notice); the bullet keeps plain Agent tool, sequential because two may touch maestro.json, apply exactly the listed rows, never write channel files, pointer to Owner runs; "owner-runs exits ok:false while the meeting flag is set" cut from Owner runs, still in step 11 ("It refuses (ok:false) while the meeting flag is set"); "Dispatch them with the plain Agent tool after end" -> "Dispatched after end" (plain Agent named in step 11); full maestro-team-meeting.cjs start/brief/apply-placement repeats shortened to the subcommand (full commands in code blocks); step 8 trailing sentence folded into heading; steps 1,5,7 bullets -> paragraphs and step 2 agenda list -> one sentence, every item kept; dropped "This happens in your context" ("Participants never talk to the user" kept).
post-mortem: Notes bullet on digesting a stopped session only while its log survives (pass path and --session) cut, still in step 2 stopped-session paragraph; "Because the log is wiped at SessionEnd…" merged into that parenthetical; heuristic-flags Notes bullet moved into step 3 beside "leads, not verdicts"; step 4 closing sentence re-explaining step 1 prior art -> one sentence naming the ## Post-Mortem bullet and the postmortems.log entry; step 5 Fix: line sentence trimmed, purpose kept (so a later run shows whether the fix held); wording.
Not cut: participant-brief.md (prompt blocks sent verbatim), apply-kinds.md (each row a rule/command/path), proposal-schema.md (JSON shape, kinds table, conflict rules); hook-behaviour bullets at top of team-meeting (participant turns, not owner runs); owner-run dispatch notes in step 11; all step numbers and headings referenced by cross-references; post-mortem "Inside an epic" section.
Tests: no test pins a string from these files (team-meeting tests read .claude/skills/maestro/SKILL.md; post-mortem tests use the scripts). manager-send-wording-326.test.ts scans all plugin skill .md for "herdr pane run" + "manager message" on one line: still 0.

### create-skill and create-subagent
create-skill (10576->9398): dropped "Which entry you are on" lead-in ("Three, and they differ in…") (the table's rows and What-it-means column say it); step 2 "Asking again is the app's users being made to type something twice" (motivation; rule "do not re-ask" kept); step 1 "the placeholder body is on disk" (covered by "the path is the ground truth"); step 3 reason for not touching description: shortened (kept: a "better" description is a string the user never saw and decides when the skill fires); terminal-entry story -> "must be gathered, not guessed"; "Asking rather than guessing" motivation sentence dropped; Writing-a-body bullet reasons shortened, every rule kept; other wording compressions.
create-subagent (9873->9396): same lead-in dropped; step 6 "worth saying out loud" commentary dropped (rule: no Bash, no delegating kept); project-subagent bullet merged (kept: writes not forbidden, prompted every time, one self-contained file, have an answer ready); session-pane "writing as though you had is the failure…" -> "do not write as though you had"; terminal step 1 "That layout is the Claude Code convention, not a detail" dropped ("a directory there is not picked up" kept); step 3 and output-format bullet compressed.
Not cut: both "Which entry you are on" tables verbatim (app contract); $ARGUMENTS and placeholder note; numbering and § cross-references; paths, frontmatter templates, code blocks, docs path, the marketplace update/version cache rule, Report sections; AskUserQuestion rules (label, description, preview, multiSelect, ≥2 options); hook-goes-in-the-plugin rule; create-subagent's portability paragraph (explains AGENTS.md).
Tests: isolation.test.ts checks existence only; session-handoff.test.ts and create-preview.test.ts assert on app-generated text. No pinned strings.

### create-plugin and create-marketplace
create-plugin (8241->7707): shortened README-outline aside (still: Asking rather than guessing, preview bullet); dropped "the registration is already correct" (safe: same step keeps "rewriting it risks the entry the app just added" and intro says registration is not yours to redo); "manifest reformatted wholesale is a diff nobody can review" -> "a wholesale reformat is an unreviewable diff" (rule "Keep the file's existing formatting" unchanged); "README that runs to three screens is one nobody finishes" -> "Keep it short — well under three screens" (What the README has to do); app-path note reworded, no-auto-confirmation and Finish with Claude facts kept; wording-only compressions in intro, scaffold intro, app step 1, Session pane bullet (all conditions kept), hooks step, AskUserQuestion lead-in, What is inside, Reference docs fallback.
create-marketplace (9706->9103): dropped the reasons behind the git rule ("runs whether or not a session starts", "an attempt to check is an attempt to work around a fact") — safe, motivation only; kept: deterministic scaffold step, already happened or failed, rolled back on later failure, three states, read the Repository line rather than probing, report as given, no Bash on that entry. "is not something an offer of help should cost someone" -> "is not yours to risk" (offer commands, don't run them unchanged). Dropped "The repository exists locally; publishing it does not." (safe: next sentence asks which host and gives the commands). "is refused with a reason" -> "is refused" (Headless run bullet). "rather than inventing a GitHub URL nobody has created" -> "rather than invent a GitHub URL". Wording-only elsewhere.
Not cut: both "Which entry you are on" tables verbatim with every app signal; every code block, JSON shape, layout tree, command, path, $ARGUMENTS, CLAUDE_SKILL_DIR/CLAUDE_PLUGIN_ROOT; private-repo env-var table; auto-update steps; omit homepage when blank; "steps 3–4 above"; all Report bullets and Worth asking lists; app step "No filesystem settings are loaded" (overlaps CLAUDE.md advice but is a behaviour-changing fact).
Tests: isolation.test.ts checks existence only; create-preview.test.ts asserts on the app prompt (GITHUB_TOKEN table still in skill); scaffold.test.ts doesn't read the files. No pinned strings.

### create-workflow, update-workflow, update-skill-tags, manage-marketplace, maestro-help, confidence-check
Sizes: create-workflow 4566->4451; update-workflow 4009->3922; update-skill-tags 4819->3889; manage-marketplace 3137->3046; maestro-help 2654 unchanged; confidence-check 1920->1688.
create-workflow: wording merges; "(this is how the seeded refactor agent exists…)" -> "(how the seeded refactor agent sits…)" (example kept); step 2 Vague "from the project's agents (agents_available)" -> "from agents_available" (same source named twice); "(JSON on the command line isn't reliably shell-quotable)" -> "(inline JSON …)" (reason kept).
update-workflow: wording only; step 3 Vague dropped "the project's agents" (same list as agents_available); Notes "an unplaced instance costs nothing and stays reusable" -> "it stays reusable at no cost".
update-skill-tags: cut the pointer to skillMapFromTags in apps/maestro/src/core/skill-tags.ts (safe: the file said "you don't need them for this task", and the path does not exist in an end user's project); motivation for not reading the body condensed (ban kept); headings shortened ("Two independent dimensions", "Per row (exactly one case applies)", "Limits"; nothing refers to them); cut "Two different mechanisms, because…" (the two bullets after it say where each lands); "the table above is deliberately the entire input" cut in last section (still in intro: "That table is the whole input"). All rules kept: global meaning, multiple values per axis, skip rule for misc/x ids, both axes in each row, empty array clears, missing axis fails parse, untouched rows left out, AskUserQuestion only for a real either/or, fenced block last, "no tool result, but a notice appears".
manage-marketplace: intro and Update wording tightened; "Registering one does not install anything" condensed; commands, warning and JSON untouched.
confidence-check: intro condensed; "Skills before source" lost its motivation sentence ("It usually confirms what already exists…") — instruction kept; typo "bellow" gone.
Not cut: maestro-help (already two routing tables); the parallel concrete/vague and failure lists in create-workflow and update-workflow (each skill loads alone); code blocks, the { ok, mode, workflow, createdInstances, issues, render } shape, "! <render.command>", sandbox.md link; update-skill-tags fenced example (matches skill-tags.test.ts parser fixture) and its per-row/AskUserQuestion examples; confidence-check gates and output format.
Tests: none read these six files' text (help-surface.test.ts tests docs/commands/discovery/plugins with fixtures; isolation.test.ts checks PANE_SKILLS id and file existence; skill-tags.test.ts uses its own strings). update-skill-tags still agrees with claude-preview.ts (~line 256) and session-handoff.ts.

## 5. Deliberately not cut

- maestro-help body: already two routing tables. Each row is a route.
- maestro-team-meeting/references/*.md: participant-brief.md is prompt text sent word for word, and apply-kinds.md and proposal-schema.md are each row a rule. All three are already tight.
- The "Which entry you are on" tables in create-skill, create-subagent, create-plugin and create-marketplace, kept verbatim. They are the app contract.
- plan-view.md's HTML skeleton, byte-identical; plan-reviewer-157.test.ts pins it.
- plan-review.md's fallback section and the round steps, because plan-reviewer.md mirrors them.
- Parallel concrete/vague lists that repeat across create-workflow and update-workflow. Each skill loads alone.
- update-skill-tags' fenced example, because it matches the skill-tags.test.ts parser fixture.
- README.md files inside skill directories. They are never loaded into a session.
- maestro-manager, maestro-install, maestro-uninstall: out of scope (see 1).
- land-the-task and maestro-update bodies: not in scope (c). Only their descriptions changed.

## 6. Part (b): orchestrator description sync

- **apps/maestro/src/core/skill-regions.ts**:
  - New `PRIOR_ORCHESTRATOR_DESCRIPTIONS`, which follows the handoff-seeds.ts PRIOR_SEEDS rule. It holds three earlier template descriptions from the git history of templates/maestro/SKILL.md: "start skills" (the one shipped until now), "Step 1 gates" (the one this repo's .claude/skills/maestro/SKILL.md carries) and "runs confidence and design gates".
  - New `frontmatterDescription()` and `syncOrchestratorDescription(installed, template)`. The sync replaces only the description line, and only when the installed value equals a prior value verbatim. A hand-edited value, a missing frontmatter or an equal value is a no-op.
- The new names are exported from core/index.ts and plugin-entries/maestro-skill-regions.ts. The lib was rebuilt with `just plugin-libs`.
- **install.ts**:
  - `installOrchestratorSkill` applies the sync after `syncManagedRegions`.
  - `installStatus` reports the skill out of date when only the description would change.
- **plugins/maestro/scripts/maestro-install.js**: the same sync. A description-only change reports action "synced" with an empty regions list.
- **Maintenance:** changing the template's description later also needs the shipped one appended to PRIOR_ORCHESTRATOR_DESCRIPTIONS. The doc comment says so.

## 7. Changed test assertions

None. No test pinned any wording that changed:
- plan-reviewer-157.test.ts's patterns all still match;
- manager-send-wording-326.test.ts still finds 0 offending lines;
- isolation.test.ts checks only that the files exist.

The new tests for (b) are not written by me (my agent role does not write tests). They are handed to @test as PARTIAL, with exact cases:
- an earlier description is replaced;
- a hand-edited one is kept;
- both installers are covered;
- installStatus is checked;
- unit tests of the two helpers.

## 8. What I ran

| Command | Result |
|---|---|
| `just plugin-libs` | rebuilt; only scripts/lib/maestro-skill-regions.cjs changed |
| `just typecheck` | passed |
| `pnpm --filter maestro check` | passed (Prettier clean) |
| `just lint-file` on install.ts, skill-regions.ts, index.ts, plugin-entries/maestro-skill-regions.ts, plugins/maestro/scripts/maestro-install.js | clean |
| `pnpm exec vitest run` on 35 affected files (install, render, parity, plan-reviewer-157, help-surface, team-meeting*, post-mortem*, create-preview, isolation, skill-tags, workflow-spec*, protected-copy-floor-319, real-project, orchestrator-template-commands, refresh-runtime-script, install-ignore-mode, manager-send-wording-326, approval-guard-257, skill-lists-scripts, uninstall, and others) | 826 passed, 5 skipped, 2 failed |
| ad-hoc node check against the built lib, with this repo's real .claude/skills/maestro/SKILL.md | "Step 1 gates" description replaced, rest of file unchanged; hand-edited kept; idempotent; no frontmatter is a no-op |

- **The 2 failures:** both are parity.test.ts reporting `.claude/scripts/lib/maestro-skill-regions.cjs is stale`. This is expected, because the mirror needs `pnpm refresh:runtime` on the host, which a worker cannot run.
- **Host follow-up:** run `! pnpm refresh:runtime`, then `pnpm --filter maestro exec vitest run test/core/parity.test.ts`. The refresh also moves this repo's .claude/skills/maestro/SKILL.md off the "Step 1 gates" description, through the new sync.
- **Not run:** the full suite, which is left to the landing.
- **Version:** plugins/maestro/.claude-plugin/plugin.json 0.16.108 -> 0.16.109 (patch).
