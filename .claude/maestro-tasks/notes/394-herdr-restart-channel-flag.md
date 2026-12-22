# 394: a herdr restart brings the manager back with its channel flag (findings)

Base: `MAESTRO_WORKER_BASE` 75ff9c1a (after 388). Written by the Docker worker for 394. Probe runs 2-4 (host) settled
step 1; row G is built (q071, "Run 4 result and the build" below).
## Status

| Question | Answer | How known |
| --- | --- | --- |
| Does herdr accept a resume command for a pane's agent? | Yes, through `report-agent` (state form) only. `report-agent-session` with one is refused unless the reporter holds the pane (`resume_not_accepted`) | probe run 2, cases A-D |
| Does herdr's own Claude hook keep or overwrite it? | Keeps it when the hook reports after `report-agent` (A). Hook first, then `report-agent` with the command: REFUSED, `resume_not_accepted` (E). Hook first is the normal order. Whether a report without a command first fixes that is run 4's question 1 | probe runs 2, 3 |
| Does a herdr restart run it, flag included? | Yes, on two restarts in a row with nothing reported between them (A, G). Without a stored command herdr restores plain `claude --resume <id>`, no flag: the ticket's bug | probe runs 2, 3 |
| Does `release-agent` keep it? | No: a release drops the command (F) | probe run 3 |
| Does holding the pane freeze the manager's status in herdr? | No for idle: a held real-claude pane still showed idle from detection (K). Working and blocked not seen | probe run 4 (K); rest is the live check |
| Is the hold-then-command order accepted? | On a pane where herdr had detected claude: yes, command stored on disk (K). Hook first on a plain shell: the command is refused (H, I) | probe run 4 |
| Does the fallback watch still leave `.git/config.lock` after 388? | Yes, from code, not verified on a host (388 did not touch the watch) | code plus the 288 observation |
| Does that still block a worktree step after 388? | From code, not verified on a host: no for the usual Docker and host cases; yes when the step records an upstream | code |


## Run 4 result and the build (q071)

Run 4: `RESULT: H=refused I=refused K-hold=accepted K-detection=WORKS`, exit 0, cleaned up. Decision (manager, q071):
build row G.

### What was built

- `apps/maestro/src/core/manager-herdr-resume.ts` (exported through `maestro-epic`): the gate, the two argv lists, the
  per-session record `maestro_sessions/<id>/herdr-resume.json` and the bounded retry. No spawn in core.
- `plugins/maestro/scripts/maestro-session-name.js`: on SessionStart and UserPromptSubmit it plans an attempt, counts it
  in the record, and starts a detached child of itself (`--herdr-resume`) that runs the two herdr calls (argv, 3 s
  timeout each) and records the outcome. The hook never waits on herdr; the child ends after at most two calls.
