# Config and session state on disk

`maestro.json` is one file per project. **Everything ephemeral is one directory per Claude Code
session**, since `064`:

```
<project>/.claude/maestro_sessions/
  .gitignore              <- contains "*", written by ensureSessionsRoot() on first create
  <session_id>/
    log.jsonl             <- was maestro_session.log.jsonl
    session.json          <- was maestro_session.json  { workflow, generated_instances, run_id }
    tasks.json            <- was maestro_session_tasks.json
    heartbeat, heartbeat.pid  <- `141`, claim liveness (see the file table)
```

Before this, all three were one fixed file per project, and two sessions against the same project
corrupted each other **silently**: interleaved logs with either `SessionEnd` deleting the other's,
an active workflow overwritten so the next `SubagentStart` injected the *wrong* workflow's skills,
one `run_id` shared by two runs, and `resumeTarget` able to resume a foreign session's `agent_id`.
A directory rather than `<session_id>.jsonl` because all three files move together — splitting the
log alone would have left the other two defects standing.

The three flat names survive in code **only** as `LEGACY_SESSION_FILES`, deleted by `SessionEnd`
and by uninstall so a project that ran a pre-`064` runtime doesn't keep them forever.

The `.gitignore` containing `*` **is the mechanism, not belt-and-braces** — see
`installing-maestro`'s manifest sub-concept for why the `GITIGNORE_ENTRIES` manifest entry alone
would not have covered a single pre-`064` project.

## Which session am I

`apps/maestro/src/core/session-paths.ts` owns the whole question — resolution, validation, directory
creation and every path shape — which is why the five log writers gained per-session routing with
**no diff at any call site**: `appendSessionLog(claudeDir, entry, payload?)` keeps its exact 3-arg
signature, because the payload it already took for `ctx_pct` also carries the `session_id`. Do not
"simplify" that payload away.

| Source | When |
| --- | --- |
| `payload.session_id` | the caller is a hook with a stdin payload |
| `CLAUDE_CODE_SESSION_ID` | the caller has no stdin at all — the two `!`-injected gate scripts, and the CLIs the orchestrator invokes by path |
| `null` | neither; every caller degrades on its own tabulated terms and still exits 0 |

An id that fails validation from **either** source is `null` rather than falling through to the
other — a caller handed a malformed payload id must not silently write wherever the environment
happens to point.

**A subagent's hook payload carries the MAIN session's `session_id`.** Verified empirically, not
assumed: `PreToolUse` (main), `SubagentStart`, the subagent's own `PreToolUse` and `SubagentStop`
all reported the same id. So **one workflow run is one directory**, and a subagent's own tool calls
land in the orchestrating session's log — which is what `/session-log` already assumes.
`CLAUDE_CODE_SESSION_ID` was set at all four of those probe points and equal to the payload's id
every time, so the fallback agrees with the authoritative source rather than merely existing.

**Do not key anything on `CLAUDE_CODE_CHILD_SESSION`.** It is set in the main session too, so it
separates nothing.

