# Epic: manager-worker-messaging

## Goal

A worker's report reaches its epic manager promptly, even when the manager is idle, without a user-started loop or text typed into the manager's input; manager-to-worker messages stay reliable

## Scope

Depends on epics: none (builds on containerized-workers' inbox, `watch` and herdr pane messaging, all merged).

Covers:
- How a worker's report (`maestro-epic.cjs report`, `approval-request`, `note`) wakes the manager session, for Docker and host workers.
- Retiring the manager's background `watch` / Monitor arming and its re-arm rules, and the user-started inbox-ping loop, once a replacement is proven.
- Whether host workers keep `SendMessage` as a second report path or use the inbox only.
- Manager-to-worker delivery (`herdr pane run "[manager message] ..."`): kept as is unless the work shows a problem, including text landing in a pane while the user types.
- Opening a closed manager: when a manager sends a cross-epic note that needs an answer and the receiving epic's manager is not running, the sender can open it (resumed session, new herdr tab), governed by a `maestro.json` setting.

Out of scope: the approval rules (approvals still come only from the user's recorded answers or the manager's `approve` record); container isolation (no herdr socket, host port or new mount in the container).

Expansion: deferred — the user wants more thinking first (2026-12-05). The design below is a starting point, not a decision; run its unverified checks before expanding into tasks.

## Background (from containerized-workers, 2026-12-04/05)

- Background Bash `watch` and Monitor notifications reached the manager up to an hour late (delayed, not lost) on tasks 231 and 233; the user's "you got a message" was the only timely signal.
- Workaround in use: `/tmp/claude-501/inbox-ping.sh <slug> <manager pane>`, started by the user in a separate herdr tab, re-runs `watch` and types `[epic inbox] rNNN arrived ... not the user` into the manager's pane. It worked at once on 233, but needs the user to start it, arrives as typed text and can collide with the user's typing. The manager cannot start it itself: the auto-mode classifier denied typing into its own pane as undermining oversight.
- Workers receive manager messages reliably: `herdr pane run` types into their pane and starts a turn.

## Candidate design (design agent report, 2026-12-05, not adopted)

- A small stdio MCP server in the maestro plugin (`plugins/maestro/.mcp.json`), declaring the `claude/channel` capability like design-studio's channel. The manager calls one tool (e.g. `watch_epic(slug)`) when opening an epic; the server polls the inbox every ~5 s (reusing `newInboxAnnouncements()` in `apps/maestro/src/core/epics.ts`) and emits a channel event per new unacknowledged entry. The event carries only ids and the file path, never report text, and never declares the permission-relay capability.
- Cost: the manager must start with `claude --dangerously-load-development-channels plugin:maestro@<marketplace>` and confirm a dialog each launch; Team/Enterprise orgs need `channelsEnabled`.
- Main risk: a session started without the flag drops events silently. Mitigations: the tool's result also lists what is waiting; the manager skill checks the startup notice; optionally a Stop hook refuses to end a turn with unacknowledged entries.
- Fallback if channels are blocked: a background `asyncRewake` Stop hook running `watch --once` (one-shot, has a timeout, needs a per-session lock).
- Rejected: Monitor/background `watch`, the relay loop, the manager typing into its own pane, a herdr socket in the container, a webhook the container posts to, SendMessage for containers, FileChanged / Notification hooks, scheduled polling, Remote Control.

## Doorbell timing test (2026-12-05) — result

Test channel (`server:doorbell`, a throwaway HOME, Claude Code 2.1.337, auto mode) in a session idle after one prompt at 19:04:26 UTC:

| Ring | Idle for | Sent | Reply | Delay |
|---|---|---|---|---|
| 1 | 34.6 min | 19:39:05.754 | 19:39:07.544 | 1.8 s |
| 2 | 64.6 min | 20:09:05.767 | 20:09:07.356 | 1.6 s |

- Check 1 **passed**: a long-idle session is woken within 2 s; the event arrives as its own turn (`origin: channel`, `isMeta`).
- Check 3 **answered: no**. The initialize request is the same with or without the channel flag, so the manager skill must detect a missing flag itself.
- Check 2 (draft survival): not observed from the transcript; still open.
- Checks 4 (two flag entries) and 5 (tool prompt in auto mode): left to task 246's design.

## First real use (2026-12-05, after 246 merged)

- `claude --dangerously-load-development-channels plugin:maestro@maestro` in the user's own login printed: "blocked by org policy (plugin:maestro@maestro). Inbound messages will be silently dropped. Have an administrator set channelsEnabled: true in managed settings to enable."
- So the doorbell is off for the user's account until an org admin sets `channelsEnabled: true`. The timing test passed under a different login (the worker token in a throwaway HOME).
- Checked the same day: the user's login with `server:doorbell` is blocked the same way, so the policy follows the login, not the entry kind. The worker-token login in a throwaway HOME was not subject to it (why exactly is unverified). Using that login for the manager is not an option: it would bypass an org policy.
- The `watch` fallback stays the only wake-up path meanwhile; 247 cannot retire it.

## The doorbell works (2026-12-12, after 296 merged)

On the user's personal computer, Claude Code 2.1.346, no `watch` running. Both reports were written on the host into this epic's inbox:

| Manager session | Report | Written | Event logged | Turn started |
|---|---|---|---|---|
| Resumed (check 1) | r031 | 19:16:55Z | 19:16:56.9Z | 19:16:57.3Z |
| Fresh (check 2) | r033 | 19:26:48.6Z | 19:26:48.9Z | 19:26:49.3Z |

- Neither debug log has a `Connection error`. r032 is not evidence: it was written before the fresh session called `watch_epic`.
- Not covered: a report written by a Docker worker (same inbox file, not exercised), and check 1's plugin ran from the checkout, not from the installed cache.
- 2026-12-12, live check asked for in r035 (`maestro-mgr-f76ef424`, flag ON): test event `t-10ab067f` from `watch_epic` reached the manager, so no `watch` was armed. It arrived while the turn was still running, so this run shows delivery, not that a test event starts an idle manager's turn; the 30-second timer was not needed. Later the same session, with no `watch` running, task 280's report r036 (written 2026-12-13T03:07:05Z) arrived as a `kind="report"` event that started the idle manager's turn; the manager read it at 03:07:10Z. So a real report wakes an idle manager on plugin 0.16.61 (a host worker; a Docker worker's report is still unseen).
- Not tested: a session blocked by an organization, which this computer cannot reproduce. Claude Code's notice says its messages are "silently dropped". 247 does not rely on it: only a received test event counts as a working doorbell.