- Calls, in K's order: `herdr pane report-agent <pane> --source maestro-manager --agent claude --state unknown
  --agent-session-id <id>`, then the same plus `-- claude --resume <id> --dangerously-load-development-channels
  plugin:maestro@<marketplace>`. Success is exit 0 of the second call.
- Gate: `manager_channels` on, the session id is some scope's recorded `manager.session_id`, `HERDR_PANE_ID` set and a
  plain word, not a Docker worker, `herdr` on PATH, the maestro marketplace known. Anything else sends nothing.

### The retry moment, and why

Every SessionStart starts a fresh record (a new claude process; after /clear a new id, so the argv carries the current
id) and makes attempt 1. Each later UserPromptSubmit retries until herdr accepts, at most 5 attempts per start. The
prompt is the first later moment Claude Code gives a hook in the same session with no new hook event, and by then herdr
has had the whole start to detect claude (the inference from H/I vs K). A session recorded as manager after its start
(`/maestro-manager` typed by hand) is caught at its next prompt, since the gate is read at every attempt. A refusal is
recorded as `last_error` and never shown to the user.

Smoke run (worker container, fake `herdr` on PATH, temp project and HOME): refuse, refuse, accept -> 3 attempts then
`ok: true`, no more calls; always refusing -> exactly 5 attempts; channels off -> no call; hook wall time about 75 ms
(node start), with the herdr calls in the child.

### Known limit

Nothing is released when the manager exits: a release drops the command (F), and no release was shown safe. A stored
command can therefore outlive the manager: a later herdr restart resumes that session with the flag until something
else reports for the pane.

### NOT proven

- K's stored command was not run by a later restart in run 4 (runs 2 and 3 show stored commands do run, with the flag).
- Only idle was seen on a held pane; working and blocked need the live check.
- A fresh start (hook, then report, before herdr detects claude) was not probed on a real claude.
- Claude's channels dialog must still be confirmed after each restore.

## Run 3 result, the manager's decision and run 4 (q070)

Log: `.claude/maestro-tasks/notes/394-herdr-probe-run3.log` (host, macOS, herdr 0.9.5; untracked). Exit 0, cleaned up.

| Case | Report | Result |
| --- | --- | --- |
| A | `report-agent --state idle` with the command, then herdr's hook | RUN with the flag on both restarts, nothing reported between them |
| E | herdr's hook, then `report-agent --state idle` with the command | REFUSED: `resume_not_accepted` |
| F | `report-agent` with the command, then `release-agent` | release accepted; command not stored at the next stop, not run: a release DROPS it |
| G | `report-agent --state unknown` with the command, no hook | stored; RUN with the flag on both restarts. `pane get`: agent `claude`, `agent_status` `unknown` (a plain shell, so this says nothing about detection) |
| B, C, D | no stored command | restored as plain `claude --resume <id>`: a real claude at its first-run theme screen in the throwaway HOME, no login. herdr showed agent `claude`, `agent_status` `idle`, nobody holding the pane |

The second restart's disk check also matched `.zsh_history` in the throwaway HOME: a restored pane's shell history,
not herdr state.

### The manager's decision (q070)

- The release row is out (F drops the command). Row G (`--state unknown`, keep holding) is the only candidate left.
- The "neither" row is rejected: there will be no full state relay for the manager. If row G fails, the task ends as the
  not-supported note with options 3 and 4 below proposed as follow-up tickets, not built here.
- The when, only-if, argv and best-effort rules of the run-2 proposal stand.
- Hook first is the normal order: both SessionStart hooks run at about the same time, and a hand-started session only
  becomes a recorded manager later.
- After run 4: if the command sticks after the hook AND the status is not frozen, row G is built with run 4's call order.
  If either fails, the not-supported note, no code. The live check stays the user's.

### Run 4 (host)

The probe (`394-herdr-resume-probe.sh`) now asks only:

1. Hook first, then make the report stick. H: hook, `report-agent --state unknown` without a command, then the same call
   with it. I: the same with `--state idle`. One restart: RUN and the flag.
2. Does a held pane still follow herdr's detection with a real claude? K: hook only, so herdr restores K as
   `claude --resume <id>` (a real claude, first-run screen, throwaway HOME, no login). After the restart the probe
   records K's status, applies question 1's order with `--state unknown`, then reads the status for about 10 s: back
   to `idle` = WORKS, stays `unknown` = FROZEN. K also shows whether question 1's order works on a real claude's
   `herdr:claude` session; its command is checked on disk after the final stop (no second restart).
3. Only if FROZEN: the help of herdr's pane commands, searched for a documented give-back. Nothing is called, and nothing
   reports under `herdr:claude`.

Dropped: A, C, D, E, F, R and the second restart. The header now says herdr itself starts claude in pane K (throwaway
HOME, no login); K's session id is new each run and cleanup also stops processes carrying it. The last line prints
`RESULT: H=... I=... K-hold=... K-detection=...`.

Checked in the container: `bash -n`, then three end-to-end runs against a stand-in shaped on run 3 (refusal after the
hook, storage at shutdown, restore of a hook-only pane as a claude): hold accepted with detection working; hold refused
(H, I, K refused, nothing stored or run); hold accepted with detection frozen (question 3's help section ran). Each run
took about 15 s, exited 0, removed its folder and left no process. The stand-in says nothing about real herdr.

### For the build, if run 4 passes

- `/clear` gives a new session id; the SessionStart that follows must store a command with the new id. Test that the
  argv carries the current id.
- A manager that has exited leaves its stored command behind. Not released at SessionEnd: a herdr stop may end the
  session first, and F shows a release drops the command. Documented as a known limit unless shown safe.
- With channels off, or when the session is not a recorded manager, nothing is sent (test).

## Run 2 result and the design question (q068)

Log: `.claude/maestro-tasks/notes/394-herdr-probe-run2.log` (host, macOS, herdr 0.9.5; untracked). Exit 0, cleaned up.

| Case | Report | Result |
| --- | --- | --- |
| R | `report-agent -- /bin/sh ...` | REFUSED: `invalid_resume_argv`, "must start with a plain command name, not a path" |
| A | `report-agent --state idle -- <stand-in> claude --resume ... --dangerously-load-development-channels ...`, then herdr's hook | ACCEPTED; in `session.json` and `session-snapshots/` after stop; RUN on restore, flag SURVIVED |
| B, C, D | `report-agent-session -- <resume>` (source `maestro-probe`, `herdr:claude`, after the hook) | REFUSED: `resume_not_accepted`, "resume_argv requires the reporter to hold the pane; report its state with pane.report_agent first". Restored as plain `claude --resume <id>`, no flag |

- herdr's hook landed in A (the probe printed UNSURE): `pane get` had no `agent_session` before it and showed source
  `herdr:claude` after it. Maestro's report did not set `agent_session`.
- Neither `pane get` nor herdr's files show the command while the server runs; it reaches disk at shutdown. Never
  use `pane get` to check it was stored.
- `report-agent` takes `--state idle|working|blocked|unknown` and makes the source hold the pane. Held pane A showed
  `agent_status: idle`; after restore, not held, it showed `unknown`. Unheld panes B, C, D running a restored claude
  showed `idle` without anyone reporting, so herdr also detects status itself.

### Why no code yet

Storing the command makes Maestro hold the manager's pane with a state. Not known from run 2 or herdr's help:

1. whether a held pane's status still follows herdr's own detection, or stays at the reported state (a manager shown
   `idle` while it waits at a permission prompt would hide that it is blocked);
2. whether `release-agent` keeps the stored command;
3. whether `--state unknown` leaves status to herdr's detection.

The worker relay holds its pane and reports every state change from Claude hooks (`worker-herdr-relay.ts`), which is
exactly "Maestro keeps reporting the manager's state". The manager's limit says to stop and ask before building that, so
this round built nothing.

### Proposal (for the manager)

The report always comes from the manager session's own SessionStart: `startup` and also `resume`, so a restored
manager stores its command again (item c). Only when `manager_channels` is on, the session is a recorded manager,
`HERDR_PANE_ID` is set and `herdr` is on PATH. argv, never a shell; each call best effort with a timeout, and a
failure prints nothing and never stops the manager:

`herdr pane report-agent <pane> --source maestro-manager --agent claude --state idle --agent-session-id <current id>
-- claude --resume <current id> --dangerously-load-development-channels plugin:maestro@<marketplace>`

The argv starts with `claude`, holds only the session id (a UUID) and a marketplace name, so no apostrophes or control
characters; anything else is not sent. Channels off: nothing new is sent (test).

Which status handling to use depends on run 3 (superseded: see the manager's decision above):

| Run 3 shows | Then |
| --- | --- |
| F: RUN after `release-agent` | Report, then release at once. herdr's own status comes back; nothing is held. **Preferred.** |
| F dropped, G: `unknown` keeps detection (live check) | Report with `--state unknown` and keep holding |
| Neither | Only a full state relay for the manager (the worker relay's hook map) keeps status right. That is the "keep reporting" path: needs the manager's yes. Otherwise fall back to the non-herdr fix (options 4 + 3 below) |

### Run 3 (host), to settle this

Same command as before, log to `394-herdr-probe-run3.log`. New cases:

- E: herdr's hook first, then `report-agent` (open item a).
- F: `report-agent`, then `release-agent` (does a release drop the command?).
- G: `report-agent --state unknown`.
- A second restart with nothing reported between the two (item c).

These were checked in the container against a stub shaped on run 2 (refusal codes, storage at shutdown). Two stub
behaviours were used: release keeps the command, and release drops it plus restore forgets it. Each case printed the
matching RUN or DROPPED, `bash -n` passed, and both runs cleaned up. The stub says nothing about real herdr.

Point 1 (a held pane's status with a real claude) needs a live pane: step 6 of the live check.

### Still open

- a. Hook first, then `report-agent`: case E in run 3.
- b. A pane with a real claude: the probe panes held a plain shell (B to D restored a real `claude --resume` of a fake
  id). Covered only by the live check.
- c. A second restart: case "restore 2" in run 3. The proposal re-reports at every SessionStart (`resume` included), so
  it does not depend on herdr keeping the command across restores.
- The Claude dialog: Claude Code asks the user to confirm `--dangerously-load-development-channels` at every launch,
  restores included. A restored manager waits at that dialog until the user confirms it; herdr cannot skip it.

### The user's live check (acceptance criterion 2, after the code lands)

1. Run `pnpm refresh:runtime` and update the plugin, then set `manager_channels` on and open a manager through Maestro
   in herdr. Confirm the channels dialog, then send it one prompt.
2. Check `.claude/maestro_sessions/<manager id>/herdr-resume.json` shows `"ok": true`.
3. Give it work and a permission prompt: its herdr status must go working, then blocked.
4. `herdr server stop`, start herdr again. The manager comes back at the channels dialog; confirm it. `ps -o args= -p
   <claude pid>` shows the flag. Do it twice.
5. With `manager_channels` off: no `herdr-resume.json` appears, and a restart restores plain `claude --resume`.

Record the result in the task report, or say it was not done.

## Probe run 1 (host, macOS 25.6 arm64, herdr 0.9.5, 2026-12-22)

Log: `.claude/maestro-tasks/notes/394-herdr-probe-run1.log` (untracked). It stopped at "start our own herdr server"
(exit 2) and cleaned up. It printed no EVIDENCE line, so nothing about resume was settled by a run.

What the run showed:

- **Gate 1 worked.** With the throwaway HOME, `herdr status server` printed `status: not running` and
  `socket: /private/tmp/claude-501/herdr-probe.0poyQN/.config/herdr/herdr.sock` while the user's own server was up.
  So the socket follows `HOME`; the path is the physical `/private/tmp` form.
- **Why it stopped (a probe bug).** herdr's help lists the server as `  herdr server                     Run as headless
  server` ("herdr" first); the probe looked for a line starting with `server`. `herdr server --help` exits 0 with
  "Run or control the headless server" (subcommands `stop`, `reload-config`, ...). Plain `herdr server` is the
  headless server.
- **The resume command is documented** (help text, not proven by a run):
  - `herdr pane report-agent [OPTIONS] --source <ID> --agent <LABEL> --state <STATUS> <PANE_ID> [-- [RESUME_ARG]...]`,
    "Command that resumes this session after a Herdr restart; starts with a plain command name". Options include
    `--agent-session-id` and `--agent-session-path`.
  - `herdr pane report-agent-session <pane_id> --source ID --agent LABEL [--seq N] [--agent-session-id ID]
    [--agent-session-path PATH] [--session-start-source SOURCE] [-- <resume-command...>]` ("Report pane agent session
    identity"), beside `report-agent` and `release-agent`.
  - The binary's validation messages: `resume_argv must not be empty`, `resume_argv must start with a plain command
    name, not a path`, `resume_argv must not contain apostrophes`, `resume_argv must not contain control characters`.
    **Maestro's relay passes `["node", <launcher>, ...]`, which is a plain name, so it would pass these checks**; the
    run-1 probe's `/bin/sh` would have been refused.
  - The default config carries `# resume_agents_on_restore = true` and "Resume supported AI-agent panes into their
    native conversation sessions after [restart]". Also "Milliseconds between automatic agent restores".
  - The binary's embedded integration code calls `pane report-agent-session` with `--session-start-source` (`new` /
    `resume`), and its hooks do nothing unless `HERDR_ENV=1`, `HERDR_SOCKET_PATH` and `HERDR_PANE_ID` are set. Which
    form the installed Claude hook uses was not seen.
  - herdr's own skill: "Never run `herdr server stop` from an active session unless the user explicitly intends to
    stop the server and its pane processes" and "Use named test sessions for experiments that need an isolated server".
    The probe stops only its own server, after gate 2 confirms the socket is under the throwaway HOME.

