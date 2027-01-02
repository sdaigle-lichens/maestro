---
name: task-queue
description: "The Maestro task queue: numbered prompt files in .claude/maestro-tasks/, the blockedBy cascade and status.json, the TaskCreate validation hook, and claims. Use when working on /to-maestro-tasks, /maestro-tasks or the hook, a task won't unblock, closes disagree, or two sessions may grab one task."
metadata:
  type: concept-skill
  version: "5.48"
  last-update: eb3115c676cb764037ff5f7a45ca29de98dd0130
  cleaned-size: 15872
  cleaned-sub-size: 92256
---

# Task queue

`/to-maestro-tasks` writes ready-to-run prompts under `<project>/.claude/maestro-tasks/`, one numbered
markdown file per vertical slice. The orchestrator classifies and runs each; the desktop app's
`/maestro-tasks` route shows the same queue. The files name no agent. `status.json` beside them holds
the status and `blockedBy` per file; closing one task can make several ready.

| Read | For |
| --- | --- |
| [Task files and the cascade](sub-concepts/task-files.md) | the format, `blockedBy`, `status.json`, `unmerged`, stamps, the batch writer |
| [TaskCreate validation](sub-concepts/task-validation.md) | the advisory, never-blocking `PostToolUse` hook that compares created tasks with the success path |
| [Claims and worktrees](sub-concepts/task-claims.md) | liveness and heartbeat, worktrees, finishing (`merge`, `switch-back`), what is copied into a worktree, landing cleanup, the Linux worker commit |
| [Epics](sub-concepts/epics.md) | membership, the inbox, notes, `ready`, host workers, approvals, boundaries, post-mortem items |
| [Docker workers](sub-concepts/docker-workers.md) | launch and mounts, dependencies, resume, image lock, `watch` and pane replies, finish and prune, safety limits |
| [Landing](sub-concepts/landing.md) | the `landing` settings and record, merge plan, merge turn, `tested`, teardown, rebase, pull requests |
| [Delete and `postmortems.log`](sub-concepts/delete-and-postmortems.md) | `deleteTask` and the post-mortem context hook |
| [Live updates](sub-concepts/live-task-updates.md) | `tailTasks` and the `tasks:subscribe` push channel |

## Implementations that must agree

- **The cascade:** `apps/maestro/src/core/tasks.ts` (the app) and
  `plugins/maestro/scripts/lib/maestro-tasks.cjs` (the orchestrator). The latter is **the one lib file that
  is NOT generated**: change both, or a close from the UI and one from the orchestrator disagree about what is ready.
