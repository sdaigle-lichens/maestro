# The manifest

What an install writes. Both implementations mirror two lists by hand: `STATIC_ASSETS` (files;
`runtimeAssets()` returns it) and `HOOK_REGISTRATIONS` (settings entries, used only in the project form:
[hook delivery](hook-delivery.md)). `install.test.ts` and `parity.test.ts` pin the set; count from the
source, not from here.

## Files

Everything lands in `<project>/.claude/scripts/`, libs in `scripts/lib/`.

Outside `.claude/`: with `secret_scan` on, `<git common dir>/hooks` gets `pre-commit`, `maestro-secret-scan.sh` and `maestro-secret-scan.mjs` (`432`, `secret-scan-hook.ts`). The scan copy comes only from the protected plugin copy; a `pre-commit` that is not Maestro's is never written.

| Script | What it is for |
| --- | --- |
| `maestro-step1-gates.cjs` | Harness-injected at Step 1: one line naming the start skills (`start_skills`; `--for to_maestro_tasks` picks the other list). In a Docker worker it first asks `startStepRefusal` for Maestro's start mark; without it the line is a STOP line (`406`) |
| `maestro-step4-gate.cjs` | Harness-injected at Step 4: resolves `use_maestro_tasks`; names `/to-maestro-tasks` when on, a neutral line when off |
| `maestro-end-skills.cjs` | Harness-injected at Step 7: the `end_skills.maestro` list as one line |
| `maestro-set-session-workflow.cjs`, `maestro-task-status.cjs`, `maestro-render-orchestrator.cjs`, `maestro-resume-target.cjs`, `maestro-epic.cjs` | Invoked by the orchestrator or a skill |
| `maestro-check-runtime.cjs` | Readiness check, required by the `maestro-step0` hook. Its CLI prints the same JSON for a **person**; the orchestrator never runs it |
| `maestro-agent-forks.cjs` | `list`/`diff`/`update`/`keep`/`detach` over forked agents, driven by `/maestro-update`. `list` and `diff` write nothing. The Step 0 hook calls `computeAgentSync` directly |
| `maestro-workflow-spec.cjs` | CLI of `create-workflow` / `update-workflow` |
| `maestro-workflow-drift.cjs` | Backed by `lib/maestro-seed.cjs` |
| `maestro-report-reconcile.cjs` | `/maestro-update`'s reconcile offer |
| `maestro-resolve-skill-path.cjs` | [Skill resolution](skill-discovery.md) |
| `maestro-worker-runtime.cjs` | Container worker launcher (`workers-and-landing`) |
| `maestro-session-cleanup.cjs` | The `SessionEnd` hook's project twin. Node, not the plugin's `.sh`, because that shells out to `python3`, which a project may lack |
| the `HOOK_SCRIPTS` | renamed `.js` → `.cjs`, table below |

Libs: `maestro-session`, `-tasks`, `-skill-regions`, `-agent-sync`, `-workflow-spec`, `-epic`,
`-worker-runtime`, `-seed`, `-skill-lists` (backs step1-gates and end-skills), `-skill-availability` (the
PR plan and hook delivery), `-stop-instructions` (`maestro-task-status.cjs stop`), `-generated-agents`,
`-report-defaults`, `-report-reconcile`, `-handoff-defaults`.