## The probe (run 2 needed, now the round-3 version)

`.claude/maestro-tasks/notes/394-herdr-resume-probe.sh` (not committed). Run it on the host:

```
bash <task-394 worktree>/.claude/maestro-tasks/notes/394-herdr-resume-probe.sh 2>&1 | tee /tmp/394-herdr-probe.log
```

### What the real Claude hook is (manager's install, herdr 0.9.5, no server; q067)

Files: `394-herdr-claude-hook-v11.txt`, `394-herdr-claude-hook-settings.txt` (untracked).

- `herdr integration install claude` refuses when `<home>/.claude` does not exist: "claude directory not found at
  <home>/.claude. install claude code first", exit 1.
- It registers one hook, **SessionStart only** (matcher `^(startup|resume|clear|compact|fork)$`):
  `bash '<home>/.claude/hooks/herdr-agent-state.sh' session`, `HERDR_INTEGRATION_VERSION=11`.
- The hook does not call the CLI. It runs python3 and sends one JSON line to `$HERDR_SOCKET_PATH`:
  `{"method": "pane.report_agent_session", "params": {pane_id, source: "herdr:claude", agent: "claude",
  seq: time_ns, agent_session_id, agent_session_path?, session_start_source?}}`. **It sends no resume command.**
- It exits 0 in every case: no `HERDR_ENV=1`, no socket, no python3, a failed connect. It skips subagents and
  Cursor.
