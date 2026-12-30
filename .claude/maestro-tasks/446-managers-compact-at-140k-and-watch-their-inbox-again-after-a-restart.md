# Managers compact at 140k and watch their inbox again after a restart

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Long manager sessions climbed to about 83% of a 200k context before compacting and averaged 56 to 60%. On 2026-12-30 one manager was relaunched with `--autocompact 140k` for one whole task (445): it averaged 38%, compacted once at about 52%, and merged and cleaned up normally. With `100k` it compacted twice in under three minutes, so 140k is the chosen value. The user chose a fixed value over a project setting; do not add a setting.

This is a code change in the app's core, a plugin hook change, generated plugin libs, a plugin version bump, tests, and a small text change in the manager skill's reference files.

1. **Launch commands.** Every command Maestro builds to open, start or resume a manager passes `--autocompact 140k`: the app's open and resume command, the start command it shows for copying, and the resume command stored in herdr for a restore. One shared constant feeds all of them. Channels on or off makes no difference for the commands that exist in both cases. The development-channel flag must stay last, as the code already requires. herdr's stored command is still sent only when channels are on, as today; widening that is out of scope. Worker launch commands, `autoCompactWindow` and all settings files stay as they are: workers receive a copy of the project's local settings, and an earlier limit has not been tested on them. The relaunch command written in the manager skill's opening and closed-manager references, and the one the epic channel server prints, must agree with the new command where they are about a manager.

2. **Inbox reminder.** `watch_epic` starts the polling that wakes a manager when a worker reports, and it is lost when the Claude process ends. The manager's instructions already say to call it after every relaunch, but on 2026-12-30 a resumed manager skipped it after two of three relaunches, so more instruction text alone is not the fix. At session start, a hook adds one or two lines of context telling a manager session to call `watch_epic` for its epic before it ends its next turn. It applies on startup, resume and clear, not after a compaction, where the process and its polling go on. Reuse the existing session-start hook and the existing lookup of a manager's epic by session id. Known difficulty: `/clear` gives the session a new id, so that lookup finds nothing until the manager is recorded again, while the session name stays. Cover the clear case without ever treating a session that is not the manager as one. The reminder is text only: it approves nothing, writes nothing to the epic, and any failure leaves the session start as it is today.

3. **Epic notes.** Where the manager skill says how to record decisions, add: when a fact changes (a hold lifted, a cause corrected), edit or remove the outdated note instead of adding one that says it replaces an earlier one; when a task has merged, its running notes move to `EPIC-decisions.md` with its settled decisions. History moves, it is not lost: this must agree with the existing rule that nothing recorded is deleted, so reword that rule rather than leaving two that conflict. Put this text in a reference file, not in the size-capped core.

## Acceptance criteria

- [ ] Every command Maestro builds to open, start or resume a manager contains `--autocompact 140k` from one shared constant, with channels on and off where the command exists in both cases, and the channel flag stays last.
- [ ] The resume command stored in herdr for a manager contains the same `--autocompact 140k`; when it is sent is unchanged.
- [ ] Worker launch commands and all settings files are unchanged, and no new setting is added.
- [ ] Manager relaunch commands shown in the manager skill's references and by the epic channel server agree with the new command.
- [ ] On startup, resume and clear, a manager session gets a short reminder to call `watch_epic`, naming its epic. A worker, an ordinary session and a session start after a compaction get nothing, and a failure in the lookup leaves the session start as it is today.
- [ ] The manager skill says to update or remove outdated epic notes and to move a merged task's running notes to `EPIC-decisions.md`, with no conflicting rule left, and the skill's size tests pass.
- [ ] Tests cover each launch command, the herdr command, and the reminder's cases: startup, resume, clear, compaction, worker, ordinary session and failed lookup.
- [ ] Generated plugin libs are rebuilt and the plugin version is bumped.
- [ ] The done report lists this live check for the user, to run after the plugin update: restart a manager from the app, then confirm its command has `--autocompact 140k` and that it calls `watch_epic` without being asked.

## Touched surfaces

- apps/maestro/src/core/manager-channels.ts, epics.ts (openManagerPlan), epic-overview.ts, manager-herdr-resume.ts (launch commands and shared constant)
- plugins/maestro/scripts/maestro-session-name.js and its core source (session-start reminder)
- plugins/maestro/scripts/maestro-epic-channel.cjs (printed launch command)
- plugins/maestro/skills/maestro-manager/references/opening.md, closed-manager.md, reports.md
- plugins/maestro/scripts/lib (generated), plugins/maestro/.claude-plugin/plugin.json (version; whoever merges bumps)
- apps/maestro/test/core (managers, manager-channels-249, epic-overview-236, epic-doorbell-246, herdr resume and session name tests)

## Blocked by

- `443-every-live-session-shows-its-log-in-its-chat-view-other-live-sessions-get-a-sidebar-section-and-the-session-log-page-is-gone.md`

## Manager answers

The manager answered these questions of yours. They are settled: do not ask them again. An answer is never an approval.

### q102 (2026-12-30T16:40:20.347Z)

Question:

> # 446: host run of pnpm refresh:runtime needed (affected tests red on stale mirror)
>
> Blocked: the cold re-review (and every later review step). `just affected-tests` on the round-2 fix shows 2803 passed and 2 failed. The failures are parity.test.ts mirror checks 066 and 087: `.claude/scripts/lib/maestro-epic.cjs` is stale compared with the rebuilt `plugins/maestro/scripts/lib/maestro-epic.cjs`. The code itself is green on typecheck.
> Cause: only `pnpm refresh:runtime` refreshes the mirror. The worker rule bars running it in the container. An earlier in-container attempt by @backend also failed (EBUSY renaming .claude/settings.local.json).
> Options:
> 1. Host runs `! cd /Users/samuel-d/Documents/gits/maestro-task-446 && pnpm refresh:runtime`. The worker then re-runs `just affected-tests` and continues to the cold re-review. (My pick.)
> 2. Proceed to the cold re-review and @test now, recording the 2 parity failures as a known mirror staleness for the host refresh at the landing (land-the-task step 5).
> If unanswered: I keep waiting and start no review step on a red run.

Answer:

> Option 1: the user says `pnpm --dir /Users/samuel-d/Documents/gits/maestro-task-446 refresh:runtime` was run on the host. Check the resulting tree yourself, then rerun `just affected-tests`. Green: continue to the cold re-review. Red: start no review step and send me the failures. If later fixes change plugin sources or libs again, ask once for another host refresh, after the last fix and before the commit stop.
