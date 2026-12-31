# Config and session state on disk

`maestro.json` is one file per project. **Everything ephemeral is one directory per Claude Code session** (`064`), so two sessions on one project never share a log, an active workflow, a `run_id` or a resume target:

```
<project>/.claude/maestro_sessions/
  .gitignore                <- contains "*", written by ensureSessionsRoot() on first create
  <session_id>/
    log.jsonl  session.json  tasks.json  heartbeat  heartbeat.pid
    session.json.lock/   <- transient (`451`); never copied by a state move
  .swept/                <- one empty mark per swept session (`451`), kept 30 days
```

- The `.gitignore` containing `*` **is the mechanism, not belt-and-braces**: `installing-maestro`'s manifest sub-concept says why the `GITIGNORE_ENTRIES` entry alone is not enough.
- The flat pre-`064` names survive only as `LEGACY_SESSION_FILES`, deleted by `SessionEnd` and by uninstall.
- `.claude/channels/` is session state too: `channels.md`.

## Which session am I

`apps/maestro/src/core/session-paths.ts` owns resolution, validation, directory creation and every path shape. `appendSessionLog(claudeDir, entry, payload?)` takes the payload for `ctx_pct` **and** for its `session_id`: do not "simplify" it away.

| Source | When |
| --- | --- |
| `payload.session_id` | the caller is a hook with a stdin payload |
| `CLAUDE_CODE_SESSION_ID` | the caller has no stdin: the `!`-injected gate scripts, and the CLIs the orchestrator invokes by path |
| `null` | neither; every caller degrades on its own terms and still exits 0 |

- **An id is VALIDATED, never sanitised:** `^[A-Za-z0-9_-]{1,128}$`, anything else is "no session" and creates nothing on disk. A sanitised id could collide with a real session's directory.
- An id that fails validation from **either** source is `null`; it does not fall through to the other source.
- **A subagent's hook payload carries the MAIN session's `session_id`** (verified by probe, and the environment variable agrees), so one workflow run is one directory and a subagent's tool calls land in the orchestrating session's log.
- **Do not key anything on `CLAUDE_CODE_CHILD_SESSION`.** It is set in the main session too.

## The files

Session files are gitignored. A final `SessionEnd` keeps the directory for 7 days, marked ended (`ended.json`, `443`), and the app-start sweep deletes it then; a resumable end keeps it too (`159`, `session-end-reasons.md`).

| File | Role | Written by |
| --- | --- | --- |
| `.claude/maestro.json` | **Source of truth** (`version: 3`), committed. Every hook and the renderer read it. Optional hand-set `verify_command` (`170`): `step-gates.md`. | App + skill (byte-identical), or by hand (+ `/maestro-update`) |
| `session.json` | Session state: keys below. | `maestro-set-session-workflow.cjs`, `maestro-inject-agent-context.js`, and the writers named below |
| `log.jsonl` | **Append-only** log: entry kinds below. | `maestro-session-log.js` (PreToolUse), `maestro-subagent-log.js` (SubagentStart/Stop), `maestro-inject-agent-context.js`, `maestro-task-status.cjs handoff-issues` |
| `heartbeat`, `heartbeat.pid` | `141`: claim liveness. `heartbeat`'s **mtime** is the signal (fresh within 3 min = live; zeroed when `claude` exits); `heartbeat.pid` names the one watcher that owns the session. The log is only the fallback heartbeat. See `task-queue` claims. | the detached watcher `maestro-session-heartbeat.js` (SessionStart) spawns |
| `tasks.json` | `{ steps: ["@backend", "human review", ...] }`: the success-path steps that already have a `TaskCreate`. Read-modify-write is safe: only the main orchestrator calls `TaskCreate`. | `maestro-validate-tasks.js` (PostToolUse) |
| `<main checkout>/.claude/logs/channel-write-guard.jsonl` | `202`: per project. One line per file-tool write into a `.claude/channels` path, allowed or denied (`ts`, `path`, `cwd`, `decision`, `reason`, `tool`, `agent`, `session`), to diagnose a denial afterwards. Never removed by `SessionEnd`; gitignored by this repo, not by the installer. | `maestro-channel-write-guard.js`, via `core/channel-write-log.ts` |

`success_path` is derived by `successPathSteps` in `lib/maestro-session.cjs`, never stored in `maestro.json`, only rendered into the orchestrator's `Maestro:HANDOFFS` list (`→` separator, `human review` label).

### `session.json` keys