- So the open question is whether a `pane.report_agent_session` with no resume argv, from source `herdr:claude`,
  keeps or clears a resume command reported earlier (cases A, B). And whether a later report with the resume command
  under the same source sticks (case D).

### Round-3 changes (manager answer q067)

1. **Install:** the probe creates `$CLAUDE_CONFIG_DIR` (`<throwaway HOME>/.claude`) first. It stops (exit 2) when the
   install fails, writes no `settings.json`, or registers no command hook or no SessionStart hook.
2. **Hook form:** matches both spellings (`report-agent-session` / `report_agent_session`, and the same for the
   state and release forms). Also prints `EVIDENCE[hook-events]`.
3. **Hook source:** reads `--source X` or `source = "X"` / `"source": "X"`; stops if none is found; cases C and D use it
   (`herdr:claude` with the v11 hook). The `maestro-probe` fallback is gone.
4. **Only the registered events fire** (SessionStart; others print "no ... hook registered: skipped"). The probe
   stops when the hook needs python3 and none is on PATH. After each hook, `EVIDENCE[<case> hook landed]` says
   whether `pane get` shows what the hook sent:
   - YES: the transcript path it sent, `<HOME>/t-<id>.jsonl`, is shown. In case D the session id alone also counts,
     since only the hook sent it.
   - UNSURE: only the session id is shown, and an earlier report had set the same id.
   - NO: neither is shown.
   `TMPDIR` points into the throwaway HOME, where the hook writes its temp file.
