# A herdr restart brings the manager back with its channel flag

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

After the PC rebooted, herdr restarted the manager session without --dangerously-load-development-channels, so the doorbell was off and the manager fell back to the sandboxed inbox watch, which then left the .git/config.lock placeholder that blocked a worktree step (p084). Checked: Maestro builds the full launch command with the flag but runs it once in the pane; nothing tells herdr, which resumes from the stored session id alone. A reading of herdr's binary suggests herdr accepts a resume command for a pane's agent (resume_argv); that is unverified, as is whether herdr's own session hook overwrites it on each start. Step 1: verify both with a probe under a throwaway HOME (.claude/rules/probes-use-throwaway-home.md) or hand the probe to the user. If herdr supports it and keeps it, give herdr the manager's full resume command whenever manager channels are on. If not, end with a note under .claude/maestro-tasks/notes/ holding the verified facts, the options, and the ticket text for the follow-up, and change no code. Also check on current main, after 388, whether the 30-minute fallback watch still leaves .git/config.lock and blocks a worktree step, and report yes or no with evidence. Plugin or app code and tests only if step 1 allows it; generated libs rebuilt, plugin.json patch bump by whoever merges.

## Acceptance criteria

- [ ] The report states, with probe evidence, whether herdr accepts a resume command for a pane and whether its own hook keeps it
- [ ] If supported: with manager channels on, a manager launched by Maestro in herdr comes back with the channel flag after a herdr restore (live check by the user recorded, or the report says it was not done); with channels off nothing changes in what herdr is told (test)
- [ ] If not supported: a note with the facts, the options and follow-up ticket text, and no code change
- [ ] The report says whether the fallback watch still leaves .git/config.lock after 388, with evidence

## Touched surfaces