| Key | Meaning |
| --- | --- |
| `workflow`, `generated_instances`, `run_id` | The active workflow, which is how `maestro-inject-agent-context.js` knows it. `run_id` is per **session** |
| `plan` (`348`) | The success path built in code, with each step's state. `plan.route_target` is the forward edge target. `plan.off_plan_target` (`401`) is an `@<instance>` label a condition edge routed to that has no plan step, named by every next action (or `WAIT:` while it runs) until a report of that agent clears it |
| `settled_runs` (`348`) | `<agent_id>@<run start ms>` → when, for each agent run a hand-back already advanced the plan (`next-action.ts`) |
| `active_task`, `payload_rounds`, `path_deliveries` | `channels.md` |
| `worktree` | `{path, branch, main_root}`: below |
| `meeting`, `meeting_leftovers` | An active team meeting, and the lane files an ended one left unstamped (`meeting-mode.ts`) |
| `resume_deliveries` (`088`) | `agent_id` → `{file, sender, run_id}[]`, lane files a resumed run was handed by path; written by `maestro-resume-target.cjs`, cleared at that run's `SubagentStop` (`agent-resume.md`) |
| `pending_interim` (`160`) | `agent_id` → `{ts, agent, agent_id, moved_on?, seen?, transcript_path?, run_since?, cwd?, scope?}` (`interim-stop.ts`): a workflow agent's interim stop awaiting its verdict; the last four fields serve `handoff-issues`' re-read. Written by the SubagentStop hook; cleared by the agent's next SubagentStart or judged stop. `handoff-issues` promotes a `moved_on`/`seen` one to a `missing` issue, `--final` (`203`) every one. `done` refuses while any remains (`203`). See `handoff-contract.md` |
| `session_name`, `session_name_role`, `session_name_custom`, `session_name_applied` (`113`) | The session's name for cross-session messages: below |

Every `session.json` writer spreads the existing object and removes only keys it owns, so the others survive. `meeting` goes only through `closeMeeting` (`team-meeting.md`).

**Session name.** `session_name` is `maestro-<id8>`, `maestro-mgr-<id8>` or the user's custom title; the role (`worker`/`manager`) is the first entrance's. Only `core/session-name.ts` writes these keys (via `maestro-session-name.js`, `hooks.md`).

- `claim` and the epic CLI record `storedName()` in preference to a passed name. Exception (`185`): `create --manager` and `set-manager` let a passed name win over a stored generated one.
- A custom `session_title` that differs from the stored name replaces it on the next hook; this session's own generated name never does (`185`).
- The CLIs resolve the project from `CLAUDE_PROJECT_DIR`, else `cwd`. When the directory was swept, `SessionStart` re-derives the name from a claim or epic record.

### `log.jsonl` entry kinds

| Kind | Shape | Written at |
| --- | --- | --- |
| plain tool call | `{ts, origin, log}` | PreToolUse |
| `dispatch` | `{ts, origin:"main_session", agent, agent_id, input, offered_skills?, log}` | SubagentStart |
| `handoff` | `{ts, origin, agent_id, status, label, output, interim?, handoff_issue?, loaded_skills?, log}` | SubagentStop **with** an `agent_type`. `interim: true` (`160`) only when a workflow agent's final message had no `HANDOFF:` line, its transcript was readable, and the run holds no real hand-back call; such an entry carries no `handoff_issue`, and `settles_in_log: true` (`169`) says a later `interim_settled` line will settle it; `loaded_skills?` (`425`) is the run's loaded skills, `string[]` or `"unknown"` (`hooks.md`) |
| `transition` | `{ts, origin:"transition", output, log}` | SubagentStop with **no** `agent_type`: not a workflow handoff |
| `channel_delivery` (`036`) | `{ts, origin:"main_session", agent_id, sender, receiver, content, log}` | When a channel payload is delivered (`via` marks the ones not simply inlined, `channels.md`). `agent_id`, not `origin`, names the receiving instance |
| `phase` (`064`) | phase marker | Step 1 / Step 4 gate resolution |
| `session_end` (`159`) | `{ts, origin:"main_session", kind, reason, log}` | `endSessionState`, on a resumable `reason` only and only when the directory exists. `restoreInterruptedDeliveries` needs it |
| `interim_settled` (`169`) | `{ts, origin:"main_session", agent, agent_id, stop_ts, settled_as, label, verdict?, handoff_issue?, log}`; `settled_as` is `missing` or `late_handback` | `handoff-issues`, `next` and `plan-step` (landed hand-backs only, `457`), one per settled marker, after the `session.json` write that drops it. The digest reads it before any inference |

A `dispatch` or `handoff` entry of a team-meeting participant also carries `meeting: true`, which keeps it out of resume targets and the post-mortem timeline (`team-meeting.md`).