- **Claims (`066`):** `claims.ts` and hand-written logic in `maestro-task-status.cjs`; see
  [Claims](sub-concepts/task-claims.md#the-second-parity-pair).
- **Stamps:** `maestro-tasks.cjs` twins only the names and the fresh check of `shared-stamp.ts`
  (`shared-stamp-191.test.ts` compares the names). `387`: `writeStamped` and `stampExisting` call the generated
  `maestro-session.cjs` beside it; a missing or stale bundle throws. Never add a fallback that writes by path.

## Files

Under `<project>/.claude/`:

| Path | Role |
| --- | --- |
| `maestro-tasks/NNN-*.md`, `status.json` | The prompts; the tracker. |
| `maestro-tasks/<task>.review.md`, `.review-N.md` | Review briefs, not tasks. `listTaskFiles` and its twin skip them, and `withoutSideFiles` drops a same-numbered file with no `## Acceptance criteria` (`196`). Any new lister must do the same. |
| `maestro-tasks/notes/` | Worker side files (`196`), kept out of the queue by the folder. |
| `maestro-tasks/views/` | Generated HTML plan pages (`157`, `172`); git-ignored in committed mode, never listed. |
| `maestro-tasks/claims/` | Claim files; git-ignored, deleted on uninstall. |
| `epics/<slug>/` | `EPIC.md`, `state.json`, `post-mortem.json`, and `inbox/`: `rNNN-<task>` report, `nNNN-from-<epic>` note, `mNNN-<task>` review, `qNNN-<task>` question, `fNNN-<task>` failed launch. Git-ignored: `.answers/`, `.verdicts/`, `.merge-turns/`, `.tested/`. |
| `managed-tasks/<NNN>/` | The same state for a [task scope](#task-scopes-235). |
| `postmortems.log` | Committed post-mortems of deleted tasks. |

In `apps/maestro/src/core/` (worker, landing, merge and approval modules are mapped in `workers-and-landing`):

| File | Role |
| --- | --- |
| `tasks.ts` | Listing, cascade, close, delete, `setTaskEpic`, `tailTasks`. `readTaskTrackerStrict` (`303`) reports a missing or unparseable tracker; only `of` uses it. |
| `shared-stamp.ts` | Stamps (`191`) and `sha256`, the one hex SHA-256 helper (`307`). `387`: writes are no-follow, and a symlink, hard link or non-regular file under a stamp name is refused. |
| `claims.ts`, `session-heartbeat.ts` | Claims and the liveness rule. `406`: the heartbeat hook also writes the Docker worker's start mark (see `workers-and-landing`). |
| `session-end.ts` | `443`: a final `SessionEnd` keeps the session's folder (its log stays readable for 7 days), marks it ended (`ended.json`) and releases its claims. So a folder that exists is not proof of life: every liveness check also tests `isSessionEnded`. The same session starting again removes the mark. |
| `epics.ts` | Epic state, inbox, `ready`; shipped as generated `lib/maestro-epic.cjs` behind `scripts/maestro-epic.cjs`. |
| `epic-boundary.ts` | The `boundary` command. |
| `epic-overview.ts` | `236`: the app's read-only `epics:list`. Kept out of `epics.ts` so the plugin libs do not change. |
| `worktree.ts`, `worktree-deps.ts`, `worktree-adoption.ts`, `worktree-footprint.ts` | Worktree naming and broken registrations; the missing-dependencies notice; adoption (`188`); what is copied in. |
| `no-follow-fs.ts` | `387`: the one home of the no-follow file helpers, for any host act in a folder a worker can write (`418`: the channel cleanups list, move and remove through it too). They act through a folder descriptor confirmed via `/proc/self/fd` (narrowed, not closed, without it) and throw `WorktreeLinkRefusal` for a symlink above the path; a read or write also refuses a symlink, hard link or non-regular file at the path. Never replace one with a plain `fs` call. See `guard-design` (rows 8, 41 and 45). |
| `approval-guard.ts`, `shell-commands.ts` | The approval guard's decision logic and Bash matching. See `guard-design` and [Epics](sub-concepts/epics.md#user-answered-approvals-194). |
| `human-review-gate.ts` | `130`'s gate logic and the review-file pattern. |
| `gate-project.ts` | `190`: the one project-root walk, for gates and writers, shared with `session-name.ts` and `hook-arbitration.ts`. |
| `verify-command.ts` | `170`: picks the verify command; `merge` runs it. |

In `plugins/maestro/`:

| File | Role |
| --- | --- |
| `scripts/maestro-task-status.cjs` | [The status CLI](#the-status-cli). |
| `scripts/maestro-write-tasks.cjs` | Writes a new batch from slice JSON, then `sync()`. |
| `scripts/maestro-worker-runtime.cjs` | `image`, `run`, `prune`: the one place that spawns `docker`, `claude` or `git` for the container runtime. |
| `scripts/maestro-epic-channel.cjs` | `246`: the epic doorbell, a stdio MCP server started by `.mcp.json`. Plugin-only, never copied into a project. See `maestro-architecture`. |
| `scripts/maestro-validate-tasks.js` | The `TaskCreate` hook. |
| `scripts/maestro-human-review-gate.js` | `PreToolUse`/`AskUserQuestion`: denies the question until the round's review file exists, in the session's, the state's or the main checkout (`190`); asks the user when it cannot tell whether a stop applies. |
| `scripts/maestro-manager-question-gate.js` | `266`: with `manager_plain_questions` on, refuses an epic manager's menu question and asks for plain marked text; the approval-escalation question stays a menu. |
| `scripts/maestro-worker-question-gate.js` | `250`: refuses a covered worker's non-approval question and files it for the manager; `398`: also judges a worker before its claim (`preClaim`). See `workers-and-landing`. |
| `scripts/maestro-approval-guard.js` | `194`: denies a session's touch of the approval records and signing key; exempt from the plugin-copy stand-down. |
| `scripts/maestro-post-mortem-context.js` | Injects post-mortem context before `/maestro-post-mortem`. |
| `skills/to-maestro-tasks/`, `skills/maestro-manager/` | The authoring skill; the skill that runs one epic. |
| `skills/maestro-install/references/herdr.md` | The herdr setup guide the manager's fallback points to. |

Both question gates are registered from `hooks.json` and by the install; the plugin copy stands down when the project registers its own.

In the app (`apps/maestro/src/`):

| File | Role |
| --- | --- |
| `renderer/src/routes/maestro-tasks.tsx` | `236`: the Tasks and Epics tabs; page state, Run/Close/Delete handlers, the `tasks:subscribe` call. |
| `renderer/src/components/maestro-tasks/` | The page's parts. `epics-tab.tsx` copies the start command: `/maestro:maestro-manager <slug>`, or with `manager_channels` the `claude` launch line with the channel flag. |
| `renderer/src/utils/epics.ts` | An epic's tasks and counts always come from the loaded tasks' `epic` field, never from the epic read. |
| `renderer/src/utils/maestro-tasks.ts` | `window.maestro.tasks` wrappers; close and delete return the full recomputed list. |

## The status CLI

`maestro-task-status.cjs`. Commands with their own section elsewhere:

| Command | See |
| --- | --- |
| `sync`, `done`, `post-mortem` | [Task files](sub-concepts/task-files.md) |
| `claim`, `release`, `worktree`, `worker-worktree`, `freeform-check`, `merge`, `mark-merged`, `switch-back` | [Claims and worktrees](sub-concepts/task-claims.md) |
| `merge-plan`, `tested`, `rebase`, `land-result`, `pr-plan` | [Landing](sub-concepts/landing.md) |
| `user-settings` | [below](#user-settings-visibility-309) |

- **`plan`, `plan-step`, `plan-show` (`083`)** track the success path in `session.json` when TaskCreate is
  unavailable. `done` refuses while a recorded plan has an unfinished step. `359`: re-recording a `plan` keeps each
  matching step's done or skipped status. `343`: `plan` refuses a `mark-task-done` label (that is `done` itself),
  and `done` and `plan-show` skip one left in an older plan.
- **`handoff-issues` (`083`)** prints and clears the SubagentStop hook's verdict and HANDOFF findings.
- In a container, `merge` and `switch-back` refuse before any git call and print the host command (`189`, `refuseInContainer`).

## Task scopes (`235`)

A task in no epic can have its own manager. Its scope is written `task:<NNN>`; every `maestro-epic.cjs`
command that takes a slug also takes it (a slug cannot contain a colon). `manage-task` opens it
(`openTaskScope`); `canonicalScope` maps `task:1` and `task:01` to the opened folder. Its state lives in
`<main>/.claude/managed-tasks/<NNN>/`, never under `.claude/epics/`, so `listEpics` and the app's epic views
never show it (`listManagerScopes` = epics, then task scopes). The task's tracker `epic` field stays empty.

- Scope lookup order: epic, then task scope, then none.
- A task scope has no `EPIC.md`, no start or end boundary and no cross-epic notes. `ready` lists only its own task, with a cap of 1.
- Linking a task to an epic is refused while a live manager holds its task scope.

## Stale container view (`221`)

A Docker worker can see an older `state.json` and `status.json` than the host's: the host replaces them
by rename, which a running container may never see, while a NEW file is always visible. So with a stale view
a containerized worker writes only new files and never rewrites `state.json`. Reading a stamp's copy instead
(`391`): [Task files](sub-concepts/task-files.md), "Stamping".

- **Loose reads.** `readEpicStateLoose` (no freshness check) backs read-only decisions that do not change while
  a worker runs: `epicOfTask`, `recordedWorker`, `approvalRouteForTask`, `reportCommandFor`, and the existence
  checks in `writeReport`/`writeReviewRequest`. `readEpicState` still refuses a stale view for everything that
  writes `state.json`. `clearManagerUnreachable` (`383`) also reads loosely and writes only when an unreachable
  entry exists and the view is fresh; else it returns `kept-stale`, so `approval-request` never refuses on it.
- **Stale writes go to new files.** `viewIsStale` routes `report` and `review-request` through `looseViewOf`
  under the epic lock: the inbox file is written, the log is not. The manager sees an orphan inbox entry
  (`orphanInboxEntries`); the host's `updateState` adopts orphan review pointers (`adoptOrphanReviews`).
- **Verdicts as files.** On the host `recordReviewVerdict` also writes `.verdicts/<id>-<task>.json`; the log stays
  the record. A containerized worker only **confirms**, with a fresh or a stale view: it returns the host's verdict and note for
  the latest request, and with none recorded it throws with nothing written, telling the worker to wait for the line
  that starts `[manager message] Manager review verdict for <task>`. A differing verdict is reported as `mismatch`
  against the recorded raw verdict. `unacknowledgedReports` treats a
  `.verdicts/` file as deciding its request.
- **Merge turn and test record as files (`385`):** `.merge-turns/` and `.tested/`; rules in `workers-and-landing`.
  `387`: folder creation, turn writes and prunes are no-follow, and a linked `.merge-turns` reads as no turn.
- **Merge outcome.** `acknowledgeMergeRequestReports` acks the task's merge-request reports after the host's
  `merge` acted on them.

## User settings visibility (`309`)

`maestro-task-status.cjs user-settings` is the one copy of the per-file rule for the user's Claude Code settings
files. Read-only, always exits 0. The one list of files is `apps/maestro/src/core/user-settings-files.ts`
(`userConfigDirs`, `userSettingsFiles`), shipped in the generated `lib/maestro-skill-availability.cjs`. No caller
keeps its own copy:

- `maestro-sandbox-allow.cjs`: the `--user-settings` allowRead entries, `effectiveBool`, and `userSettingsVisibility` (spawns `user-settings`).
- `maestro-task-status.cjs`: the command, and `advanceHelperFor`.
- `maestro-worker-runtime.cjs`: `image`, `--print-tag` and `run` refuse while a file is hidden; `prune` keeps every image.

The scripts load the lib lazily and a missing lib throws (only `sandboxedNow` and the sandbox-allow fallback catch it).
`CLAUDE_CONFIG_DIR`: a leading `~` or `~/` expands to HOME; `~user` and a `~` mid-path are literal; the value is resolved.

Output contract, one JSON line (keys and the three `state` values are fixed; `310` builds on them):

```json
{"sandboxed": true, "files": [{"file": "/home/u/.claude/settings.json", "state": "hidden"}], "hidden": ["/home/u/.claude/settings.json"]}
```

| Field | Meaning |
| --- | --- |
| `sandboxed` | The `isSandboxed` signal (`306`). |
| `files` | `settings.json` then `settings.local.json` under `~/.claude`, then the same pair under `CLAUDE_CONFIG_DIR` when set and different. |
| `files[].state` | `read` (parsed or readable), `absent`, or `hidden`. |
| `hidden` | The absolute paths whose state is `hidden`, in `files` order; always an array. |

| Case | State |
| --- | --- |
| Outside the sandbox: missing or unparseable | `absent`; nothing is ever `hidden` |
| Inside: missing (ENOENT or ENOTDIR) | `absent` only when the MAIN checkout's `.claude/settings.local.json` lists the file, or a folder holding it, in `sandbox.filesystem.allowRead`; else `hidden` |
| Inside: any other read error | `hidden` |
| Inside: unparseable | `absent` |

When the spawn of this command fails, `maestro-sandbox-allow.cjs` reports `hidden: null` (unknown), and inside the
sandbox every user file then counts as hidden. Tests: `user-settings-hidden-309.test.ts`,
`sandbox-allow-user-settings-309.test.ts`, shared cases in `test/helpers/user-settings-cases.ts`.

## Protected copy and the pinned run (`289`)

- An excluded command runs the protected installed-plugin copy from `installed_plugins.json` by an absolute pinned
  entry, never a relative `.claude/scripts` path: a relative entry matched a planted file under a writable cwd (A7),
  and the main checkout's exclusion reached linked worktrees (B1).
- The three gates read `maestro.json` only through `gateProjectConfig` (`gate-project.ts`), which returns
  `{ config }` or `{ refused }`: a confirmed Maestro worktree reads main's file at the same relative path, and
  anything unconfirmable, including a main file that is missing or not a v3 object, is refused (the gate denies).
  A worktree's own `maestro.json` cannot repoint `verify_command` (A10).
- A pinned run (`MAESTRO_PINNED_GIT`) allows only verified checkouts, allowlisted `GIT_*` env, the built-in
  `GIT_COMMANDS` set, and `-c` for `SAFE_CLI_CONFIG` keys. Details: `guard-design`.

## Relationships

- `maestro-architecture`: the orchestrator that consumes the queue, and the success path the hook validates against.
- `workers-and-landing`: the code behind workers, approvals and merges; this skill holds what the commands do.
- `plugin-libs-parity` (in `apps/maestro/.claude/skills`): the generation rule `maestro-tasks.cjs` is the exception to.
- `log-view` (same place): the tail the live-update pipeline mirrors.
