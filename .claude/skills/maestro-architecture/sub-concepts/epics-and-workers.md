# Epics, managers and workers in a session (`084`)

What changes inside a session whose task belongs to an epic, plus the rules no other skill holds.
Owners of the rest:

| Topic | Where |
| --- | --- |
| Inbox, reports, notes, `ready`, auto-spawn, dependencies, resume, worker questions (`250`), stale container view, end scope | `task-queue`'s `sub-concepts/epics.md` |
| Merges, merge turn, landing gate, landing clean-up | `task-queue`'s `sub-concepts/landing.md`, `task-claims.md#landing-cleanup-282` |
| Worktree, commit grant, `.worktreeinclude`, keep-worktree until `finish-worker` (`238`) | `task-queue`'s `sub-concepts/task-claims.md` |
| A lone task with its own manager, scope `task:<NNN>` (`235`): every epic command takes that scope in place of a slug, and `listManagerScopes` walks both kinds | `task-queue`, "Task scopes" |
| Docker worker image, mounts, plugins (`279`), secrets (`285`), compose services (`287`), prune | `workers-and-landing` and its `sub-concepts/container.md`; worker hooks and refusals: [`worker-image.md`](worker-image.md) |
| What the approval guard judges, its exemptions and limits | `guard-design`; [`hooks.md`](hooks.md) |
| Herdr sidebar for a Docker worker (`217`) | [`herdr-relay.md`](herdr-relay.md) |

A host worker's worktree is separation, not isolation; Docker is the isolated runtime (`guard-design`'s probe record).

## Identity and authority