## Checks for 249 (2026-12-06)

Both run by reading the installed Claude Code 2.1.337 binary and the worker's own `~/.claude` files; no login was exercised (a probe of the user's policy needs the user's login, so it was not attempted).

- **(a) Can the app read the channels policy? No, not reliably.** Claude Code decides the block from the `policySettings` source (managed settings) and the account type: a claude.ai Team or Enterprise login is blocked unless `channelsEnabled` is `true` there (no managed settings at all also blocks); a Console login is blocked only when managed settings exist without it. `~/.claude/policy-limits.json` is not the source: its format is `restrictions.<name>.allowed` plus `defaults`, and it has no channels key. The managed settings may be cached in `~/.claude/remote-settings.json` (empty in the worker's home) or come from a file or MDM, and the account type sits in `~/.claude.json`, which Maestro does not read. Decision: the app does not guess. A manager that sees "blocked by org policy" runs `maestro-epic.cjs channel-blocked <slug> --from <name>`, which writes `.claude/maestro_channels_blocked.json` (gitignored); the `/maestro` page warns from that record while the setting is on. `--clear` removes it.
- **(b) Can the start dialog be skipped or pre-accepted? No.** The dialog (DevChannelsDialog) is shown at every start with `--dangerously-load-development-channels`; its accept is not stored anywhere and no setting or flag skips it. It is skipped only when channels are off for the session, the provider is not first party, or the policy already blocks channels (then no dialog, only the "blocked" notice). So a manager Maestro opens in a herdr tab waits at the dialog until the user confirms it; the page and `open-manager` say so.
- The flag takes a list, so it always goes last on the command line.

## Merge plan

Base branch: the default branch (`origin/HEAD`). Each task bumps the plugin version (patch) in its own branch; a later task rebases onto the merged one and bumps again from there (amended 2026-12-05 at 245's review: the tasks merge strictly in order, so the bumps never collide).

| Order | Task | Base | Shared surfaces |
|---|---|---|---|
| 1 | 245 reply + open closed managers | default branch | manager SKILL.md, `epics.ts`, generated libs + mirrors, plugin version |
| 2 | 246 doorbell (also waits for the test result) | default branch, after 245 merged | manager SKILL.md, generated libs + mirrors, plugin version |
| 3 | 248 manager closes workers itself (sandbox write + `!` fallback) | default branch | installer (both implementations), manager SKILL.md, generated libs + mirrors, plugin version |
| 4 | 249 channels setting on `/maestro` + blocked-policy warning | default branch, rebases after 248 | config slice, `/maestro` page, `epics.ts` launch, manager SKILL.md, generated libs + mirrors, plugin version |
| 5 | 250 covered worker asks the manager its clarifying questions | default branch, rebases after 249 | `epics.ts` + plugin entries, AskUserQuestion hook + settings, orchestrator template + rendered skill, manager SKILL.md, generated libs + mirrors, plugin version |
| 6 | 251 auto-start ready tasks + max parallel workers setting | default branch, rebases after 250 | config slice + `/maestro` page (shared with 249), `ready` cap, manager SKILL.md, generated libs + mirrors, plugin version |
| 7 | 252 post-mortems recorded without asking, reviewed on request | default branch (224, 238 and 251 merged) | `epics.ts` + plugin entries, orchestrator template, post-mortem + manager SKILL.md, generated libs + mirrors, plugin version |
| 8 | 280 manager closes a finished Docker worker's herdr tab itself (the only task left, 2026-12-12; everything else here is merged) | default branch (252 and 247 merged). Parallel with host-workers' 291: first ready merges first, the later one rebases and takes the next patch version | manager SKILL.md (post-merge section; 291 edits this file too), maybe `epics.ts` + plugin entries, generated libs + mirrors, plugin version |
| any | 296 doorbell events are valid JSON-RPC | default branch; parallel OK with 252, 278 and 288: first ready merges first, the later one rebases and takes the next patch version | `maestro-epic-channel.cjs` (278 too), doorbell tests, plugin version |
| 9 | 247 retire watch (released 2026-12-12: 296 merged, both live checks recorded above) | default branch, after 296, 252 and 280 | manager SKILL.md, `epics.ts`, generated libs + mirrors, plugin version |

## Unverified, check before expanding

1. A channel event wakes a long-idle manager promptly (cheapest: a session with the design-studio channel, idle 30+ minutes, then Make real; time the response).
2. A half-typed draft survives an injected channel event.
3. Whether the server can tell it was registered as a channel (to catch the silent drop).
4. The development-channels flag accepts two plugin entries (maestro and design-studio).
5. The watch tool runs without a prompt in auto mode, or needs an installer-written allow rule.
6. For the fallback only: the asyncRewake timeout ceiling and its delivery speed.

## Decisions

- 2026-12-05: split out of containerized-workers' post-mortem as its own epic at the user's request; deferred for more thinking. The inbox-ping loop remains the workaround meanwhile.
- 2026-12-05: priority is a fully autonomous Maestro **running locally** (the user keeps the machine on). Cloud workers and cloud managers are out of scope for this epic; the user values the current control over workers and managers.
- 2026-12-05: the manager stays a host session, never containerized: it needs herdr, the Docker daemon, host git and the approval records, and gains little from isolation.
- 2026-12-05: rejected the Redis + WebSocket + Agent SDK design (`claude-code-multi-manager-architecture.md`): it drops the approval gates (`bypassPermissions`), needs a host port reachable from the container, and replaces the session-based manager. Ideas kept for a possible later cloud epic: worker-initiated outbound connection, one spawn/stop provider interface.
- 2026-12-05: direction (not yet adopted, pending the checks below): the inbox stays the source of truth; a manager-side channel ("doorbell") is the single wake-up for every worker kind; host workers keep `SendMessage` as a second path until the channel is proven.
- 2026-12-05: closed managers get opened on demand. Only a note that needs an answer triggers it (FYI notes wait in the inbox). Setting `ask | auto | never` in `maestro.json`, default `ask` (the sender asks the user: Yes / Yes, always for that epic / No). The opened manager resumes normally and handles everything waiting, not just the note: opening on demand should keep that backlog small.
- 2026-12-05: a note asks for an answer with a `--needs-reply` flag on `maestro-epic.cjs note`, set by the sending manager; only such a note can open a closed manager. Plain notes never do.
- 2026-12-05: "Yes, always for that epic" is stored in `maestro.json` as `open_closed_managers_always: [<slug>, ...]`, beside `open_closed_managers: "ask" | "auto" | "never"`. Both are editable on the project's `/maestro` page in the desktop app (the mode and the per-epic list, including removing an epic from it).
- 2026-12-05: an opened manager **resumes** its recorded session (the epic starts recording the manager's session id); a fresh `/maestro-manager <slug>` session only when no id is recorded.
- 2026-12-05: expanded into 245 (reply + open, starts now), 246 (doorbell, waits for the timing test) and 247 (retire watch, waits for real use).
- 2026-12-05: the org blocks channels for the user's login (`channelsEnabled`), so the watch stays meanwhile. 247 now retires the watch only where the doorbell really delivers (a test event, not the flag). Added 248 (the manager closes finished workers itself) and 249 (a `/maestro` setting that starts managers with the channel flag and warns when the org blocks channels).
- 2026-12-05: the user wants to stay out of the loop with Docker workers except for the escalation cases. Added 250: a worker under `manager_approval` asks its manager (not the user) every non-approval question; the manager escalates only the listed reasons or what the epic does not settle; a hook enforces it. No new setting.
- 2026-12-06: gap review with the user. Not changed: plugin skills still count as a config change for escalation; the host merge still cannot write `.claude/scripts/lib` (both protections stay). Worktree removal added to 248; unroutable HANDOFF and `blocked` stops added to 250. New: 251 (auto-start ready tasks, `max_parallel_workers`), 252 (post-mortems recorded by every worker and the manager without asking; the user reviews the epic's unreviewed items on request, grouped, prioritized, with recommendations; the manager closes a Docker worker itself). Note n020 to containerized-workers: drop 238's point 3 (replaced by 252) and evaluate a read-only main checkout for Docker workers (stray scribe writes in 245 and 246).
- 2026-12-06: the user asked to start only the 2 tasks least likely to conflict: 248 and 251 (installer vs config + `ready` cap; they share only the manager skill, in different sections, and the plugin version). Merge order is now 248, 251, 249, 250, 252, 247: whichever of 248/251 finishes second rebases onto the first and bumps again; 249 and 250 start after them.
- 2026-12-11: epic resumed by a new manager session. 245, 246, 248, 249, 250 and 251 are merged. Merge plan refreshed: 252, then 280 (split out of 252); 247 stays parked although `ready` lists it, because the org still blocks channels as far as this epic records.
- 2026-12-11: 252 runs beside containerized-workers 288 (note n004; shared: manager SKILL.md, orchestrator template, `epics.ts`, generated libs + mirrors, plugin version). Whichever is ready first merges first; the other is rebased on the host, rebuilds the libs, takes the next patch version, reruns the full suite, and its new commit needs its own approval. Tell maestro-mgr-4b10fd26's epic before merging 252.
- 2026-12-11: a manager's `watch` under Monitor leaves an empty `.git/config.lock` while it runs (a sandbox placeholder; seen in this session and in containerized-workers', gone within seconds of stopping the watch). Meanwhile a worker's `worktree` step and the host `merge`, `mark-merged` and `sync` can refuse. Until it is fixed: stop your own watch before such a step, re-arm it after, never delete the file. One more reason to retire the watch (247).
- 2026-12-11 (user): the `.git/config.lock` fix belongs to containerized-workers; no task for it in this epic.
- 2026-12-11 (note n005, from the user via containerized-workers): correction to **First real use**: the "blocked by org policy" line came from the user's WORK computer. On this PERSONAL computer no such line appears, yet a manager started with the flag showed `Channel: ON` and received no event; only the watch delivered. Suspected, unproven cause: the doorbell server accepts any MCP protocol version offered, and a server that negotiates 2026-07-28 is not registered as a channel. Draft ticket: `.claude/epics/containerized-workers/draft-channel-protocol-version.md`, after 288; the user has not agreed to start it. 247 stays parked, on this cause rather than on an administrator.
- 2026-12-11 (user): 252's worker is stopped and stays stopped for now. Its uncommitted work is in `../maestro-task-252` and its conversation is kept; `ready` prints the resume command.
- 2026-12-11 (user): write the doorbell ticket (draft from n005), blocked by 288, make 247 wait for it, and ask before starting it. **NOT WRITTEN YET**: the session hit its usage limit before the automatic plan review (Gate 2 of to-maestro-tasks), which must run before the write. Findings to carry into it:
  - Confirmed in code: `maestro-epic-channel.cjs` echoes any `protocolVersion` offered in `initialize`; methods it does not know get "Method not found" (-32601).
  - Claude Code docs (mcp.md, "Push messages with channels"): a channel server that negotiates 2026-07-28 is not registered as a channel; stdio servers are asked for that revision by default; a server that does not support it connects on the earlier handshake and registers as before; `MCP_PROTOCOL_NEGOTIATION=legacy` keeps every server on the earlier handshake.
  - Unverified: which request carries that question. If it is `initialize`, the echo is the likely cause. If it is a separate request, our -32601 already declines it and the cause is elsewhere.
  - So test before coding, on the user's computer: start a manager with the channel flag and `MCP_PROTOCOL_NEGOTIATION=legacy`, then send it a test note. An event arriving points to the negotiation; none arriving means the draft's cause is wrong.
  - 278 edits the same server's `initialize` reply: settle the merge order in the ticket.
- 2026-12-12: **doorbell cause found: our event is malformed.** `notificationFor()` in `maestro-epic-channel.cjs` builds the event without `"jsonrpc": "2.0"` (the replies have it), so Claude Code rejects it. This replaces the suspected cause in the two entries above as the ticket's main fix.
  - Resumed manager session, flag on, `MCP_PROTOCOL_NEGOTIATION=legacy`: note n006 landed while the server was watching; no event arrived.
  - Fresh session on Claude Code 2.1.346, same settings, with a debug log: negotiated 2025-11-25, "Channel notifications registered", `watch_epic` completed, then 22 ms later "Connection error ... expected \"2.0\" ... path jsonrpc". So neither resuming nor the protocol version caused this failure.
  - The tests missed it: both `epic-doorbell-246*.test.ts` files select events by `method` and never mention the envelope's `jsonrpc` on received messages (checked in `-246.test.ts`). The ticket needs a check that every line the server writes is a valid JSON-RPC 2.0 message.
  - The version echo is not a problem: a second fresh session with `MCP_PROTOCOL_NEGOTIATION=auto` also negotiated 2025-11-25 and registered the channel. Still untested: whether a resumed session receives events once the envelope is fixed (296's live check covers it).
- 2026-12-12 (user): the ticket is written as **296**, after a plan review (4 findings, all accepted), and no longer waits for 288, because it does not touch the manager skill. This replaces the "NOT WRITTEN YET" entry. Ask the user before starting it. 247 is now blocked by 296 and its parked note is corrected.
- 2026-12-12: `.claude/maestro_channels_blocked.json` (filed for containerized-workers) is a false record caused by this bug. Clear it only once an event has really arrived.
- 2026-12-12 (user): 288 is merged (main d0de559e), 252's old session is confirmed stopped, and 252 is resumed. Its Manager direction now says: finish on the current base with targeted tests, commit, then take main in during 288's merge turn, where the worker itself takes the next patch version (0.16.55) and runs the one full suite. This replaces the 2026-12-11 "rebased on the host" rule for 252. Known limit of 288: a `git merge` of main by the worker is refused in its merge turn, so it rebases. 296 waits for the user's call, recommended after 252 merges.
- 2026-12-12 (user): for 252, only the tests it adds or updates run during the work; it may rebase on main itself right after its commit; the full `just verify` runs once, before the merge, when the ticket is complete and rebased. The ticket's Manager direction says so.
- 2026-12-12: **252 merged** by the user as 0c6c3a87 (task commit ff8712ca, version 0.16.55), by hand, because main had moved in a rule file (f68eb1c5) and the user chose to skip another full run. **No full suite has finished on 252 or on the merged main**: the one run was still going when the worker was closed. 56 targeted tests (252's own and parity) passed on the rebased tree. No post-mortem items were recorded for 252; its conversation and worktree are kept until `finish-worker`.
- 2026-12-12: **296 done** (cd57465c, plugin 0.16.56). Full-suite evidence is indirect: 297's report says its full verify passed on 5437d267, which contains 296. **247 stays held**, although the tracker shows it ready, until a new entry wakes an idle manager session on the installed plugin, both fresh and resumed (r030). The channel-blocked record is cleared only after that, on the user's word.
- 2026-12-12: **doorbell check 1 passed** (resumed manager session, plugin loaded from the checkout): r031 written 19:16:55Z, event logged 19:16:56Z, and it started an idle manager's turn with no fallback watch running. The fresh-session check is still to do.
- 2026-12-12: **doorbell check 2 passed** (fresh session, r033; see **The doorbell works**). 247 is released, and the user started it in `../maestro-task-247` without a claim. The false channel-blocked record is cleared.
- 2026-12-12 (247): **host workers keep `SendMessage` as a second path**; the inbox file is the delivery. Why: the doorbell has woken a manager only a few times, on one computer; the work computer's organization blocks it; and a worker cannot tell whether its manager's doorbell works. The cost is at most one duplicate wake per report.
- 2026-12-12 (280, review m008, on-track): `close-worker` does not confirm that the Docker container stopped after its pane closes; accepted for this ticket, because the work is already merged and its post-mortem recorded by then. **Check it on the first real use:** after the close, is the worker's container gone before `finish-worker` runs? If it keeps running, write a follow-up ticket.
- 2026-12-12 (247): **the delivery check is a test event, not 249's signal alone.** That signal (the launch flag plus a filed `channel-blocked` record) can report ON for a session that receives nothing: 296's bug did exactly that. So each `watch_epic` call sends a `kind="test"` event with its own id, and only its arrival proves the doorbell. A session it does not reach arms `watch`. A silent doorbell alone is no longer filed as an organization block.