The desktop app live-tails `log.jsonl` from its main process, read-only (`window.maestro.log`); the hooks stay append-only and network-free.

## The durable run-metrics file (`080`)

`<project>/.claude/maestro-metrics/metrics.json` is the one per-project record that outlives its sessions. It is **gitignored** (install lists, and `recordRun` writes a `*` `.gitignore` in the directory) and kept in the **main checkout's** `.claude/` even for a worktree session.

- **Recorded** by both SessionEnd hooks (`maestro-session-cleanup.sh`/`.cjs`) via `recordSessionRun` (`run-metrics.ts`), **before** `endSessionState` removes the directory, on every end including a resumable one. One session = one record, keyed by `run_id` (else the session id); an existing id is **replaced**, so a resumed session never double-counts.
- **A full record** holds: workflow, `task` (the bare `active_task` filename), per-agent runs/success/failure/duration/peak `ctx_pct`, skill-node steps that ran, the HANDOFF labels in order, loop-backs (`{from agent, condition label, count}`), human-review stops (`{after agent, outcome}`, inferred from the next dispatched agent: later step = `approved`, same or earlier = `changes_requested`, none = `no_decision`), duration, peak `ctx_pct`, `team_meeting`, and `outcome` (`success` iff the last workflow handoff took the success edge as judged, a late one included, `457`). **No Post-Mortem text and no log `input`/`output` is copied**: the task file's `## Post-Mortem` is the only home for prose.
- **Retention.** The newest N (`maestro.json` `metrics.recent_runs`, default 10) stay in `runs`. Older ones are folded by `foldRun` into `totals.by_workflow` and `totals.by_agent` and dropped, losing the `task` link on purpose. `compact` is idempotent. A run resumed after it was folded is counted again.
- **Concurrency.** Read-modify-write runs under a `mkdir` lock (`maestro-metrics/lock`, stale after 15s) and publishes by temp file + rename.
- **Read by** `maestro-team-meeting.cjs brief`, under "Run metrics across sessions" in `brief.md`.

## Worktree separation (`074`)

Separation, not isolation: session state moves into the worktree, but a host worker's writes are not confined to it, and the main checkout stays writable to it. Probe record: `guard-design`.

`sessionPathsFor` is **not path-only**: it reads the pointer `<main>/.claude/maestro_sessions/<id>/worktree.json` `{path, branch, task, main_root, created_at}` and, if it names an existing directory, resolves into **that worktree's** `.claude/maestro_sessions/<id>/`. Every hook and CLI follows it. A missing, unreadable or dangling pointer falls back to the given `claudeDir`.

- **Queue root vs state root.** Tasks and channels (`maestro-tasks/`, `claims/`, `channels/`) stay in the main checkout; session state and the agents' work move to the worktree.
- **Trigger:** the orchestrator's `worktree <file>` step after a claim, every task run after a claim (`task-queue` claims; a lone run stays in the main checkout only when no worktree can be made). A freeform run gets one from `freeform-check` (`103`): branch `freeform-<id>`, and the pointer carries `freeform: true` with `task` = that branch name.
- **Dependencies (`135`, `311`).** A new worktree has no `node_modules`. `worktree`/`freeform-check` print a `STOP:` notice (`worktree-deps.ts`) naming the install command, picked from the lockfile (no guess when unknown or ambiguous); template Step 2 tells the orchestrator to stop and not dispatch `@test`/`@reviewer`. The user runs it, except under the `GUARDRAILS_PNPM_STORE` opt-in (pnpm only, linked worktree, not docker): the notice then names one sandboxed install for the agent to run once, and a non-zero exit means not installed. `done` refuses while the session worktree lacks dependencies. Details: `task-queue` claims.
- **Cleanup touches two dirs.** `removeSessionState`, `sweepStaleSessions` and `deleteSession` use `sessionDirsFor`, removing both the worktree's and the main checkout's session dir. The worktree and branch are **never** removed automatically: only an explicit `maestro-task-status.cjs merge` (`076`, on the user's request) merges, removes them and deletes the pointer; while the task's worker is still recorded in its epic, `finish-worker` removes them instead (`238`).
- **Before that removal** `restoreSessionsFrom` copies every session dir under the worktree back into the main checkout's, dropping the `worktree` block from `session.json`; otherwise a `/maestro-post-mortem` after Step 8 reads an empty log.
- **SubagentStart** prepends a `Git worktree:` block when `session.json` has `worktree`: work only in that path, shared state at the main checkout's absolute paths, never merge/push/remove. The wording differs for a session started inside its worktree, whose shell is already there (`294`).
- **Started in the worktree (`204`, `294`).** A host worker's hooks write its state in the worktree from the start. `bindStartedInWorktree` (`maestro-task-status.cjs`) then writes both the pointer in main and the `worktree` block, at its first claim when only the log exists there, at any command when `session.json` does. `worktree` afterwards says "already works in". The write guard acts only on the block; it lets the seven shared folders of main through (`MAIN_CHECKOUT_SHARED_DIRS`, the same list as a Docker worker's writable folders).
- **Footprint (`163`, `worktree-footprint.ts`).** Creating the worktree copies in the git-excluded nested `.claude` directories (`provisionExcludedDirs`). `merge` refuses while ignored files exist only in the worktree (`ignoredOnlyInWorktree`) unless `--accept-ignored` is passed; `done` only prints that list.
- **Prepare (`310`).** `worker-worktree` reads the main checkout's local settings and never writes them; each write it makes lands in the worktree through no-follow acts. Sandbox-excluded, and no install. Detail: `task-queue`'s `sub-concepts/task-claims.md`, "Prepare under the sandbox".
- **Trap:** a session that "lost" its log may have a worktree pointer: look in the worktree's `.claude/maestro_sessions/`. After a `merge` the log is back in the main checkout.