**An id is VALIDATED, never sanitised:** `^[A-Za-z0-9_-]{1,128}$`, and anything else is "no
session". Sanitising a bad id into a legal one could collide with a *real* session's directory,
which is worse than not writing — and the pattern excludes `.`, `/` and `\`, so `..`, a path
separator, an absolute path and the empty string are all rejected before any path is built. Nothing
is created on disk for a rejected id, which is what makes rejecting cost nothing.

## The files

| File | Path | Role | Written by | Lifecycle |
| --- | --- | --- | --- | --- |
| `maestro.json` | `<project>/.claude/maestro.json` | **Source of truth** (`version: 3`). Every hook + the renderer read this. `success_path` is **not** stored here. Optional hand-set `verify_command` (`170`) is what `merge` verifies with; see `step-gates.md`. | App + skill (byte-identical) | Committed; edited via canvas or by hand (+ `/maestro-update`) |
| `session.json` | `<project>/.claude/maestro_sessions/<id>/session.json` | Ephemeral session state: `{ workflow, generated_instances, run_id }` — `run_id` is per **session** since `064`, not per project. Tells `maestro-inject-agent-context.js` which workflow is active. `plan` (`348`): the success path built in code, each step's state; `plan.route_target` the forward edge target, and `plan.off_plan_target` (`401`) an `@<instance>` label a condition edge routed to that has no plan step, named by every next action (or `WAIT:` while it runs) until a report of that agent clears it. `settled_runs` (`348`): `<agent_id>@<run start ms>` → when, for each agent run a hand-back already advanced the plan (`next-action.ts`). | `maestro-set-session-workflow.cjs`, `maestro-inject-agent-context.js` | Ephemeral; **gitignored**; this session's directory deleted at its own `SessionEnd` |
| `log.jsonl` | `<project>/.claude/maestro_sessions/<id>/log.jsonl` | Ephemeral **append-only** log — see entry kinds below. | `maestro-session-log.js` (PreToolUse) + `maestro-subagent-log.js` (SubagentStart/Stop) + `maestro-inject-agent-context.js` (SubagentStart) + `maestro-task-status.cjs handoff-issues` (`interim_settled`, `169`) | Ephemeral; **gitignored**; this session's directory deleted at its own final `SessionEnd` (a resumable one keeps it, `159`) |
| `heartbeat`, `heartbeat.pid` | `<project>/.claude/maestro_sessions/<id>/` | `141`: claim liveness. `heartbeat`'s **mtime** is the signal (fresh within 3 min = live; zeroed when `claude` exits); `heartbeat.pid` names the one watcher process that owns the session. Not the log: since `141` the log is only the fallback heartbeat. See `task-queue` claims. | the detached watcher `maestro-session-heartbeat.js` (SessionStart) spawns | Ephemeral; **gitignored**; removed with the directory |
| `channel-write-guard.jsonl` | `<main checkout>/.claude/logs/channel-write-guard.jsonl` | `202`: project-level, not per session. One line per file-tool write into a `.claude/channels` path, allowed or denied (`ts`, `path`, `cwd`, `decision`, `reason`, `tool`, `agent`, `session`); the record for diagnosing a channel-write denial after the fact. | `maestro-channel-write-guard.js` (PreToolUse), via `core/channel-write-log.ts` | Persists across sessions; **gitignored** in this repo's `.gitignore` (`**/.claude/logs/`), not by the installer; never removed by `SessionEnd` |
| `tasks.json` | `<project>/.claude/maestro_sessions/<id>/tasks.json` | Ephemeral task-coverage tracker: `{ steps: ["@backend", "human review", ...] }`. Records which success-path steps already have a `TaskCreate` in this session. Read-modify-write is safe (only the main orchestrator calls `TaskCreate`, no parallel race). | `maestro-validate-tasks.js` (PostToolUse) | Ephemeral; **gitignored**; this session's directory deleted at its own final `SessionEnd` (a resumable one keeps it, `159`) |

`success_path` is derived by `successPathSteps` in `lib/maestro-session.cjs` — never persisted in
`maestro.json`, only rendered into the orchestrator's `Maestro:HANDOFFS` list (`→` separator,
`human review` label).

### `log.jsonl` entry kinds

| Kind | Shape | Written at |
| --- | --- | --- |
| plain tool call | `{ts, origin, log}` | PreToolUse |
| `kind:"dispatch"` | `{ts, origin:"main_session", agent, agent_id, input, offered_skills?, log}` | SubagentStart |
| `kind:"handoff"` | `{ts, origin, agent_id, status, label, output, interim?, handoff_issue?, log}` | SubagentStop **with** an `agent_type`. `interim: true` (`160`) is set only when a workflow agent's final message had no `HANDOFF:` line, its transcript was readable, and no real hand-back call is in the run; absent otherwise. Such an entry carries no `handoff_issue` (see `handoff-contract.md`). From `169` it also carries `settles_in_log: true`, which says a later `interim_settled` line will settle it. |
| `kind:"transition"` | `{ts, origin:"transition", output, log}` | SubagentStop with **no** `agent_type` — a boundary that isn't a workflow handoff at all, kept neutral instead of masquerading as an `unknown` handoff |
| `kind:"channel_delivery"` (`036`) | `{ts, origin:"main_session", agent_id, sender, receiver, content, log}` | SubagentStart, by `maestro-inject-agent-context.js` itself the same moment it inlines a channel payload, so the log has a durable record of the delivery |
| `kind:"phase"` (`064`) | phase marker from the two `!`-injected gate scripts | Step 1 / Step 4 gate resolution |
| `kind:"session_end"` (`159`) | `{ts, origin:"main_session", kind, reason, log}` | SessionEnd, by `endSessionState` on a resumable `reason` only, and only when the directory exists. Its presence is what lets `restoreInterruptedDeliveries` restore anything. See `session-end-reasons.md`. |
| `kind:"interim_settled"` (`169`) | `{ts, origin:"main_session", agent, agent_id, stop_ts, settled_as, label, handoff_issue?, log}`; `settled_as` is `missing` or `late_handback` | `handoff-issues`, one per settled interim marker, after the `session.json` write that drops the marker. The digest reads it before any inference; see `handoff-contract.md`. |

A `dispatch` or `handoff` entry for a team-meeting participant also carries `meeting: true`, which
keeps it out of resume targets and the post-mortem timeline (see `team-meeting.md`).

`session.json` may also carry `meeting` (an active team meeting) and `meeting_leftovers` (lane files
an ended meeting left unstamped), both from `meeting-mode.ts`, and `resume_deliveries`
(`agent_id` → `{file, sender, run_id}[]`, lane files a resumed run was handed by path — written by
`maestro-resume-target.cjs`, cleared at that run's `SubagentStop`, `088`, see `agent-resume.md`).
Since `160` it carries `pending_interim` (`agent_id` → `{ts, agent, agent_id, moved_on?, seen?, transcript_path?, run_since?, cwd?, scope?}`, `interim-stop.ts`): a
workflow agent's interim stop awaiting its verdict (the last four are kept for `handoff-issues`' re-read). The SubagentStop hook writes it, the agent's next
SubagentStart or a judged stop of that agent clears it, and `maestro-task-status.cjs handoff-issues`
promotes a `moved_on`/`seen` one to a `missing` issue (`handoff-issues --final`, `203`, promotes every one), and each settled marker gets an `interim_settled` log line (`169`; see `handoff-contract.md`). `done` refuses while any marker remains (`203`).
Since `113` it also carries the session's name for cross-session messages: `session_name`
(`maestro-<id8>`, `maestro-mgr-<id8>`, or the user's custom title), `session_name_role`
(`worker`/`manager`, the first entrance), `session_name_custom` and `session_name_applied`. Only
`core/session-name.ts` writes them (via `maestro-session-name.js`, see `hooks.md`); `storedName()`
is what `claim` and the epic CLI record in preference to a passed name. Exception (`185`):
`create --manager` and `set-manager` let a passed name win over a stored generated one. A custom
`session_title` that differs from the stored name replaces it on the next hook; this session's own
generated name never does (`185`). The CLIs resolve the project from `CLAUDE_PROJECT_DIR`, else `cwd`.
When the directory was swept, `SessionStart` re-derives the name from a claim or epic record. Every `session.json` writer spreads
the existing object; `maestro-set-session-workflow.cjs` is the only one that removes a key, ending
the meeting through `closeMeeting`.

On a `channel_delivery`, `origin` is `"main_session"` too, not the receiver — the desktop app's
`/session-log` (`037`) correlates it back to the receiving instance by `agent_id`, the same key a
`dispatch` entry's `input` uses.

The desktop app **live-tails** `log.jsonl` from its main process and pushes lines to the renderer
over `window.maestro.log` — the hooks stay append-only and network-free, and the tail is read-only
and entirely separate from the write path.

A fifth piece of session state since `036` is `.claude/channels/` — see `channels.md`.

## The durable run-metrics file (`080`)

Everything above dies with its session. `<project>/.claude/maestro-metrics/metrics.json` is the one
per-project record that outlives them: **gitignored** (`**/.claude/maestro-metrics/` in the install
lists, and `recordRun` writes a `*` `.gitignore` into the directory itself for projects installed
before it existed), kept in the **main checkout's** `.claude/` even when a session runs in a worktree.

- **Recorded** by both SessionEnd hooks (`maestro-session-cleanup.sh`/`.cjs`) via `recordSessionRun`
  in `run-metrics.ts` (exported through `lib/maestro-session.cjs`), called **before**
  `endSessionState` removes the session directory, on every end including a resumable one. One
  session = one run record, built from `log.jsonl` + `session.json`. Records are keyed by
  `session.run_id` (else the session id) and an existing id is **replaced**, so a resumed session
  never double-counts.
- **A full record** holds: workflow, `task` (the bare `active_task` filename, nothing else about it),
  per-agent runs/success/failure/duration/peak `ctx_pct`, skill-node steps that ran, the HANDOFF
  labels in order, loop-backs (`{from agent, condition label, count}`), human-review stops
  (`{after agent, outcome}` — outcome inferred from which agent was dispatched next: later step =
  `approved`, same or earlier = `changes_requested`, none = `no_decision`), duration, peak
  `ctx_pct`, `team_meeting`, and `outcome` (`success` iff the last workflow handoff was `success`).
  **No Post-Mortem text and no log `input`/`output` is copied**; the task file's `## Post-Mortem`
  section stays the only home for prose.