5. **Case D**, the order Maestro would use: the hook fires first. Then `report-agent-session` sends the resume command
   under the hook's source, with a newer `--seq` (the hook's `seq` is `time_ns`, so a stale-report check cannot
   drop it).
6. **Disk check after stop:** after `server stop` and before the restart, each case prints
   `EVIDENCE[<case> on disk after stop]: STORED in <file>` or `NOT stored` (herdr may save its state only at
   shutdown).
7. **Restore verdict per case:**
   - `RUN on restore`, with `the channel flag SURVIVED` or `LOST`.
   - `DROPPED`: the command was on disk while the server ran and is gone after stop.
   - `INCONCLUSIVE` otherwise, with the reason: stored at shutdown but not run; shown by `pane get` but never found on
     disk; or never seen.

   When no case ran, `EVIDENCE[restore verdict]: INCONCLUSIVE` explains that the panes hold a plain shell, not
   claude, and that no client is attached to the headless server. So "not run" never reads as "herdr does not
   support it".

Two more fixes (not gates):

- **Stand-in process:** it now waits with `perl -e "sleep 3600" <probe folder>`, not `sleep 3600`, so cleanup's
  `pkill -f <probe folder>` finds a restored one.
- **Cleanup without pkill:** when `pkill` is missing (this container's image), cleanup does the same match through
  `/proc` and skips its own shell. Earlier container runs had left stand-ins running. They were the worker's own, and
  were stopped by pid.

Every safety gate is unchanged:

- throwaway HOME under the physical `/tmp/claude-<uid>`, with `HERDR_*` unset;
- gate 1 (no reachable server before start);
- gate 2 (socket and every pane cwd under the throwaway HOME; checked after start, after pane creation, before every
  stop and after the restart);
- the `rm -rf` case pattern.

Checks run in the container (Linux, python3 3.x, against a stub `herdr`): `bash -n` OK.

The stub was rebuilt with:
- the real help text from run 1;
- the real install refusal;
- the real v11 hook text, installed and run as is: python3 posts `pane.report_agent_session` to the stub's unix
  socket, and the stub records it.

Runs:

| Run | Result |
| --- | --- |
| Plain | R refused with the path message. A, B, C and D accepted. All three hook landings YES. Disk STORED after stop for all four. All four RUN on restore with the flag. Folder removed. Exit 0. |
| Root behind a symlink (macOS shape) | Same results. Gate 2 OK with the physical path. The physical root left empty. |
| Stub: the hook clears a command from another source, and no restore | A and B "after herdr hook" NOT shown, then DROPPED. C and D INCONCLUSIVE. The restore verdict line printed. |
| Stub drops everything at shutdown, and no restore | All four DROPPED. |
| Probe copy without the mkdir | Stops (exit 2) with herdr's "claude directory not found" message. Folder removed. |
| After all runs | No process from any probe folder left. |

What the stub does NOT know: real herdr's `pane get` JSON (does it show `resume_argv`, the session id, the transcript
path?), where and when it stores state, whether a hook report clears the resume command, and how restore starts the
command. The stub's results say nothing about real herdr.