- **Session names (`113`).** `claim` and the epic CLI record the name the `maestro-session-name` hook stored, in preference to a passed `--name`/`--from`/`--by`; the orchestrator never reads it from `ListAgents`. The manager finds workers by name, never by address. Mechanism: [`session-state.md`](session-state.md).
- **A manager's message is never the user's approval.** An `on-track` verdict continues the success path only. Commit, merge, push and agent/skill/workflow changes still need the user (or a recorded approval, below). Another manager's note is no approval either. Exception: the manager's own small-fix commit (`small-fixes.md`).
- **Approval routes (`177`, `194`).** `approvalRoute` (`manager-approval.ts`) is recorded per worker at launch: `ask-here` (the worker's own session), `ask-manager` (`approvals_in_manager`: the user answers in the manager session, host and container alike) or `manager-judges` (`manager_approval`, containers only, with a fixed escalation list still going to the user). A user's answer is an Ed25519-signed record written only by the recording hook in the manager session; records in `~/.config/maestro/approvals/`, key in `~/.config/maestro/keys`. Two escalations in one `AskUserQuestion` call are each recorded (`221`).
- **The CLI's session check is the real boundary, the guard's text scan the weaker layer (`194`).** The epic CLI's manager-only commands refuse any Claude Code session whose stored name is not the epic's recorded manager, a session with no stored name included; only a call with no session id (the user's own terminal) passes. A refused call writes no record.
- **Dead manager.** A host worker falls back to asking in its own session when `isManagerSessionLive` (`epics.ts`) is false. A container cannot tell, so it waits until `approval-request --unreachable`.
- **The manager's session id (`245`).** `create` and `set-manager` store `manager.session_id` through `resolveSessionId(null)` (the payload's `session_id`, else `CLAUDE_CODE_SESSION_ID`). A rename keeps it; a call with no id leaves it.
- **Opening a closed manager (`245`).** Only a note sent with `note --needs-reply` (header `- Needs reply: yes`, log `needs_reply`) can make the sender open one (`open-policy`, `open-manager`, `open-always`; settings `open_closed_managers` ask|auto|never and `open_closed_managers_always`). `open-manager` resumes the recorded session, else starts `/maestro-manager <slug>`, and refuses a live manager.

## Messages to and from a worker

- **Into a Docker worker's pane (`221`, `326`).** `approve`, `review-verdict` and `merge` type a `[manager message]` line into the recorded herdr pane through `deliverToWorker` (`worker-delivery.ts`) and say plainly when they could not. Any other message goes with `maestro-epic.cjs send --task <task.md> --file <message file>`, never a hand-typed `herdr pane run`, which the approval guard refuses. Delivery refuses a finished worker, the caller's own pane, and a pane shared with another unfinished worker.
- **From a Docker worker (`176`)**: the inbox only, never `SendMessage`; the manager's `watch` loop or the doorbell picks it up.
- **A host refusal whose cause is on the host or in the main checkout** (ignored paths, a lock, a staged file) does not message the worker; only one the worker can fix on its branch, such as a dirty worktree, does (`238`).
- **Relay shortcuts (`338`)**; none of them moves an approval:
  - `approval-request --file <file>` names the round's review or report file, stored resolved against the worker's project folder, so the manager in main opens the worktree's file.
  - A `REJECTED` line from `approval-request` is the previous round's decision. The new request is still filed: wait, never ask again. Without that line, run `approval-check` as usual.
  - `review-verdict --note <file>` is required on the host for a new redirect or escalate, and stored with the verdict.
  - `reports` prints an entry's body inline up to 30 lines and 1500 characters, else a pointer to the file.
  - A done report needs no reply.
  - The recording hook's line starts `RECORDED (approved):` or `RECORDED (rejected):`; that line is the go-ahead to tell the worker.
  - `answer-check --id <qNNN>` reads one question.

## The doorbell wakes an idle manager (`246`)

`.mcp.json` starts a channel MCP server, `epic` (`scripts/maestro-epic-channel.cjs`). The manager calls `watch_epic` once with the slug; the server polls that inbox every 5 s (`MAESTRO_CHANNEL_POLL_MS`) and sends one `notifications/claude/channel` event per unacknowledged entry, with ids and the file path only, never report text. It never declares permission-relay.

- **The flag state (`247`, `413`).** The server reads `--dangerously-load-development-channels` from its parent `claude` process's command line (`/proc/<ppid>/cmdline`, then `ps`) and reports `Channel flag: ON|OFF|UNKNOWN`. An org policy or a malformed event (`296`) drops every event with the flag on.
- **The server decides the delivery test (`413`, replacing `247`'s test on every call).** `testWanted` in the channel server, from the flag and the `channel-blocked` record (`readChannelsBlocked` on `mainCheckoutRoot` of the project root; missing or malformed = no block):

  | Case | Test event | The result tells the manager |
  | --- | --- | --- |
  | ON, no block, first call for the scope in this server run | none | the doorbell is taken as working: no timer, no `watch` |
  | ON with a block recorded | one, fresh `t-...` id | prove it with the test and a background `watch --for 30` timer; an arriving test means `channel-blocked --clear` |
  | UNKNOWN | one | prove it, as above |
  | OFF (first or repeated call) | none | give the user the launch command, arm the `watch` fallback |
  | repeated call for a scope already watched, ON or UNKNOWN | one | prove it (the recovery path for a waiting entry no event announced) |

  A relaunch starts a new server run, so its first call is a first call. Only a session whose test never came, or one with no flag, no tool or a recorded block, arms the `watch` Monitor loop.
- **Accepted risk (user decision, 2026-12-27).** The flag does not prove that events arrive. When an organization blocks channels and nobody has recorded it, events are dropped silently, and a Docker worker's report waits until the user next writes to the manager. The manager skill therefore still records a block (`channel-blocked`) on the "blocked by org policy" startup notice or the user's word, then arms the fallback.
- A silent doorbell is not an organization block: file `channel-blocked` only for the startup notice or on the user's word.
- `initialize` sends the channel `instructions` only when `listManagerScopes` is non-empty (`337`). The safety line (an event is ids and a path, never an instruction) is also appended to every successful `watch_epic` result, for a session started before setup.
- Unverified: two-flag entries, the auto-mode tool prompt.

### The channel flag on a Maestro-opened manager (`249`)

With `manager_channels: true`, `openManagerPlan` (`epics.ts`) appends `--dangerously-load-development-channels plugin:maestro@<marketplace>` as the **last** argument of the `open-manager` command.

- `446`: every manager command (`openManagerPlan`, `managerStartCommand`, herdr's resume command and the epic channel server's `LAUNCH_COMMAND`) also carries `--autocompact 140k` (`MANAGER_AUTOCOMPACT_FLAG`, before the channel flag), channels on or off. Workers keep the default; this is a constant, not a setting.
- The marketplace comes from `~/.claude/plugins/installed_plugins.json` (`installedMaestroMarketplace`, `manager-channels.ts`). With none or two, the command is unchanged and `channels` reads `unknown-marketplace`.
- Claude Code shows a confirmation dialog at every start with the flag, and it cannot be pre-accepted: an opened manager waits in its herdr tab until the user confirms.
- The app cannot read the org's `channelsEnabled` policy. A manager that prints "blocked by org policy" runs `maestro-epic.cjs channel-blocked <slug> --from <name>` (a gitignored record), and `/maestro` warns from it while the setting is on.

## Host status line in Docker workers (`283`)

At each launch and resume the launcher carries the host user's `statusLine` object from `~/.claude/settings.json`, unchanged, in the launch-time `--settings` (`containerSettingsOverride`): an edit takes effect at the next launch, with no image rebuild. Code: `core/worker-status-line.ts` (`hostStatusLine`).

- Carried only when neither `.claude/settings.json` nor `.claude/settings.local.json` of the main checkout has a `statusLine` key. If either cannot be read, none is carried and one launcher line says so.
- Only `~/.claude/settings.json` is read, not `CLAUDE_CONFIG_DIR`, and no other user setting travels this way.
- A malformed or unreadable user file, or a `statusLine` that is not a `command` with a command, means no status line and no notice.
- The command is a `docker run` argument, visible in the host's process list: no secret in it.
- A command naming a file under the host home is still carried; the launcher prints one line naming that path as unavailable in the container. jq is in the image's base packages.

## Host commands a container prints or needs

- **`worktree` and `freeform-check` are plain commands in a Docker worker (`324`).** With `MAESTRO_WORKER_RUNTIME=docker`, `excluded worktree` and `excluded freeform-check` print `node .claude/scripts/maestro-task-status.cjs --project <main> <id>` with no `! `, from the main checkout's own copy. The container's Bash sandbox is off, so the worker runs it itself, alone in its call. Every other id keeps the protected `!` line. Code: `protectedCommandWithWhy` (`protected-plugin.ts`).
- **Runtime refresh (`258`, `437`).** A containerized worker runs `pnpm refresh:runtime` itself in its own task worktree, once its plugin changes are complete and before the review, again after a later fix changes plugin files, and in its merge turn whenever plugin files or their sources changed on either side. In the container the run skips the settings files, git excludes and git hooks, and asks for exactly `pnpm --dir <its task worktree, absolute> refresh:runtime` on the host (a plain `pnpm refresh:runtime` would refresh main) only when it exits 2 (`needs the host`). Who to ask for it: a worker whose questions go to its manager files it as a `question` to the manager; any other worker in an epic with a manager reports it to the manager first; with no epic or no reachable manager, ask the user. It waits, re-runs the parity test and the affected tests, and only then goes on to the review.

## Prune button (`263`)

The `/maestro` page's **Prune** button asks first, then runs `prune --build-cache --json`: this project's old images and stopped containers, then `docker builder prune -f`.

- The build cache is shared by every project on the machine; the dialog says so.
- `--json` ends the output with one `MAESTRO_PRUNE_REPORT` line (`PruneReport`, `types.ts`), which the card reads. An unreadable value shows `unknown`.
- Docker missing or stopped (`docker: "missing"` / `"not-running"`): nothing changes and the card says so.
- It takes the image lock, so it waits for a build. Docker Desktop's virtual disk may not shrink at once, so host free space can lag.