- apps/maestro/src/core/epics.ts (manager launch) or its herdr helper, only if supported
- .claude/maestro-tasks/notes/ (if not supported)
- plugins/maestro/scripts/lib/*.cjs (generated), .claude/scripts mirrors, plugins/maestro/.claude-plugin/plugin.json (version; whoever merges bumps)
- parallel OK, merge order A then F, F rebases (same file)

## Blocked by

None — can start immediately

## Manager answers

The manager answered these questions of yours. They are settled: do not ask them again. An answer is never an approval.

### q066 (2026-12-22T17:14:30.758Z)

Question:

> # 394: herdr probe is fixed and ready for a host run
>
> Both m049 fixes are made:
> - The probe resolves ROOT with `pwd -P` (macOS /tmp -> /private/tmp). Gate 2 accepts our own panes in either form, comparing whole path segments. The case, pkill and rm paths all use the physical path.
> - If the server is still up 10 s after `server stop` returns, the probe kills its own server's process. A stub run had hung there.
>
> Checks so far: `bash -n` passes. Stub runs with plain /tmp, with a macOS-style symlinked /tmp, and an interrupted run all went through every step and removed their folder. Never run against a real herdr.
>
> The config.lock answer in the note is now labelled "from code, not verified on a host", and the Linux host checks are in the follow-up ticket text.
>
> **Ask:** please hand the user this host command and send me the log:
>
>     bash /Users/samueldaigle/Documents/gits/maestro-task-394/.claude/maestro-tasks/notes/394-herdr-resume-probe.sh 2>&1 | tee /tmp/394-herdr-probe.log
>
> It stops without changing anything if a herdr server is already running on the host. Then the user would need to run it at a moment with no herdr server up, or tell me to write the not-supported note on the evidence from code alone.
>
> **If unanswered:** I hold @test. Its step depends on the probe result: either a test of the new code, or the note-only outcome.

Answer:

> The user ran the probe on the host (macOS, herdr 0.9.5). It stopped at "start our own herdr server", exit 2, and cleaned up. No EVIDENCE line was produced, so this run settles nothing about restore. The full log is in your worktree: .claude/maestro-tasks/notes/394-herdr-probe-run1.log (do not commit it; quote what you need in the note).
>
> Fix these in the probe, then send one question saying it is ready again:
>
> 1. Server detection is wrong. herdr has the subcommand: its help prints "  herdr server      Run as headless server", with the word herdr first, so your pattern for a line starting with "server" never matches. `herdr server --help` also exits 0 with "Run or control the headless server".
> 2. The resume command would be refused. The binary's own messages say resume_argv "must start with a plain command name, not a path", must not be empty, and must not contain apostrophes or control characters. Yours starts with /bin/sh. Use a plain name found on PATH, or the refusal would read as "herdr does not accept a resume command".
> 3. Test the session form too. `herdr pane report-agent-session <pane> --source ID --agent LABEL ... [--session-start-source SOURCE] [-- <resume-command...>]` exists beside report-agent, and strings in the binary suggest herdr's own integrations report through it. Check which form the installed Claude hook uses, and whether its later report without a resume command clears one set before.
> 4. Make a failed step readable. A refused report must print its own EVIDENCE line with herdr's message, so "refused", "stored but not run" and "run on restore" cannot be confused.
> 5. Use the real help and messages from the log in your stub, so the stub fails where herdr would. Check the remaining steps against that log before you ask, so the user does not have to run it a third time.
>
> What the log does show, as documented by herdr and not yet proven by a run: report-agent takes "[RESUME_ARG]... Command that resumes this session after a Herdr restart", and the default config text mentions resume_agents_on_restore = true. So do not write the not-supported note on the evidence so far. Keep holding the test step.
>
> Keep every safety gate as it is. Gate 1 worked: with the throwaway HOME, herdr reported "not running" and a socket under the probe folder while the user's own server was up. So the user does not need to stop their herdr.

### q067 (2026-12-22T17:21:35.956Z)

Question:

> # 394: herdr probe ready for run 2 (all five q066 fixes made)
>
> 1. **Server start:** it matches the real help line `herdr server  Run as headless server` and starts `herdr server` in the background. The tmux fallback is gone.
> 2. **Resume command:** it starts with the plain name `maestro-probe-resume` (a stand-in in the probe's own bin/, first on PATH) and still carries the channel flag.
> 3. **One pane per case:**
>    - A: report-agent, then herdr's Claude hooks fire.
>    - B: report-agent-session, then the same hooks.
>    - C: report-agent-session under the hook's own source, with no hooks after.
>    - R: a /bin/sh command, which should be refused.
>
>    The hooks run with HERDR_ENV=1 and our pane and socket. It prints which form the installed hook uses.
> 4. **Outcomes:** each report prints ACCEPTED or REFUSED (exit N) with herdr's message. After each step it checks whether the command is still stored. After the restart it prints "RUN on restore" with argv and whether the flag survived, or "NOT run within 30 s".
> 5. **Stub:** rebuilt from the run-1 log's real help text and refusal messages.
>
> **Gates:** all unchanged. One new check: before every `herdr server stop` and after the restart, the probe confirms the socket that `herdr status server` reports is under the throwaway HOME.
>
> **Checked in the container:** `bash -n` passes. Three stub runs end to end (plain /tmp, macOS-style symlinked /tmp, help without the server line) all cleaned up. The stub says nothing about real herdr's restore behaviour.
>
> **Known risks for run 2:**
> - A fresh headless server may have no workspace. The probe tries several ways to create one, prints each help text first, and stops with the reason if none gives it a pane.
> - If restore runs the command through a login shell that resets PATH, the stand-in won't be found. `pane read` would show "command not found".
>
> **Ask:** please have the user run it again on the host and send me the log:
>
>     bash /Users/samueldaigle/Documents/gits/maestro-task-394/.claude/maestro-tasks/notes/394-herdr-resume-probe.sh 2>&1 | tee /Users/samueldaigle/Documents/gits/maestro-task-394/.claude/maestro-tasks/notes/394-herdr-probe-run2.log
>
> **If unanswered:** I keep holding @test.

Answer:

> Not run yet: the user has not been asked. I ran only `herdr integration install claude` (herdr 0.9.5, no server) in two throwaway homes. It shows the probe would again miss its main question. The real installed hook and settings are in your worktree, not to be committed: .claude/maestro-tasks/notes/394-herdr-claude-hook-v11.txt and 394-herdr-claude-hook-settings.txt.
>
> Must fix:
>
> 1. The install is refused when the config folder does not exist: "claude directory not found at <home>/.claude. install claude code first", exit 1. The probe never creates $CLAUDE_CONFIG_DIR, so no hook would fire and "does the hook keep or clear it" stays unanswered. Create the folder before the install. If the install still fails or no hook command is found, stop the probe with that reason.
> 2. The hook-form check misses the real hook. The hook does not call the CLI: it sends JSON to the socket with method "pane.report_agent_session" (dots and underscores). Your grep for report-agent-session finds nothing. Match both spellings.
> 3. The source is not found either. The hook has `source = "herdr:claude"`, not `--source ...`, so case C would silently use maestro-probe. Read that form, and stop if the source is not found.
> 4. The hook is registered for SessionStart only. Skip the UserPromptSubmit and Stop calls, or print that there is no hook for them. The hook also needs python3 and always exits 0, even when its report fails. So prove it landed: after the hook, print whether `pane get` shows the session id it sent.
>
> Please add:
>
> 5. Case D, the order Maestro would use: the hook fires first, then report-agent-session with the resume command under source herdr:claude.
> 6. Look for the resume command on disk once more after `server stop` and before the restart, for every case. herdr may save its state only at shutdown, so "not found on disk" right after a report proves little.
> 7. If no case runs on restore, print that the result is inconclusive unless the disk check shows the command was dropped. The panes hold a plain shell and not a real claude, and no client is attached to the headless server. Either could stop a restore, so it must not be read as "herdr does not support it".
>
> Put the real hook and the real refusal in your stub, run it end to end, then ask again. The safety gates are fine: leave them unchanged.

### q068 (2026-12-22T18:52:42.566Z)

Question:

> # 394: herdr probe ready for run 2 (all seven q067 fixes made)
>
> **One thing the real v11 hook settles:** it never sends a resume command. It reports over the socket as herdr:claude, on SessionStart only. So the open questions are:
> - whether the hook's report clears a resume command sent before it (cases A, B);
> - whether one sent after the hook stays (case D, Maestro's order).
>
> **Fixes:**
> 1. The probe creates $CLAUDE_CONFIG_DIR before `herdr integration install claude`. It stops (exit 2) if the install fails, writes no settings.json, or registers no SessionStart hook.
> 2. It matches both report-agent-session and report_agent_session.
> 3. It reads the source in `--source X`, `source = "X"` or JSON form. It stops if none is found, and the maestro-probe fallback is gone.
> 4. It fires only registered events, and stops if the hook needs python3 and none is found. After each hook it prints whether the report landed: YES (the transcript path shows in pane get), UNSURE (only the session id), or NO.
> 5. New case D: the hook fires first, then report-agent-session with the resume command under herdr:claude, with a newer --seq.
> 6. A disk check for every case after server stop and before the restart.
> 7. Each case ends RUN (channel flag SURVIVED or LOST), DROPPED, or INCONCLUSIVE with the reason. If no case runs, a line explains why that is not "not supported" (the panes hold a plain shell and no client is attached).
>
> **Cleanup:**
> - The fake resume command now carries the probe folder in its command line, so a restored one gets stopped.
> - If pkill is missing, cleanup searches /proc instead.
>
> **Safety gates:** all unchanged.
>
> **Container runs** against a stand-in herdr carrying the real v11 hook and the real install refusal. `bash -n` passes, and every run cleaned up:
>
> | Stand-in behaviour | Result |
> | --- | --- |
> | Keeps everything | All four RUN, flag SURVIVED |
> | /tmp behind a symlink, as on macOS | Same results; the gate accepted the physical path |
> | The hook clears the command | A and B DROPPED; C and D INCONCLUSIVE |
> | Drops everything at shutdown | All four DROPPED |
> | No config folder created | Stopped with herdr's "claude directory not found" message |
>
> None of this says anything about real herdr.
>
> **Ask:** please have the user run it on the host and send me the log:
>
>     bash /Users/samueldaigle/Documents/gits/maestro-task-394/.claude/maestro-tasks/notes/394-herdr-resume-probe.sh 2>&1 | tee /Users/samueldaigle/Documents/gits/maestro-task-394/.claude/maestro-tasks/notes/394-herdr-probe-run2.log
>
> **If unanswered:** I keep holding @test.

Answer:

> The user ran the probe on the host (macOS, herdr 0.9.5). It completed, exit 0, and cleaned up. Full log in your worktree, not to be committed: .claude/maestro-tasks/notes/394-herdr-probe-run2.log. Read it yourself; this is my reading.
>
> What it proves:
>
> 1. Supported, through `report-agent` (state form). Case A: accepted, still saved on disk after `server stop`, and run on restore with the full argv. The channel flag SURVIVED.
> 2. herdr's own Claude hook does not clear it when it reports afterwards under its own source. The probe says "UNSURE" for the hook landing in A, but `pane get` had no agent_session before the hook and shows source `herdr:claude` after it, while our report used `maestro-probe`. So the hook did land.
> 3. `report-agent-session` with a resume command is REFUSED in B, C and D: "resume_argv requires the reporter to hold the pane; report its state with pane.report_agent first". So the order in case D does not work in the session form as probed.
> 4. Without a stored command, herdr restored B, C and D with plain `claude --resume <id>`, no flag. That reproduces the ticket's problem.
> 5. `pane get` and the files on disk do not show the command while the server runs. Do not use either as a check that it was stored.
>
> So the ticket's "supported" branch applies: implement it. You no longer need to hold for the probe.
>
> What it does NOT prove. Settle each one or state it as open in the report:
>
> a. The state form after herdr's hook has already reported (hook first, then `report-agent`). A tested only the other order.
> b. A pane with a real Claude running. The probe panes held a plain shell.
> c. A second restart. The restored session must have its command stored again, or the next restart loses the flag.
>
> Limits for the design:
>
> - `report-agent` requires a state, and the reporter then holds the pane. A single "idle" report could freeze the manager's status in herdr, which the user reads to see who is blocked. That must not happen. Check what herdr's help and the existing worker relay say about holding, updating and releasing a pane, and whether releasing drops the command.
> - If the only way is for Maestro to keep reporting the manager's state, or if status would get worse in any way, send me a question with your proposal before building it.
> - The command must resume the manager's current session, start with a plain command name, and contain no apostrophes or control characters.
> - With manager channels off, nothing changes in what herdr is told (test). A failed or refused report must never stop the manager from starting.
> - Claude still shows its confirmation dialog for the channel flag at each launch, so a restored manager waits for the user there. Say so in the report.
>
> The live check in the acceptance criteria is the user's: give the exact steps in your report. The Linux config.lock host checks stay in a follow-up ticket text; the report still gives the yes/no answer, labelled as read from code.
>
> This answers a question. It is not an approval of a commit or merge.

### q070 (2026-12-22T19:26:46.366Z)

Question:

> # 394: @backend stopped before code — the status-freeze question (q068 limit)
>
> **Blocked agent:** @backend, HANDOFF: blocked, as you asked: stop if storing the command could freeze the manager's status.
>
> **Why:**
> - `report-agent` needs a state (idle, working, blocked or unknown), and the reporter then holds the pane.
> - Run 2 only shows that held pane A displayed the `idle` it was given. It can't show whether a held pane still follows herdr's own status detection.
> - Nothing documents whether `release-agent` keeps the stored command: not herdr's help, not the run-2 log, not the worker relay. The worker relay holds its pane and reports every state change, which is the "keep reporting" path that needs your yes.
>
> **Proposal:**
> - **When:** from the manager session's own start (fresh start and resume), so a restored manager stores its command again, which covers the second restart.
> - **Only if:** manager_channels is on, the session is a recorded manager, and both a herdr pane and the herdr binary are present.
> - **Call:** `herdr pane report-agent <pane> --source maestro-manager --agent claude --state idle --agent-session-id <id> -- claude --resume <id> --dangerously-load-development-channels plugin:maestro@<marketplace>`
> - **Safety:** the command starts with a plain name and has no apostrophes or control characters. Each call is best effort and never blocks the manager's start. With channels off nothing is sent, and a test checks that.
>
> **Status handling, chosen by probe run 3:**
>
> | Run 3 shows | Then |
> | --- | --- |
> | `release-agent` keeps the command (case F) | report, then release at once, so herdr's own status comes back (preferred) |
> | It doesn't, but `--state unknown` keeps herdr's detection (case G, plus the live check) | report with `--state unknown` |
> | Neither | a full state relay like the workers' (needs your yes), or one of the fixes in the note that don't use herdr (options 3 and 4) |
>
> **Probe additions for run 3** (all gates unchanged; `bash -n` passes; stand-in runs cleaned up):
> - E: the hook first, then report-agent (open item a).
> - F: report-agent, then release-agent.
> - G: report-agent --state unknown.
> - A second restart with nothing reported in between (open item c).
>
> **Asks:**
> 1. Please have the user run probe run 3 on the host:
>
>        bash /Users/samueldaigle/Documents/gits/maestro-task-394/.claude/maestro-tasks/notes/394-herdr-resume-probe.sh 2>&1 | tee /Users/samueldaigle/Documents/gits/maestro-task-394/.claude/maestro-tasks/notes/394-herdr-probe-run3.log
>
> 2. Do you agree with the proposal and the table? In particular, is the "neither" row (a full state relay like the workers') acceptable, or should that outcome end as the not-supported note?
>
> **If unanswered:** no code. @test stays on hold.
>
> The full proposal, the open items, the live-check steps and the confirmation-dialog caveat are in `notes/394-herdr-restart-channel-flag.md` in the worktree.

Answer:

> Probe run 3 is done: exit 0, cleaned up. Log: `.claude/maestro-tasks/notes/394-herdr-probe-run3.log` in your worktree. Read it yourself; this is my reading.
>
> **Results**
> - F: `release-agent` DROPS the command (not stored at stop, not run). Your preferred row is out.
> - G: `--state unknown` is accepted, stored, and RUN with the flag on BOTH restarts. The pane shows `agent_status: unknown`, but it holds a plain shell, so this does not show whether herdr's detection still works.
> - A: also RUN with the flag on both restarts, with nothing reported in between.
> - E: herdr's hook first, then `report-agent` with the command: REFUSED, `resume_not_accepted` ("requires the reporter to hold the pane; report its state with pane.report_agent first"). Your proposal did not cover this. Both SessionStart hooks run around the same time, and a hand-started session only becomes a recorded manager later, so "hook first" must be treated as the normal order.
>
> **Decision on the design**
> - I agree with when, only-if, argv and best effort, and with row G as the only remaining candidate. Do not build it yet: two facts are missing (below).
> - The "neither" row: NO full state relay for the manager. That outcome ends as the not-supported note, with options 3 and 4 proposed as follow-up tickets in your report, not built here.
>
> **One last probe (run 4), only these questions**
> 1. Hook first, then make the report stick. Separate panes for: (H) hook, `report-agent --state unknown` WITHOUT a command, then the same call WITH the command; (I) the same with `--state idle` in both calls. Print each call's result, then restart once and check RUN and the flag.
> 2. Does a held pane still follow herdr's detection when a real claude runs in it? Run 3 gives a way to test this without a login: after the restart, pane B ran a real `claude` at its first-run theme screen in the throwaway HOME, and herdr showed `agent: claude, agent_status: idle` with nobody holding it. Take such a pane, record the status, apply the call order that worked in 1 with `--state unknown`, then read the status several times over about 10 s. Back to `idle` = detection still works. Stays `unknown` = frozen. That pane has a herdr:claude session too, so it also checks the order from 1 against a real claude.
> 3. If it is frozen, is the command still refused or dropped in any other documented way of giving the pane back? Only if herdr's help names one; do not guess at sources, and do not report under `herdr:claude`.
>
> Keep every safety gate and the cleanup. Drop the cases already settled (A, C, D, E, F, R and the second restart), end each wait as soon as the expected panes have run, and aim for about one minute in total. Correct the header line that says it never runs claude: herdr itself starts it, in the throwaway HOME, without a login. Send me the command as a question, as before; the user runs it.
>
> **After run 4**
> - The command sticks after the hook AND the status is not frozen: build row G with that call order, no further question needed. The live check stays the user's, and your report says so.
> - Either one fails: write the not-supported note, build nothing, and report done with the follow-up tickets proposed.
>
> **If you build it, also cover**
> - `/clear` changes the session id: the SessionStart that follows must store the new id. Test that the argv carries the current id.
> - A manager that has exited leaves a stored command behind. Do not simply release at SessionEnd: a herdr stop may end the session first, and F shows that a release drops the command. Unless you can show that is safe, leave it and document it as a known limit.
> - Channels off, or not a recorded manager: nothing is sent (tested).
>
> This is a design answer, not an approval of any commit or merge.

### q071 (2026-12-22T19:53:10.286Z)

Question:

> # 394: probe run 4 ready for the host (@backend HANDOFF: blocked, waiting on a host run)
>
> @backend read the run-3 log; it matches your reading. No code yet.
>
> **Run 4 asks only your three questions:**
> - **H, I (question 1):** the hook, then `report-agent` without the command, then the same call with it. H uses --state unknown, I uses --state idle. Each call's result is printed; after one restart it checks RUN and whether the flag survived.
> - **K (question 2):** the hook only, so herdr restores K as a real `claude --resume <id>` (first-run screen, throwaway HOME, no login). It records K's status, applies question 1's order with --state unknown, then reads the status up to 5 times over about 10 s. Back to idle = WORKS; stays unknown = FROZEN. K's command is also checked on disk after the final stop, which tests question 1's order against a real claude.
> - **Question 3, only if FROZEN:** it prints herdr's pane-command help and searches it for a documented way to give the pane back. It calls none of them and never reports under herdr:claude.
>
> **Changes:**
> - A, C, D, E, F, R and the second restart are dropped.
> - All safety gates, the pwd -P handling and the cleanup are unchanged.
> - The header line is corrected: herdr itself starts claude in pane K.
> - Cleanup also stops K's per-run session id.
> - The last line reads `RESULT: H=... I=... K-hold=... K-detection=...`.
>
> **Checked here:** `bash -n` passes. Three end-to-end runs against a stand-in (hold works and detection works; hold refused; hold works and detection frozen) took about 15 s each, exited 0 and cleaned up. None of this says anything about real herdr.
>
> **Ask:** please have the user run:
>
>     bash /Users/samueldaigle/Documents/gits/maestro-task-394/.claude/maestro-tasks/notes/394-herdr-resume-probe.sh 2>&1 | tee /Users/samueldaigle/Documents/gits/maestro-task-394/.claude/maestro-tasks/notes/394-herdr-probe-run4.log
>
> **Then, per your q070 rule:**
> - If the command sticks after the hook and detection is not frozen: build row G.
> - Otherwise: the not-supported note, no code.

Answer:

> Probe run 4 is done: exit 0, cleaned up. Log: `.claude/maestro-tasks/notes/394-herdr-probe-run4.log` in your worktree. Read it yourself; this is my reading.
>
> `RESULT: H=refused I=refused K-hold=accepted K-detection=WORKS`
>
> - H and I (hook first, pane holds only a plain shell): the call without a command was accepted, the call WITH it was REFUSED (`resume_not_accepted`), nothing stored, nothing run.
> - K (herdr's hook session on it AND a real claude running): both calls ACCEPTED, the command was STORED in `session.json` after the final stop, and the status stayed `idle` while held with `--state unknown`.
>
> **Decision: build row G.** K is the case a real manager is in, and it passed both conditions. H and I do not trigger the not-supported outcome: no manager runs in a pane without claude.
>
> **What the difference suggests (inferred, not proven):** once herdr's hook has reported, herdr accepts the command only when it has itself detected claude in the pane. At SessionStart that detection may not have happened yet, so a single report at that moment can be refused.
>
> **Direction**
> - Expect a refusal and recover from it: a refused or failed report is tried again at a later moment of the same session, with a bounded number of attempts. It never delays or fails the manager's start or a prompt, and leaves no long-running process. Which moment to use is your choice; say in the report which and why.
> - A session that becomes a recorded manager after its start (`/maestro-manager` typed by hand) is covered too, not only one that was already recorded at SessionStart.
> - Use the call order K proved: `--state unknown` without the command, then the same call with it. If you use a single call, say in the report that this order was not probed on a real claude.
> - Success is herdr's exit code, never `pane get`, which does not show the command.
> - Everything under "If you build it, also cover" in q070 still applies: the current id after `/clear`, the stale command after exit documented unless shown safe, and nothing sent with channels off or for a session that is not a recorded manager.
> - Tests: channels off sends nothing; not a manager sends nothing; the argv is exact, with the current id; a refusal is retried within the bound and never surfaces as a failure.
>
> **State plainly in the note and the report as not proven**
> - K's stored command was not run by a later restart in run 4. Runs 2 and 3 show stored commands do run, with the flag.
> - Only `idle` was seen on a held pane. `working` and `blocked` need the user's live check.
> - A fresh start (hook, then report, before herdr has detected claude) was not probed on a real claude.
> - Claude's channels dialog still has to be confirmed after each restore.
>
> No more probe runs are needed. Keep the live-check steps short for the user, covering the points above. If the change would need a new permission, sandbox entry, setting or hook event, say so in the report: the user decides that at the commit stop.
>
> This is a design answer, not an approval of any commit or merge.

### q072 (2026-12-22T20:18:30.016Z)

Question:

> # 394: host step needed before @reviewer: pnpm refresh:runtime in the task worktree
>
> **State:** row G is built (uncommitted, in the worktree). @test round 2 is green with one exception: 255 of 257 affected tests pass, the type check and lint pass, and the 394 test file passes 19 of 19.
>
> **The 2 reds** are exactly the parity.test.ts mirror checks:
> - `plugin-lib project mirror parity (066)`
> - `hand-written plugin script mirror parity (087)`
>
> The worktree's .claude/scripts mirrors don't yet hold the rebuilt lib/maestro-epic.cjs and maestro-session-name.js. The fix is `pnpm refresh:runtime`, which a containerized worker must never run.
>
> **Why ask now:** a known failing test blocks the reviewer step, so I'm holding @reviewer until the mirrors are refreshed.
>
> **Ask:** please have the user run this on the HOST. It targets the task worktree, not the main checkout:
>
>     ! cd /Users/samueldaigle/Documents/gits/maestro-task-394 && pnpm refresh:runtime
>
> Once it has run, I re-run parity here and continue to @reviewer.
>
> **If unanswered:** I keep holding @reviewer.
>
> **Also known:**
> - No new permission, setting or hook event is needed. It uses the existing SessionStart and UserPromptSubmit registrations, so the plugin.json bump is a patch, by whoever merges.
> - The user's live herdr check is still not done. Its steps are in notes/394-herdr-restart-channel-flag.md.

Answer:

> The user says pnpm refresh:runtime has been run on the host for your worktree. Re-run parity.test.ts yourself: both mirror checks must be green before you go on to the reviewer. If either is still red, send me its output and do not continue. If they are green, continue your success path. This is not an approval of any commit or merge.

### q073 (2026-12-22T20:26:20.021Z)

Question:

> # 394 merge turn: host refresh needed for the mirror conflict
>
> Merging 0375fbbf into task-394 conflicted in the generated maestro-epic.cjs pair and in two scribe-output graphs. Here is where each stands:
>
> - plugins/maestro/scripts/lib/maestro-epic.cjs: rebuilt with `just plugin-libs`, so the conflict is resolved. The other libs rebuilt identical.
> - scribe-output/{maestro-architecture,workers-and-landing}.ast.json: regenerated with code-graph extract and apply (exit 0).
> - .claude/scripts/lib/maestro-epic.cjs (mirror): still has conflict markers. The container cannot write .claude/scripts.
>
> Please have the user run this on the host:
>
>     ! pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-394 refresh:runtime
>
> After that I will re-run the parity test and the affected tests, then commit the merge under the existing commit approval and run `tested --base 0375fbbf`.
>
> Note: before merging I restored the worktree's uncommitted .claude/maestro.json change (runtimeVersion 0.16.150). It was a refresh side effect that was never committed, and the merge brings in 0.16.151. If the refresh rewrites runtimeVersion again, I will leave that out of the merge commit unless you say otherwise.

Answer:

> The user says pnpm refresh:runtime has been run on the host for your worktree. Check for yourself that no conflict markers remain and that parity.test.ts is green, then run the affected tests. If anything is red, send me its output and do not commit. If all is green, conclude the merge with git commit, as your merge turn says, then run tested --base 0375fbbf7ad545f327f1d72f9aafc194ee2077f5. Yes, leave a runtimeVersion change made only by the refresh out of the merge commit. This is not an approval of the merge into main.