Known limits:

- A fresh headless server may have no workspace. The probe tries `tab create --workspace`, `tab create`, then
  `workspace create` (with and without `--label`). If none gives a pane id, it stops and shows the output.
- If herdr runs the resume command through the pane's login shell and that shell resets PATH, the stand-in is not
  found. `pane read` after the restart would show "command not found".
- If `pane get` shows neither the session id nor the transcript path, every "hook landed" line reads NO even when the
  report landed. The server log tails at the end are then the only other signal.
- It does not change any herdr setting (`resume_agents_on_restore` stays at its default).

## Facts from code (verified by reading, not by running)

- **Maestro already hands herdr a resume argv for Docker workers.** `startHerdrRelay` adds `-- <resumeCommand>` to
  `herdr pane report-agent` (`apps/maestro/src/core/worker-herdr-relay.ts:166, 224-232`). The launcher passes
  `["node", <launcher>, "run", "--resume", "--name", <name>, <task>]`
  (`plugins/maestro/scripts/maestro-worker-runtime.cjs:1483-1488`). `maestro-architecture/sub-concepts/herdr-relay.md`
  records that this was never checked against a live herdr ("The argument order is the one the task record gives").
  So the CLI form exists in our code but is unverified.
- **A Maestro-opened manager: the flag reaches the first run only.** `openManagerPlan` (`apps/maestro/src/core/epics.ts:3471-3500`)
  appends `--dangerously-load-development-channels plugin:maestro@<marketplace>` last when `manager_channels` is on.
  `formatOpenManagerPlan` (`epics.ts:3523-3536`) has the caller run it once with `herdr pane run`. Nothing calls
  `report-agent` for a manager.
