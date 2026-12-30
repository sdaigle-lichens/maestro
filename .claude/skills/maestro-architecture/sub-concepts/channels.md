# Agent channels (`036`)

The session state that carries a route's payload. A sender writes its `handoff_details` payload straight to the receiver's lane; the orchestrator never sees it.

```
<project>/.claude/channels/
  <scope>/                         <- `144`: task-<NNN> | session-<id8> | session-none
    <receiver>/<sender>.<round>.md <- the payload the sender wrote (round 1 is `.1.md`, `361`)
    scribe/<sender>.<n>.md         <- a stamped skill-gap report, kept until acknowledged (`112`)
    .consumed/<receiver>/...       <- retired after delivery (a gap report: after acknowledgement)
    .context/<agent_id>/<id>.md    <- parts of a starting context moved out of the hook output (`300`)
  <receiver>/, .consumed/          <- LEGACY pre-`144` layout: never delivered, aged out only
```

## Scopes (`144`)

Every lane function takes a `scope`, and a session only ever touches its own, so concurrent sessions (a worktree shares the main checkout's channels) never get each other's payloads.

| Scope | When |
| --- | --- |
| `task-<NNN>` | `session.json` `active_task` has a filename starting with digits |
| `session-<id8>` | no task; first 8 chars of the session id. Two ids sharing them share a scope |
| `session-none` (`NO_SESSION_SCOPE`) | no valid session id (no `run_id` either, so nothing is ever inlined) |

- **Resolved only by hooks and scripts** (`channelScopeOf` / pure `channelScopeFromState` in `handoff-channels.ts`, following a worktree pointer), never by an agent. The injected route text names the exact file, and a `Channel scope for this session: <scope>` line is added.
- **A claim sets the scope (`147`).** `maestro-task-status.cjs claim` calls `recordActiveTask` (best effort, after the claim succeeds), as does `maestro-set-session-workflow.cjs --task`.
- **A task switch retires the left scope (`147`).** `retireScope(projectDir, scope, ownSessionId)` moves its lane files to `.consumed/`, skipping scribe gap reports. It does nothing when another session directory still resolves to that scope.
- **In a worktree session ANY caller may write under `.claude/channels/` only inside `<scope>/` (`147`)**, main checkout or worktree copy (`checkWorktreeWrite`).
- `isChannelScope` (`task-\d+` | `session-[A-Za-z0-9_-]{1,8}`) tells a scope dir from a legacy receiver dir. `pendingLanes` reports legacy lanes with `scope: null`, all stranded. Test: `test/core/channel-scope-collision.test.ts`.

## Per-round names (`361`)

A payload is `<sender>.<round>.md`, so a loop-back's later round never overwrites an earlier one.

| Term | Meaning |
| --- | --- |
| `round` | `round_base + loopbacks + 1` from the session plan (`channelRound`, `plan.ts`) |
| `round_base` | A plan field set only when a fresh plan is built over a scope that already holds lane files (a workflow switch, or a re-record with no old steps): the highest `<n>` in the non-scribe lanes and their `.consumed/`. Absent (0) otherwise. The review stop's round and next-action's printed round never read it |
| `payload_rounds` | `session.json` map from `agent_id` to the round that run's stretch was given, recorded when handed out |
| `write:` | Beside `deliver:` in the resume `SendMessage`: the file the resumed sender writes for its round. Built by `next-action` and `maestro-resume-target.cjs`'s fallback. A cold sender gets the path in its route text |
| `superseded:` | An older undelivered round of a sender, by path only: `superseded: <file> (by round n)` |

- **Readers match, never compute.** A checker matches lane, sender and any `<sender>.<n>.md` (`matchesRoundFile`, `payloadWrittenSince`), because the loop-back count can move after the sender wrote its file. With a `payload_rounds` record it accepts only `n` at least the given round; without one, any round written since the run started.
- **Newest inline, older by path.** The newest round is compared as a number (10 beats 2). Older ones are retired at the receiver's own stop as a path delivery.
- **The scribe lane keeps `.1.md`:** a later ordinary payload overwrites an undelivered earlier one, on purpose. Gap reports move to `<sender>.<n>.md` and are skipped by delivery's newest-round rule and the `round_base` scan. `nextFreeLanePath` checks only the live lane, so a new gap report can reuse a number whose acknowledged copy sits in `.consumed/`.
- **Known edges.** A cleaned `.consumed/` can let a new number meet an already delivered copy, which `retire` renames over. A hand edit that lowers `loopbacks` is not covered.

## Delivery

`maestro-inject-agent-context.js` delivers whatever waits for the starting agent's BARE type in `.claude/channels/<scope>/<bareAgentType>/`, gated on nothing but the lane having files, so a gap reaches `@scribe` even on a workflow with no route to it:

- same-`run_id` entries are inlined verbatim and **retired** (moved to `.consumed/`, logged `kind:"channel_delivery"`) when they fit the budget;
- anything from a different or absent run is only **mentioned** (sender, age, path);
- a stamped **gap report** is inlined whatever its run, and kept (below).

Exceptions: a team-meeting participant gets no delivery. A **resumed** run (`088`) gets its files by path (`deliver:`, `superseded:`, `write:` lines from `maestro-resume-target.cjs`, recorded in `session.json` `resume_deliveries`), retired at that run's own `SubagentStop` with `via:"resume"`: `agent-resume.md`.

**Over the starting-context budget (`300`, `hooks.md`):**

| Case | Agent gets | Lane file |
| --- | --- | --- |
| Same-run hand-off | its absolute path, with a Read instruction | stays; recorded in `session.json` `path_deliveries[agent_id]`, retired by the agent's own `SubagentStop` with `via:"path"` |
| Gap report | its absolute path | stays until acknowledged; logged `via:"path"` |

- **Interrupted run.** A restarted agent gets the hand-off once. `recordPathDeliveries` drops another agent's record of the same file, so a late stop of the cut-off run cannot retire it; `dropPathDeliveries` clears a stale record when a later start inlines the file.
- **Known limits.** A cold start with no `agent_id` records nothing, so its by-path hand-off is not retired at run end, and its spill files share one `no-agent-id` folder. A hand-off also in `resume_deliveries` is logged `via:"resume"`.

## Stamping

`SubagentStop` mints or reads the session's `run_id` (`ensureSessionRunId`) and calls `writeStamp(cwd, scope, bareAgentName(agentType), runId, { skip })` (`handoff-channels.ts`):

| Rule | Why |
| --- | --- |
| Only the **sender's own** stop stamps, and only files whose filename sender segment is its bare type, in any lane of its scope. | A parallel subagent can't stamp someone else's write. |
| Only **unstamped** files are stamped; an existing stamp is never rewritten. | Idempotent, and a stale stamp stays stale. |
| A file in `skip` (`meeting_leftovers`) with the same path, `mtimeMs` and `size` stays unstamped; once rewritten it is stamped. | The `run_id` lasts the whole session: otherwise the sender's next run would adopt a meeting leftover as its payload. |
| A team-meeting participant's stop doesn't stamp. | `team-meeting.md` |
| A file by an agent killed before its stop stays unstamped. | Mentioned, never inlined. |

`unstampedFilesOf(projectDir, scope, sender)` is the snapshot `closeMeeting` takes to build `meeting_leftovers`.

## Retirement and age-out

- **On a final end**, `sweep({ scope, reason })` retires **only the ending session's own** `<scope>/.consumed/` outright. On a resumable `reason` (`159`) it only ages out, because the same session may come back and restore from it.
- Across every scope and the legacy layout, anything past `CHANNEL_AGE_CAP_MS` (14 days) goes, loose files in a scope folder (the defect ledger) included (`416`). A scribe-lane skill-gap report is the exception: it never ages out. Empty dirs are pruned after a 1-hour grace. Every listing, read and removal goes through `no-follow-fs.ts` with the channels root as root (`418`, guard-design row 45): a folder that is a link, was swapped for one, or cannot be read is skipped and the sweep goes on; a channels root that is a link is not swept.
- **A finished task's folder (`416`).** `cleanFinishedScopes` (`core/finished-scopes.ts`) is the one function that decides and cleans. Both `SessionEnd` twins and the `SessionStart` heartbeat hook call it for every scope, whatever the end `reason`; the host's `finish-worker` calls it for its task, ignoring the stopped worker's session (the plain form only: the pinned sandbox-exempt form stays git only, `330`, and prints just the notice line). A `SessionEnd` passes the scope it read before `endSessionState`, so a final end in a container still finds its own task. Finished: every tracker entry with that number is `done`, not `unmerged`, and has a `merged` landing, or no landing, no local `task-<NNN>` branch in the main checkout's `.git` (read from `refs/heads/` and `packed-refs`, no git spawn) and a folder idle past 24 h. A task done on a branch in the main checkout carries no `unmerged` flag, so its branch keeps the folder until a `merged` landing is recorded; a `.git` that is a file, a `reftable` repository or an unreadable ref keeps it too; `pr-opened` or `refused` keeps it. A live session (main checkout, the project, the task's worktree) whose state resolves to the scope keeps it; the ending session does not count, the starting one does. An unreadable tracker, sessions folder or live session state keeps everything. In a Docker worker only its own scope is considered. It removes `.consumed/`, `.context/` and loose files, then the emptied folders, and keeps every lane file (undelivered). Only regular files are removed and real folders entered: a link is never followed, and a channels root that is a link is refused. Every listing and removal goes through `no-follow-fs.ts` with the channels root as root, and a link met on the way stops the run (`skipped: "link-refused"`; guard-design row 45). Silent, never throws. Measured on 100 folders (98 finished): 24 ms for the first run removing about 1,000 files, 4 ms after that.
- **Skill-gap reports left behind (`416`).** `orphanGapReports` lists those in a scope no live session holds. `gapReportNotice` is one line, printed only when some exist and only by `finish-worker`, `done` outside an epic, and `boundary <slug> end`. `maestro-task-status.cjs gap-reports` lists them; `gap-reports --drop <path>...` retires the named ones to `<scope>/.consumed/scribe/`, names each one it left alone as typed (it compares full resolved paths, `418`: file names repeat across scopes), and exits 1 if there is any. Listing, reading and moving are no-follow: a report behind a link, or a hard-linked one, is neither listed nor dropped.
- An undelivered, in-cap lane file survives `SessionEnd` on purpose: that lets a gap reach `@scribe` on a later run.

## Scribe-lane gap reports (`112`)

The exception to deliver-once. A **gap report** (`isGapReport`) is a scribe-lane file whose fenced `json` block's top-level object has a **non-empty** `skill_gaps` (or legacy `concept_skill_gaps`) array. An empty array is an ordinary payload.

| Step | What happens |
| --- | --- |
| Sender's `SubagentStop` | Stamped, then renamed off the `<sender>.1.md` write slot to the next free `<sender>.<n>.md` (`n >= 2`), so the next gap can't clobber an unhandled one. |
| Any scribe's cold start **in the same scope** | Inlined whatever run stamped it, logged once per start, **never retired**. The block tells the scribe to end with `SKILL_GAPS_HANDLED: <file>, <file>`. An unstamped one is only mentioned. |
| Resumed scribe | A current-run gap is a `deliver:` line, but `retireResumeDeliveries` skips it. |
| Scribe's `SubagentStop` | `acknowledgeGaps` retires exactly the files `parseGapsHandled` reads (gap reports only; a path-shaped or unknown name is ignored; a link on the way leaves the report in the lane, `418`), logged `via:"ack"`. Skipped for a meeting participant or owner run. |

- "Handled" is whatever the scribe names: an enrich-only run, a "left to enrich" remainder and a concept with no graph all count. Maestro never parses a gap's `missing` text and never infers "handled" from a skill re-stamp.
- `payloadWrittenSince` also accepts the sender's renamed gap reports.
- A renamed fork of scribe (`350`) reads and acknowledges the gap reports in that lane like scribe, and no other entry there. Gap writers and their forks still write to `scribe/`.
- **A scribe that omits `SKILL_GAPS_HANDLED:` gets the same gap on every later run**, by design: a gap report never ages out (`416`); only a `SKILL_GAPS_HANDLED:` line or `gap-reports --drop` retires it. The instruction is also in the scribe report seed and agent file, which a resume keeps (`114`).

Test: `test/core/scribe-gap-retention.test.ts`.

## Restoring deliveries a restart cut off (`159`)

A resumable end keeps the session's directory and `.consumed/`. A run it cut off never finished, so `restoreInterruptedDeliveries` (`resume-delivery.ts`) moves its payload back into the live lane before the lane is read, at a cold `SubagentStart` and in `maestro-resume-target.cjs`. A consumed file comes back only when none of these holds:

| Guard | NOT restored when |
| --- | --- |
| No resumable end | the log has no `kind:"session_end"` line (`session-end-reasons.md`) |
| Run stamp | its `run_id` is not this session's |
| Gap report | it is a scribe gap report |
| Other scope | it sits in another scope's `.consumed/` |
| Same-name lane file | the live lane already holds that name, which is fresher |
| Written after the end | its mtime is later than the `session_end` `ts` |
| Receiver finished since | the receiver has a labelled `HANDOFF:` run logged after the payload's mtime |
| Re-delivered | a `channel_delivery` from that sender to that receiver is logged after the end |

Known limits: a receiver run that stopped with no `HANDOFF:` line never blocks a restore; the re-delivery guard matches sender and receiver, not file name; a write and an end in the same millisecond cannot be ordered.

## Worktree runs: the paths shown and the guard (`163`)

A worktree session's lanes live in the MAIN checkout. **Trap:** a relative route path written by a worktree agent lands in the worktree's own `.claude/channels`, which the receiver never reads. So any text shown to a reader (route write path, payload read path, `Delivered to your channel`, `deliver:`, `missing:`) goes through `channelPathFor(rel, state.worktree)`, absolute in a worktree session and unchanged outside one. Stored identities (`resume_deliveries`, `retire`, `missing_payload` files) stay relative. Callers pass the session's `worktree.main_root`, never the project dir the hook was given.

- **Lanes always resolve to the main checkout (`294`).** A host worker *started* in its worktree has the worktree as project folder; `channelsRoot` maps it through `mainCheckoutRoot`. `hookProjectDir` and `locateSessions` still return the worktree, where the session state is. Never join a project folder with `.claude/channels` yourself: use `handoff-channels.ts` (`channelAbsPath` for one stored file, `channelRootRef(projectDir, state.worktree)` for shown paths and the guard). A Maestro project in a subfolder of a repo is not mapped. Test: `test/core/host-worker-main-channels-294.test.ts`.
- **The write guard has two bases**: the project root (`projectDir`, not the cwd, `190`; relative targets still resolve against the cwd) and `worktreeMainRoot`. Both use `inOwnScope`: real paths, no symlinked `.claude/channels` or scope directory, target inside `<scope>/`. A raw `..` segment is denied even when it resolves into the own scope.

**A denied agent write (`104`).** The auto-mode permission classifier, not a Maestro hook, denies a worktree agent's channel write intermittently.

- The orchestrator does not resume the agent to retry. It writes the missing file itself from the payload in the agent's final message, quietly (no stop, no question), in a Docker worker as in a worktree, and names the path in the receiver's prompt: a file written after the sender's stop is unstamped, so it is not inlined.
- That unstamped file resolves the warning (`223`): `fallbackDeliveries` (`resume-delivery.ts`) counts it in `dropResolvedMissingPayloads` when newer than the warning (`156`), and the post-mortem's `payloadDeliveredAfter` no longer reports `missing_payload` for it.
- **The allow rules (`139`, `197`).** `Edit(/.claude/channels/**)` in the committed `.claude/settings.json`, and `Edit(//<main checkout real path>/.claude/channels/**)` in the gitignored `.claude/settings.local.json`. File rules are checked as `Edit`, so a `Write(...)` rule never matches; a single leading slash anchors at the session's PRIMARY working directory, so it does not cover the main checkout from a worktree. The installers handle both files (`addChannelAllowRules`, `removeChannelAllowRule`).
- The denial was never reproduced on demand, so clean runs with the rules in place do not prove it gone: the fallback stays.
- Agents create a channel file with `Write` (it makes the folder), never `mkdir` in Bash, which no rule covers.
- The worktree block also tells subagents their shell starts in the main checkout: `pnpm --dir`, `git -C`, no `cd`.

**Code Mode (`223`).** A channel-only agent (reviewer, refactor) may run read-only checks in a `REPL` snippet (`confinedReplRefusal` in `repl-code.ts`: literal test, lint, typecheck and read-only git commands) and call `tools.Write` for its channel file; any other write or process is refused. The allow-list is default-deny, so harmless commands are refused too (`git describe`, `<tool> --version`, `sed -n`, `ls -l`, `find`): use Read, Grep or Glob. The reviewer ends `HANDOFF: blocked`, never success, when a required check could not run. Not checked in a live Docker worker.

## Test hints (`155`)

An implementer (`backend`, `frontend`, `mobile`) whose success edge does not reach `@test`, but which has a `test` agent later on its path, still writes its test hints to `test/<sender>.<n>.md`. `testHintRoutes()` (`handoff-routes.ts`) finds those senders and is **never** merged into `handoffRoutes()`, so the orchestrator can't route by them. It feeds `handoff-sync.ts` (the `<sender>/test` files), `testHintRequirement()` at SubagentStart, and `agentPayloadRoutes` at SubagentStop (a missing hints file is a `missing_payload`).

The shape is `hintsOnly`, `notHandled`, `howToRun`. Hints never set @test's scope: it plans from the acceptance criteria and the code first and reports `testOrigin`, `acceptanceCoverage`, `hintsSkipped`. Hints never ask for a framework, runner or structure the project doesn't have (`howToRun: none: no tests for this part yet`).

If runs show implementers resumed only to write a hints file, or `@test` adding a token "independent" test to satisfy `@reviewer`, relax the reviewer's Coverage independence FAIL to a note in `plugins/maestro/agents/reviewer.md` first. `test_origin` is self-reported; the reviewer's spot-check is the only real verification.

## Known gaps and later steps

`@test` never ends FAIL on work a later step owns (docs `@scribe` will update, a generated-file check that diffs against HEAD). It lists it in the report's `knownGaps` (`issue`, `owner`, `reason`), carried to the reviewer as `known_gaps`. To make "a later step owns it" checkable, SubagentStart appends `Still to run after you on this workflow's success path: @reviewer → @scribe` to the routing block (`laterSuccessSteps()`, `handoff-routes.ts`: success edges only, bounded on a cycle).

The test → reviewer body also requires the project's format, lint and type checks and the reported tests to run after the tester's last edit, with `verified_tree` naming the tree (`164`), and `builder_behaviors` plus a test or `untested: <reason>` for every consumers row (`389`). Previous bodies stay in the prior seeds, so an unedited project copy upgrades.

## Things that bite

- **The stamp, not the mtime, decides whether a file is "this run".** `SessionEnd` deletes the session's directory, so the next run mints a new `run_id`, and an abandoned run's stamp must never pass for the current one. If a delivery is *mentioned* instead of inlined, compare the `run_id` in the file's first line with the live session's.
- **Retiring a channel file is the hooks' job alone**: `SubagentStart` on a cold start, the run's own `SubagentStop` for a resume or by-path delivery, the scribe's ack for a gap report. Never delete one by hand or from a script. A failed agent's payload stays recoverable in `.consumed/`.
- **The desktop app shows this read-only (`037`).** The chat view's Log tab (`log-view`) renders a delivered payload from the `channel_delivery` entry; `/maestro`'s ChannelsCard lists undrained lanes through `pendingLanes()`, current-run split from stranded, labelled `<scope>/<receiver>` (`legacy` for `scope: null`); `/agents`' Interactions pane edits only the `handoff_details` template.