- **Retention.** The newest N records (`maestro.json` `metrics.recent_runs`, default 10, read by
  `recentRunsLimit`) stay in `runs`. Older ones are folded by `foldRun` into `totals.by_workflow` and
  `totals.by_agent` (run count, success/failure, loop-back and human-review counts and per-run rates,
  duration and ctx sums with derived averages, first/last seen) and dropped, so the file is bounded by
  the number of workflows and agents. Folding loses the `task` link on purpose. `compact` only moves
  the overflow, so it is idempotent. A run resumed after it was already folded is counted again.
- **Concurrency.** Read-modify-write runs under a `mkdir` lock (`maestro-metrics/lock`, stale after
  15s) and publishes by temp file + rename.
- **Read by** the team-meeting evidence digest: `maestro-team-meeting.cjs brief` puts the recent runs
  (detail) and the totals (trends) under "Run metrics across sessions" in `brief.md`.

## Worktree separation (`074`)

Separation, not isolation: session state moves into the worktree, but a host worker's writes are not confined to it, and the main checkout stays writable to it. Probe record: `guard-design`.

`sessionPathsFor` is **no longer purely path-only**: it reads one small pointer,
`<main>/.claude/maestro_sessions/<id>/worktree.json` `{path, branch, task, main_root, created_at}`,
and if it names an existing directory, resolves into **that worktree's**
`.claude/maestro_sessions/<id>/`. Every hook and CLI follows it with no call-site change. A missing,
unreadable or dangling pointer falls back to the given `claudeDir`.