- **What herdr knows about a manager pane comes from its own Claude integration.** That integration is installed by
  `herdr integration install claude` (`plugins/maestro/skills/maestro-install/references/herdr.md:36-44`). herdr then
  shows an `agent_session.value` for the pane, which is the Claude session id (`herdr-client.ts:35-36, 115-123`). From
  that, herdr probably resumes `claude --resume <id>` and loses every other flag. That is the brief's inference;
  not verified.
- **A manager the user starts by hand gets no Maestro launch command.** The user typing `claude ...` in a herdr pane
  is how `herdr.md:116-117` tells them to start one. Any fix in `openManagerPlan` covers only managers that Maestro
  opens. Whether p084's manager was opened by Maestro or started by hand is not recorded.
- **The doorbell server knows whether the flag is on.** `watch_epic` reads the parent `claude` command line and
  reports `Channel flag: ON|OFF|UNKNOWN` (`maestro-architecture`, "The doorbell wakes an idle manager").

## `.git/config.lock` after 388 (from code, not verified on a host)

**Does the watch still leave it? Yes, as far as code shows.** Nothing in 388 changed the watch.

- The watch itself runs no git and writes nothing: `maestro-epic.cjs:1203-1233` polls `newInboxAnnouncements` only.
  It runs 25 min by default, 29 min at most (`epics.ts:2942-2943`).
- It is armed under `Monitor`, which is sandboxed, and re-armed whenever it ends, whenever the doorbell does not work
  (`plugins/maestro/skills/maestro-manager/SKILL.md:356, 396-401`). That arming is unchanged by 388.
- The placeholder comes from Claude Code's Linux sandbox around a long sandboxed command, not from Maestro code. It was
  observed to exist while a watch ran and to go within seconds of stopping it
  (`.claude/epics/containerized-workers/draft-config-lock.md:12-13`; the 388 brief).

**Does it still block a worktree step? No in the usual cases; yes in one.** 388 calls the gate in exactly three
places, `plugins/maestro/scripts/maestro-task-status.cjs:1012, 2226, 3828`. The gate waits 10 s, then exits 1, naming
the sandboxed holder (`:4626-4651`).

| Step | Gated now? | Evidence |
| --- | --- | --- |
| Docker worker's prepare (`worker-worktree` in its throwaway container; 389's case in p084) | No. It runs `--no-track`, so no upstream is recorded and `.git/config` is not written (the latter inferred from git) | `:899`, `:1003-1011` |
| Host `worktree` / `worker-worktree` when the local default branch exists, with default `branch.autoSetupMerge` | No: the start point is local `<def>`, so no upstream is recorded | `:964`, `:1005-1011` |
| Host `worktree` / `worker-worktree` from `origin/<def>` (no local default branch), or with `autoSetupMerge` set to `always` or `inherit` | Yes: it stops after 10 s while a watch runs | `:1008-1012` |
| `merge` / `mark-merged` deleting a branch that has a `branch.<b>.*` section (one the previous row created) | Yes | `:2224-2226`, `:3828` |

The host checks that would confirm this answer are listed in the second follow-up ticket below, not run here.

## If the probe shows herdr supports it and keeps it (written before run 2; superseded by "Run 2 result and the design question")