**Harness-injected scripts exit 0 with no stderr on every input.** They are run by `!`-prefixed command
injection in the orchestrator template, and a non-zero exit aborts the whole `/maestro` invocation. A
missing file does the same, which is why the readiness check looks for them ([staleness](staleness.md)).
Their permission is granted in the template's frontmatter, not in settings:
`allowed-tools: Bash(node .claude/scripts/maestro-step1-gates.cjs)`. `allowed-tools` is a **grant, not a
restriction**, and it leaves with the skill file on purge. Only a fresh copy delivers a new grant
(`updating-maestro`'s frontmatter trap).

**The libs are a DEPENDENCY LIST that fails silently when wrong (`035`).** Every `require("./lib/…")`
reachable from a copied script must resolve from `.claude/scripts/`, including those inside a try/catch
(all the sqlite ones: node < 22.5 has no `node:sqlite`). A forgotten lib throws MODULE_NOT_FOUND, the catch
swallows it, and that tier stops existing, while the plugin's copy, with the whole `lib/` beside it, keeps
answering. `lib/maestro-report-defaults.cjs` was missing this way for two releases, leaving agents with no
output format. `maestro-handoff-defaults` is needed because a route wired **after** the last install has
only the global row to answer from. The test *"copies every lib a copied script requires, including the
ones inside a try/catch"* enforces it, statically, against the copied layout.

`lib/maestro-generated-agents.cjs` (`351`) is required by the step guard and by the renderer, which writes,
refreshes and prunes the named steps' agents before it renders HANDOFFS. A project copy without it skips
that part.

**Handoffs are a sync, not assets (`033`).** `syncProjectHandoffs()` materialises
`.claude/handoffs/<sender>/<receiver>.md` for exactly the routes the workflows wire, records
`syncedFrom{version,hash}` in `maestro.json`'s `handoffs` slice, and leaves an edited file alone. The floor
is `SEED_HANDOFFS`, bundled in `lib/maestro-session.cjs`, so adding a pair is a seed edit plus
`build:plugin-libs` and does not move `shippedRuntimeId`. `.claude/templates/handoffs/` is dead.

## Hooks

They mirror the plugin's `hooks.json` one-for-one. Each command runs
`<git toplevel, else $CLAUDE_PROJECT_DIR>/.claude/scripts/<script>.cjs`, so it also works when Claude Code
starts in a monorepo subfolder.

| Script (`maestro-…`) | Event (matcher) | Role |
| --- | --- | --- |
| `step0` | `UserPromptExpansion` (`maestro`), `PreToolUse` (`Skill`) | Step 0: readiness and agent-fork checks. `install` exits 2 and blocks the invocation. Finds the project from any folder in it (`projectDirFor`) |
| `enable-task-routing` | `UserPromptExpansion` (`to-maestro-tasks`), `PreToolUse` (`Skill`) | Injects nothing; sets `use_maestro_tasks: true` on the first `/to-maestro-tasks` |
| `post-mortem-context` | `UserPromptExpansion` (`maestro-post-mortem`), `PreToolUse` (`Skill`) | Post-mortem context (`task-queue`) |
| `session-name` | `UserPromptExpansion` (`SESSION_NAME_EXPANSION_MATCHER`), `PreToolUse` (`Skill`), `UserPromptSubmit`, `SessionStart` | Session names (`maestro-architecture`) |
| `next-action` | `UserPromptSubmit` | `348`: judges a subagent report arriving as a prompt, settles its run once (`session.json` `settled_runs`, shared with SubagentStop) and prints the next action. Fails open. `core/next-action.ts`, `handback-judge.ts`, `plan.ts` |
| `session-heartbeat` | `SessionStart` | Detached watcher keeping the claim `heartbeat` fresh. In a Docker worker it also writes `start-mark.json` (`writeStartMark`) before returning; the start step and commit stop check it (`worker-hook-proof.ts`) |
| `inject-agent-context` | `SubagentStart` (`.*`) | Skills and handoffs for the subagent |
| `subagent-log` | `SubagentStart`, `SubagentStop` (`.*`) | Without `SubagentStop` the session log has dispatches with no matching handoff |
| `session-log` | `PreToolUse` (`.*`) | Session log |
| `validate-tasks` | `PostToolUse` (`TaskCreate`) | Task validation |
| `channel-write-guard` | `PreToolUse` (`CHANNEL_GUARD_MATCHER`) | Confines reviewer/refactor writes to their own `.claude/channels/<scope>/` |
| `approval-guard` | `PreToolUse` (`APPROVAL_GUARD_MATCHER`) | `194`: denies any touch of the approval records and signing key except the manager's own calls. `core/approval-guard.ts`, `shell-commands.ts` |
| `secret-guard` | `PreToolUse` (`SECRET_GUARD_MATCHER`) | `233`: acts only when `MAESTRO_WORKER_RUNTIME=docker` |
| `agent-step-guard` | `PreToolUse` (`Agent\|Task`) | `351`: refuses a named step whose generated agent file (`<base>--<step slug>`) this checkout lacks (`agentStepDenial`). With its lib missing it refuses only a plain `a--b` type with no project or user agent file |
| `human-review-gate` | `PreToolUse` (`AskUserQuestion\|SendMessage`), `PostToolUse` (`AskUserQuestion`) | Review stop; asks the user when it cannot tell whether one applies. An install moves an entry on the old `AskUserQuestion` matcher (`updateHookMatchers`) |
| `worker-question-gate` | `PreToolUse` (`AskUserQuestion`) | `250`, `core/worker-question-gate.ts` |
| `manager-question-gate` | `PreToolUse` (`AskUserQuestion`) | `266`, `core/manager-question-gate.ts` |
| `handback-gate` | `PreToolUse` (`SubagentHandback\|SendMessage`) | `275`: refuses an unroutable hand-back, up to 3 refusals a run (`395`). Fails open. `core/handback-gate.ts` |
| `session-cleanup` | `SessionEnd` | Removes the ending session's state |

Which plugin copies stand down: [hook arbitration](hook-arbitration.md).

- **A registration is keyed on event + script** (`id` = `<Event>:<script>`; `hasHook`, `addMissingHooks`).
  A second entry for the same event and script reads as already registered and is **never written**: add an
  entrance by widening the matcher (as `SESSION_NAME_EXPANSION_MATCHER` does), never by adding a row.
- **An existing entry for the same matcher is reused**, so a user's own hook and Maestro's sit under one
  matcher.
- **A typed slash command and a `Skill` tool call are two entrances**: no prompt expansion happens on the
  second, hence the paired registrations.

## Other `settings.json` / `settings.local.json` entries

A permissions entry is a claim on the user's project-wide configuration, so there are only these. Both
installers merge them, report additions as `permissionsAdded`, and both uninstallers remove exactly them,
dropping a container key only where they emptied it.

| Entry | File | Why |
| --- | --- | --- |
| allow `Edit(/.claude/channels/**)` | `settings.json` | Subagents write handoff payloads there and the auto-mode classifier intermittently denied it; `allowed-tools` on a skill does not cover a subagent's calls |
| allow `Edit(//<main checkout real path>/.claude/channels/**)` (`channelLocalAllowRule`) | `settings.local.json` | The same for a worktree run writing into the main checkout; a single slash anchors at the session's primary directory |
| deny `Read` + `Edit` on `~/.config/maestro/keys/**`, `Edit` on `~/.config/maestro/approvals/**` (`APPROVAL_DENY_RULES`, `194`) | `settings.json` | Also stops a sandboxed command writing a record, which is why the manager's approval commands are sandbox-excluded. Permission-level protection, not a container's isolation |
| sandbox `allowRead` + `allowWrite` on `~/.cache/maestro/workers/<project>-<hash8>` and `…/worker-modules/<project>-<hash8>` (`workerSandboxEntries`, `248`, `271`) | `settings.local.json` | `finish-worker` deletes there, and a recursive delete must read first; without it `EPERM`. One entry per main-checkout path, plus the path as given when it differs |
| sandbox `allowRead` on `~/.config/maestro/launches`, or `MAESTRO_LAUNCHES_DIR` at install time (`launchesAllowReadEntries`, `327`) | `settings.local.json` | `close-worker` reads the launch record to tell a Docker worker's task from a host one. **Never `allowWrite`** (a session must not forge one) and never the whole `~/.config/maestro` |

- `Write(...)` allow rules never match (file rules are checked as `Edit`); install drops the legacy one and
  migrates a leftover absolute rule out of `settings.json`. Known gap: the ignored-mode terminal install
  does not do that migration.
- `addChannelAllowRules` leaves `permissions` or `allow` alone when it has the wrong shape.
- The allow rule stays unscoped although lanes are per-scope (`144`): confining an agent to its own lane is
  the channel write guard's job.

## Ignore files

**Root `.gitignore`** (`git rev-parse --show-toplevel`) gets a `# Maestro` block, `GITIGNORE_ENTRIES`: the
session files and folder, `channels/`, `maestro-tasks/claims/`, `maestro-tasks/tested/`, `maestro-tasks/views/`,
`maestro-metrics/`, `settings.local.json` and `logs/`, each as `**/.claude/…` so a monorepo needs no
per-package file. A test checks the two mirrored lists are equal. A re-install appends missing lines.
Uninstall never removes the block.

> **`GITIGNORE_ENTRIES` is not what protects ephemeral directories.** It only reaches a project on
> re-install. `ensureSessionsRoot()` (`session-paths.ts`) and `ensureClaimsDir()` (`claims.ts`, mirrored in
> `maestro-task-status.cjs`) write a `*` `.gitignore` into the directory **as they create it**. Any new
> ephemeral directory should do the same.

**`--ignore-mode committed|ignored|maestro-only` (terminal only).** Absent = `excludeModeOf` decides from
the exclude file, else `committed`. The other two skip the `.gitignore` block, write to
`git rev-parse --git-path info/exclude` (right for worktrees and submodules; created if missing) as the
run's first write, and put the hooks and channel rules in `settings.local.json`, leaving the tracked
`settings.json` alone.

| Mode | Writes |
| --- | --- |
| `ignored` | `.claude/` under a `# Maestro (added by maestro-install)` marker, unless `git check-ignore -q -- .claude/` already says yes or the line is present |
| `maestro-only` | a `# Maestro begin (…)` / `# Maestro end` block, rewritten whole every run, of only Maestro's paths (`MAESTRO_OWNED_PATHS`, plus `agents/<name>.md` for each `agent-forks.json` key), anchored at the project's path below the git toplevel, so the project's own `.claude/` files stay committable |

A hand-made layout (marker, `/.claude/`, `!/.claude/`) reads as `maestro-only`;
`rewriteExcludeForMaestroOnly` migrates it, keeping lines the block does not hold (`gitExcludeMigrated`). An
unknown value, or either mode outside a git repo, is refused before any write
(`{ok:false, refused:"ignore-mode", reason}`). Summary: `ignoreMode`, `wroteGitExclude`, `gitExcludePath`.
Only a purge removes these lines ([uninstall](uninstall-and-purge.md)).

## `maestro.json`

**Seeded only when absent**, from `defaultV3Config(implAgents, skillMap)`, the same function the app seeds a
canvas with. The app intersects detected agents with the live Project Tags catalog and derives the skill map
from the tag store; the terminal takes `--impl-agents`, `--skill-map` and `--project-tags`. **These flags
only affect a fresh seed.**

**Detected categories missing from the tag catalog (`055`).** Detection never reads the catalog.

- Terminal: the skill's step 3 names the detected catalog entries as the recommended answer and offers to
  add a missing category (`addProjectTag`, `project-tags.ts`) before the install; `maestro-install.js` only
  intersects.
- App: `InstallReport.configSeeded` reports `projectTags` and `uncatalogedProjectTags`; afterwards
  `UncatalogedTagsCard` (`renderer/components/maestro-settings/tags-section.tsx`, which `/maestro` opens by itself) offers each through
  `install:accept-uncataloged-project-tag`, which adds it to the machine-wide catalog **and** the project's
  `project_tags` (`applyProjectTagsSet`, shared with `project:tags:set`). Declining changes nothing.

**Repairs to an existing config** (`seedMissingSkillLists`, `seed.ts`; a raw parse, not `readConfig`;
rewritten only if something changed; reported as `skillListsSeeded`, `null` when nothing was):

- `092`: a missing `start_skills`/`end_skills` gets the fresh-install defaults and a leftover `gates` key
  goes. A list already present, even empty, is left alone.
- `192`: `maestro:land-the-task` in `end_skills.maestro` moves to `landing_skill` (`landingSkillMigrated`);
  when `landing_skill` is already set the listed copy is only dropped. A config that never listed it gets
  none. The other landing skill, `maestro:land-the-task-with-pr`, and `pr_skill` (default `git:create-pr`)
  are never seeded or migrated; the `/maestro` route edits them.

`runtimeVersion` is stamped **last**, after the files it describes are current on disk.