- **Queue root vs state root.** Tasks and channels (`maestro-tasks/`, `claims/`, `channels/`) stay in
  the main checkout; session state and the agents' work move to the worktree. `session.json` gains
  an optional `worktree: {path, branch, main_root}`.
- **Trigger:** the orchestrator's `worktree <file>` step after a claim, only when another *live*
  session holds a claim (see `task-queue` claims). A freeform run (no task file) gets the same
  isolation from `freeform-check` (`103`): branch `freeform-<id>`, and the pointer carries
  `freeform: true` with `task` = that branch name.
- **Dependencies (`135`, `311`).** A new worktree has no `node_modules`. `worktree`/`freeform-check`
  print a `STOP:` notice (from `worktree-deps.ts`) naming the install command, picked from the lockfile
  (no guess when unknown or ambiguous); template Step 2 tells the orchestrator to stop and not dispatch
  `@test`/`@reviewer`. The user runs that command, except under the `GUARDRAILS_PNPM_STORE` opt-in
  (pnpm only, linked worktree, not docker): the notice then names one sandboxed pnpm install for the
  agent to run once, and a non-zero exit means not installed. `done` refuses while the session worktree
  still lacks dependencies. Details: `task-queue` claims.
- **Cleanup touches two dirs.** `removeSessionState`, `sweepStaleSessions` and `deleteSession` use
  `sessionDirsFor`, removing both the worktree's and the main checkout's session dir. The worktree
  and branch themselves are **never** removed automatically; only an explicit
  `maestro-task-status.cjs merge` (`076`, run when the user asks after template Step 4's offer)
  merges and removes them (`238`: not while the task's worker is still recorded in its epic: `finish-worker` removes them then), and deletes the session's `worktree.json` pointer. Before the removal,
  `restoreSessionsFrom` copies every session dir under the worktree's `.claude/maestro_sessions/`
  back into the main checkout's, dropping the `worktree` block from `session.json`. Without it,
  removing the worktree deleted `log.jsonl` before SessionEnd, and a `/maestro-post-mortem` after
  Step 8 read an empty log.
- **SubagentStart** (`maestro-inject-agent-context`) prepends a `Git worktree:` block when
  `session.json` has `worktree`: work only in that path, shared state at the main checkout's
  absolute paths, never merge/push/remove. The wording differs for a session started inside its
  worktree, whose shell is already there (`294`).
- **Started in the worktree (`204`, `294`).** A host worker's hooks write its state in the worktree from
  the start. `bindStartedInWorktree` (`maestro-task-status.cjs`) then writes both the pointer in main and
  the `worktree` block, at its first claim when only the log exists there, at any command when
  `session.json` does. `worktree` afterwards says "already works in". The write guard acts only on the
  block; it lets the seven shared folders of main through (`MAIN_CHECKOUT_SHARED_DIRS`, the same list as
  a Docker worker's writable folders).
- **Footprint (`163`, `worktree-footprint.ts`).** Creating the worktree copies in the git-excluded nested
  `.claude` directories (`provisionExcludedDirs`). `merge` refuses while ignored files exist only in the
  worktree (`ignoredOnlyInWorktree`) unless `--accept-ignored` is passed; `done` only prints that list.
- **Prepare (`310`).** `worker-worktree` reads the main checkout's local settings and never writes them; each write it makes lands in the worktree through no-follow acts. Sandbox-excluded, and no install. Detail: `task-queue`'s `sub-concepts/task-claims.md`, "Prepare under the sandbox".
- Trap: a session that "lost" its log may have a worktree pointer — look in the worktree's
  `.claude/maestro_sessions/`, not just the main checkout's. After a `merge` the log is back in
  the main checkout.

## Things that bite

- **Session logs are append-only by design.** Don't switch a session's `log.jsonl` back to a
  read-modify-write JSON array — parallel subagents would lose entries.
- **`writeSession` does not use `writeAtomic` (`213`).** It does its own temp file and rename on purpose:
  `writeAtomic` creates a missing folder, and a late write must fail, not bring back a deleted session's folder.
- **"No session id resolves" is silent everywhere, by design (`064`).** A hook that cannot say which
  session it is writes nothing and exits 0 rather than falling back to a shared path — so a missing
  `session_id` in a payload, or a script run outside a Claude Code session with no
  `CLAUDE_CODE_SESSION_ID`, looks exactly like "Maestro isn't installed": an empty log, no task
  validation, no phase marker. Check `ls .claude/maestro_sessions/` before assuming a hook is
  unregistered.
- **Deleting `maestro-session-cleanup` deletes nothing loudly.** It is the only thing that removes a
  session's directory, and nothing in it is load-bearing for the _next_ session — which now gets its
  own directory anyway, so the leak is unbounded accumulation rather than wrong state. Nothing
  errors. If session state starts looking impossibly old, check that this hook is registered and
  that its `cwd` is arriving.