Give herdr the manager's full resume command whenever manager channels are on. That is one `report-agent ... --
claude --resume <id> --dangerously-load-development-channels plugin:maestro@<mp>` after the manager starts in its
pane, with channels off sending nothing new. Where to send it from is the open design choice:

- (a) The launcher of a Maestro-opened manager, from `openManagerPlan` / `formatOpenManagerPlan`. This covers only
  managers Maestro opens.
- (b) The manager itself, when `watch_epic` reports `Channel flag: ON` and `HERDR_PANE_ID` is set. This also covers
  hand-started managers. It needs the herdr socket from the sandbox, which the manager already has (`herdr.md` step 3).

The source name matters: if herdr's hook overwrites per source, Maestro must report under a source the hook never
writes, or after the hook's last write. The probe's step 2 versus 2b answers this.

## If herdr does not support it, or its hook overwrites it

| Option | What it fixes | Cost / risk |
| --- | --- | --- |
| 1. Re-report on every manager event: the manager's channel server calls `report-agent -- <argv>` on each `watch_epic` and on a timer | Works if herdr keeps the latest report | Only if herdr accepts an argv at all |
| 2. A herdr-side resume template (a config key, if herdr has one), with the flag added for `claude` panes | Any restart | Every claude pane would get the dev-channels flag and its dialog. Too broad unless scoped per pane |
| 3. Loud recovery: on `Channel flag: OFF` with `manager_channels` on, the manager prints the exact relaunch command and the app's managers rail shows a "relaunch with doorbell" button | The user restores the flag in one step | Manual; the gap until the user acts stays |
| 4. Make the fallback watch not hold a long sandboxed command in the main checkout: short polls (for example `watch --for 60` re-armed), or a pinned sandbox-exempt read-only watch | Removes the `.git/config.lock` side effect, which is the actual harm in p084 | Short polls cost a turn per wake. An exempt command must go through `guard-design` |
| 5. Ask herdr upstream for a stored per-pane resume argv that survives its own hook | The root cause | Outside our control |

Recommended if unsupported: 4 plus 3. Option 4 removes the harm whatever herdr does; option 3 makes the lost flag
visible.

## Draft follow-up ticket text

**If supported** (same task, code allowed):

> With `manager_channels` on and a manager running in a herdr pane, Maestro reports the manager's full resume command
> (`claude --resume <session id> --dangerously-load-development-channels plugin:maestro@<marketplace>`) to herdr with
> `herdr pane report-agent <pane> --source <maestro source> --agent claude -- <argv>`, in the way the 394 probe showed
> herdr keeps. With channels off nothing new is sent. Acceptance: a unit test of the argv per setting (on, off, unknown
> marketplace); a live check by the user that a herdr restore brings the manager back with `Channel flag: ON`, or the
> report saying it was not done.

**If not supported** (new task, epic token-saving):

> Title: The manager's fallback inbox watch no longer holds a sandboxed command open in the main checkout.
> After a herdr restart a manager can come back without the channel flag (394: herdr does not keep a resume command
> <or: its hook overwrites it>, probe log <path>). The fallback `watch` then runs as a 25-minute sandboxed Monitor
> command, and on Linux Claude Code's sandbox keeps an empty read-only `.git/config.lock` while it runs. Since 388,
> that still stops `worktree` when the step records an upstream, and `merge`/`mark-merged` of a branch with a config
> section. Change the fallback so no long sandboxed command runs in the main checkout (short re-armed polls, or a pinned
> read-only exempt watch reviewed under guard-design), and when `watch_epic` reports `Channel flag: OFF` while
> `manager_channels` is on, print the exact relaunch command once. Acceptance: with the fallback armed, no
> `.git/config.lock` exists between polls (host check on Linux); the relaunch line is tested; the manager SKILL.md stays
> within its size caps.
>
> The 394 answer on `.git/config.lock` is from code, not verified on a host. First confirm it on a host:
>
> 1. On Linux with the sandbox on, a manager without the flag runs the fallback watch under Monitor. While it runs,
>    `ls -l <main>/.git/config.lock` shows an empty, read-only file.
> 2. In that state a plain worktree step succeeds: `worker-worktree` for a Docker task, and host `worktree` with a
>    local default branch.
> 3. A step that records an upstream stops after 10 s and names the bwrap holder: in a scratch clone (never the real
>    repo's config) with `branch.autoSetupMerge always`, or a start point `origin/<default>`.
> 4. macOS is unknown: whether Seatbelt leaves any placeholder at all (inferred no, since the placeholder comes from a
>    bubblewrap mount; p084 was on Ubuntu).