## Things that bite

- **Session logs are append-only by design.** A read-modify-write JSON array would lose parallel subagents' entries.
- **Every `session.json` write goes through `updateSessionState` (`451`, `session-state.ts`).** It takes a short lock next to the file (`session.json.lock`, `dir-lock.ts`: only a dead holder's lock is broken, judged by pid on the same host and pid namespace; a live holder keeps it however long it holds; an ownerless lock goes after 3 s, an unjudgeable holder's after 10 minutes; a waiter waits at most 5 s, well below the hook timeouts, then writes nothing), re-reads the file inside it, applies the writer's own change, and renames a temp file unique to that write over it. A state computed earlier (a lane scan, the next-action computation) is written with `writeSessionChange`: only what changed from the writer's `before` is applied to the fresh read (`mergeSettledWrite`), so `handoff-issues` removes only the issues it printed. The lock is never held across git, a log scan or a prompt. Like `writeSession` before it (`213`), it never creates the session folder: a late write fails rather than bring back a deleted session. A write that resolved main's state file before `worktree` moved it follows the new pointer once it holds the lock; the move copies the folder under the source's lock and skips the lock.
- **A swept session's folder is never made again by a late hook (`451`).** The app's sweep (`session-sweep.ts`) writes an empty mark `maestro_sessions/.swept/<id>` before it deletes a folder; `ensureSessionPaths` returns null and makes nothing for a marked id, so a hook firing late (subagent-log, inject-agent-context, `appendSessionLog`, a title write) writes nothing. It fails closed: any entry at the mark's name (a link, a folder) is a mark, and so is anything but a real folder at `.swept`; the marks folder is read and written no-follow, and the sweep removes a non-folder planted as `.swept` and makes the folder again, so a planted entry never stops it. The hook makes the folder with a plain mkdir and checks the mark again after it: a mark the sweep wrote after the first check (the sweep marks before it deletes) makes the hook remove the empty folder it made and return null. A shared lock was not used: the sweep deletes the folder the lock lives in. The session's own explicit acts pass `{ revive: true }` and clear the mark: the SessionStart heartbeat, session-name on SessionStart and a `/maestro` entrance, and the set-session-workflow, claim (`recordActiveTask`) and team-meeting commands. A session whose folder was never made still gets it on any first write. Marks older than 30 days are pruned by the sweep. `startMeeting` and the session-end marker never make the session folder.
- **A `session.json` that is there but does not parse is never an empty session (`451`).** `readSessionStrict` throws `SessionStateUnreadableError`; `stop`, `next`, `plan`, `plan-show`, `plan-step`, `handoff-issues`, `done` and `maestro-set-session-workflow.cjs` exit 1 naming the file, write nothing and mark nothing. Hooks fail open: they block nothing and never overwrite it (`ensureSessionRunId` hands out an unsaved id). No automatic repair: the user fixes or deletes the file. `readSession` (hooks' reads) stays tolerant.
- **"No session id resolves" is silent everywhere, by design (`064`).** The hook writes nothing and exits 0, so a payload without `session_id`, or a script run outside a session with no `CLAUDE_CODE_SESSION_ID`, looks exactly like "Maestro isn't installed": empty log, no task validation, no phase marker. Check `ls .claude/maestro_sessions/` before assuming a hook is unregistered.
- **An unregistered `maestro-session-cleanup` fails silently.** It is the only thing that removes a session's directory at its end, so directories accumulate. If session state looks impossibly old, check that the hook is registered and that its `cwd` arrives.
