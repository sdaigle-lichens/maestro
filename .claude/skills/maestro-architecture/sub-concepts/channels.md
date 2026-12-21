# Agent channels (`036`)

The fifth piece of session state, and the one that carries a route's payload. Not a single file — a
directory of per-scope, per-receiver lanes:

```
<project>/.claude/channels/
  <scope>/                        <- `144`: task-<NNN> | session-<id8> | session-none
    <receiver>/<sender>.<round>.md <- the payload the sender wrote (`<round>` 1 is `.1.md`, `361`)
    scribe/<sender>.<n>.md        <- a stamped skill-gap report, kept until acknowledged (`112`)
    .consumed/<receiver>/...      <- retired after delivery (or, for a gap report, acknowledgement)
    .context/<agent_id>/<id>.md   <- parts of a starting context moved out of the hook output (`300`)
  <receiver>/, .consumed/         <- LEGACY pre-`144` layout: never delivered, aged out only
```

## Scopes (`144`)

Every lane function (`channelDir`, `laneFor`, `readLane`, `retire`, `writeStamp`, `acknowledgeGaps`,
`unstampedFilesOf`, resume delivery, meeting close) takes a `scope`, and a session only ever touches
its own. Before `144` two concurrent sessions (a worktree shares the main checkout's channels) injected
each other's payloads — 045's `test/backend.1.md` reached 048's `@test`.

| Scope | When |
| --- | --- |
| `task-<NNN>` | `session.json` `active_task` has a filename starting with digits |
| `session-<id8>` | no task; first 8 chars of the session id |
| `session-none` (`NO_SESSION_SCOPE`) | no valid session id (no `run_id` either, so nothing is ever inlined) |

- **Resolved only by hooks/scripts** (`channelScopeOf` / pure `channelScopeFromState` in
  `handoff-channels.ts`, following a worktree pointer), never by an agent. The agent is told the exact
  scoped file by its injected route text (`payloadRoutes`), and `SubagentStart` adds a `Channel scope
  for this session: <scope>` line.
- **A claim sets the scope (`147`).** `maestro-task-status.cjs claim` calls `recordActiveTask`
  (best effort, after the claim succeeds), which writes `active_task` to `session.json` (every other
  key kept) so the session moves to `task-<NNN>`; `maestro-set-session-workflow.cjs --task` does the
  same.
- **A task switch retires the left scope (`147`).** When recording changes the scope,
  `retireScope(projectDir, scope, ownSessionId)` moves every file in the old scope's lanes to
  `.consumed/`. It skips scribe gap reports and does nothing when another session directory still
  resolves to that scope, so it never takes a live session's payloads.
- **The worktree guard confines every agent to its own scope (`147`).** `checkWorktreeWrite` takes
  `channelScope`: in a worktree session, ANY caller (any agent, the main session) may write under
  `.claude/channels/` (main checkout or worktree-local copy) only inside `<scope>/`. Another task's
  lanes and the legacy unscoped layout are denied. `maestro-channel-write-guard` passes the scope.
- **The `/maestro` ChannelsCard** (`components/channel-lanes.tsx`) renders one lane per
  `<scope>/<receiver>` (`legacy` for the root layout) with `data-testid="channel-lane-<scope|legacy>/<receiver>"`,
  unique per scope.
- **Two session ids sharing their first 8 chars share a session scope.**
- **Legacy root lanes** (`<receiver>/`, root `.consumed/`) are never delivered, resumed or
  acknowledged; `pendingLanes` reports them with `scope: null` (all stranded), `sweep` ages them out.
- `isChannelScope` (`task-\d+` | `session-[A-Za-z0-9_-]{1,8}`) is what tells a scope dir from a legacy
  receiver dir. Test: `test/core/channel-scope-collision.test.ts`.

A sender writes its `handoff_details` payload straight to the receiver's lane instead of putting it
in its final message; the orchestrator never sees it (see `handoff-contract.md`).

## Per-round names (`361`)

A sender's payload is `<sender>.<round>.md`, not a fixed `<sender>.1.md`, so a loop-back's later round
never overwrites an earlier round's file. Round 1 is still `.1.md`.

| Term | Meaning |
| --- | --- |
| `round` | `round_base + loopbacks + 1` from the session plan (`channelRound`, `plan.ts`). |
| `round_base` | A plan field set only when a fresh plan is built over a scope that already holds lane files (a workflow switch, or a re-record with no old steps): the highest `<n>` any sender used in the non-scribe lanes and their `.consumed/`. Absent (0) otherwise. |
| `payload_rounds` | `session.json` map from `agent_id` to the round that run's stretch was given (its cold route text or its `write:`). Recorded when handed out. |
| `write:` | A part of the resume `SendMessage` line, beside `deliver:`, naming the file the resumed sender writes its payload to for its round. Built by `next-action` and by `maestro-resume-target.cjs`'s fallback. A cold sender gets the path in its route text. |
| `superseded:` | An older round of a sender still undelivered, named by path only: `superseded: <file> (by round n)`. |

- **Readers match, never compute.** A checker matches by lane, sender and any `<sender>.<n>.md` (`matchesRoundFile`, `payloadWrittenSince`). With a `payload_rounds` record it accepts only `n` at least the given round; with no record it keeps today's rule, any round written since the run started. The loop-back count can move after the sender has written its file, so no reader computes an exact name from it.
- **Newest inline, older by path (F4).** When one sender has several undelivered rounds, the receiver gets the newest, compared as a number (round 10 beats round 2), inline or in `deliver:` with its round in the header. Each older round is `superseded:` by path only, and is retired at the receiver's own stop as a path delivery (no new delivery kind).
- **Scribe lane (F3).** The scribe lane keeps `.1.md`. A later round's ordinary payload there overwrites an undelivered earlier one, on purpose. Kept gap reports still move to `<sender>.<n>.md` and are skipped by delivery, the newest-round rule and the `round_base` scan. `nextFreeLanePath` checks only the live lane, so a new gap report can take a number whose acknowledged copy sits in `.consumed/`; that is the designed slot, not a break of F3.
- **Workflow switch (F12).** A fresh plan over existing lane files gets `round_base`, so its round files number above every earlier one. The review stop's round (`1 + loopbacks + doneReviews`) and next-action's printed round never read `round_base`.
- **Known edges.** A cleaned `.consumed/` can let a new number meet an already delivered copy, which `retire` renames over. A hand edit that lowers `loopbacks` is not covered.

## Delivery

`maestro-inject-agent-context.js`'s **fourth, independent block** delivers whatever is waiting for
the starting agent's BARE type in its session's own `.claude/channels/<scope>/<bareAgentType>/`:

- same-`run_id` entries are inlined verbatim as `additionalContext` and **retired** (moved to
  `.consumed/`, logged as a `kind:"channel_delivery"` entry) only when they fit the budget (`300`, below);
- anything from a different or absent run is only **mentioned** (sender, age, path), never inlined;
- except a stamped scribe-lane **gap report**, inlined whatever its run and kept (see below).

It is gated on nothing but the lane having files — a filesystem fact, not a workflow-routing one,
which is what lets a gap reach `@scribe` on a run whose workflow never wired a route to it. Two
exceptions: a team-meeting participant gets no delivery at all, so nothing is inlined or retired
(see `team-meeting.md`); and a **resumed** run (`088`) is neither inlined nor retired, because
Claude Code drops a resume's `additionalContext`. Its current-run files are handed over by path —
`maestro-resume-target.cjs` prints the newest round of each sender as `deliver:` lines, each older round as `superseded:` (by path), and the `write:` path for its round, for the orchestrator's `SendMessage` and
records them in `session.json` `resume_deliveries` — and retired at that run's own `SubagentStop`,
logged as `channel_delivery` with `via:"resume"` (see `agent-resume.md`).

## Hand-offs too large to inline (`300`)

The starting-context budget (`hooks.md`, "Starting-context budget") applies here too:

| Case | Agent gets | Lane file |
| --- | --- | --- |
| Same-run hand-off fits | inline, as before | retired at start, logged `channel_delivery` |
| Same-run hand-off over budget | its absolute path, with a Read instruction | stays in the lane; recorded in `session.json` `path_deliveries[agent_id]` at start |
| Gap report over budget | its absolute path | stays in the lane until acknowledged, as always; logged `via:"path"` |

- **Retirement.** The agent's own `SubagentStop` retires a by-path hand-off and logs it `channel_delivery` with `via:"path"`, then clears the record.
- **Interrupted run.** A restarted agent gets the hand-off once: the cut-off run's record is cleared when the new run takes the file, the file is not lost, and a late stop of the cut-off run cannot retire it.
- **Record ownership.** `recordPathDeliveries` drops another agent's record of the same file. `dropPathDeliveries` clears a stale record when a later start inlines the hand-off.
- **Known limits (from review).**
  - A cold start with no `agent_id` records no `path_deliveries`, so its by-path hand-off is not retired at run end. Its spill files share one `no-agent-id` folder.
  - A resumed agent whose hand-off is also in `resume_deliveries` is logged `via:"resume"`, not `"path"`.

## Test hints (`155`)

An implementer (`backend`, `frontend`, `mobile`) whose own success edge does not reach `@test`, but
which has a `test` agent later on its success path, still writes a `test/<sender>.1.md` file:
its test hints. `testHintRoutes()` (`handoff-routes.ts`) finds those senders. It is **never** merged
into `handoffRoutes()`, so the orchestrator can't route by these pairs. Three places consume it:

| Where | What it does |
|---|---|
| `handoff-sync.ts` | materializes the `<sender>/test` handoff files for these pairs too |
| SubagentStart (`maestro-inject-agent-context.js`) | injects `testHintRequirement()` ("write this with `HANDOFF: success`, whatever agent that route goes to") |
| SubagentStop (`maestro-subagent-log.js`) | adds the pairs to `agentPayloadRoutes`, so a missing hints file is a `missing_payload` issue |

Delivery needs nothing new: the file sits in `@test`'s lane with the run's stamp, so the block above
inlines it. The shape is hints-only (`hintsOnly`, `notHandled`, `howToRun`). Two rules hold on both
sides — the instruction and the test report: hints never set @test's scope (it plans from the
acceptance criteria and the code first, reporting `testOrigin` / `acceptanceCoverage` /
`hintsSkipped`), and hints never ask for a test framework, runner or structure the project doesn't
have (`howToRun: none: no tests for this part yet`; @test puts such a hint in `hintsSkipped`).

Unproven in practice (from one project's team meeting). If runs show implementers resumed only to
write a missing hints file, or `@test` adding a token "independent" test to satisfy `@reviewer`,
relax the reviewer's Coverage independence FAIL to a note in `plugins/maestro/agents/reviewer.md`
first. `test_origin` is self-reported; the reviewer's spot-check is the only real verification.

## Known gaps and later steps

`@test` used to end `HANDOFF: fail` on work it did not own, and the run stopped. Two cases came up:
docs that `@scribe` updates later in the same workflow, and a generated-file check that diffs
against HEAD, which nothing commits during a run. Both now go in the test report's `knownGaps`
(`issue`, `owner`, `reason`), never as a FAIL. The test → reviewer handoff carries the same list as
`known_gaps`, so the reviewer still sees them. The pre-`known_gaps` bodies are prior seeds
(`TEST_REPORT_V8`, `TEST_TO_REVIEWER_V3`). The test → reviewer body also requires the project's own
format, lint and type checks and the reported tests to run after the tester's last edit, and
`verified_tree` names the tree they ran on (`164`); its pre-`164` body is `TEST_TO_REVIEWER_V4`. An
unedited project copy upgrades through these prior seeds. `389`: the body also asks for `builder_behaviors` and a test or `untested: <reason>` for every consumers row; its pre-`389` body is `TEST_TO_REVIEWER_V7`.

To make "a later step owns it" checkable, SubagentStart appends the steps that still run after the
agent to its handoff-routing block (`Still to run after you on this workflow's success path: @reviewer
→ @scribe`). `laterSuccessSteps()` (`handoff-routes.ts`) computes them: success edges only, the same
rule as `testHintRoutes`, and bounded on a success cycle. The hook guards the call, so a script
running against an older lib skips the line instead of failing.

## Scribe-lane gap reports (`112`)

The one exception to deliver-once. A **gap report** (`isGapReport`) is a scribe-lane file whose
fenced `json` block's top-level object has a **non-empty** `skill_gaps` (or legacy
`concept_skill_gaps`) array. An empty array — the seeded reviewer/refactor → scribe payload with
nothing to report — is an ordinary payload and keeps deliver-once.

| Step | What happens to a gap report |
| --- | --- |
| Sender's `SubagentStop` (`writeStamp`) | Stamped, then renamed off the `<sender>.1.md` write slot (the scribe lane's slot in every round, `361`/F3) to the next free `<sender>.<n>.md` (`n >= 2`), so the sender's next gap can't clobber an unhandled one. |
| Any scribe's cold `SubagentStart` **in the same scope** (`144`) | Inlined **whatever run stamped it** (logged as an ordinary `channel_delivery`, once per scribe start) and **never retired**. The injected block tells the scribe to end with `SKILL_GAPS_HANDLED: <file>, <file>`. An unstamped one is only mentioned, like any unattributable file. |
| Resumed scribe | A current-run gap goes as a `deliver:` line like any file, but `retireResumeDeliveries` skips it. |
| Scribe's `SubagentStop` | `parseGapsHandled` reads every `SKILL_GAPS_HANDLED:` line; `acknowledgeGaps` retires exactly those files (gap reports only; a path-shaped or unknown name is ignored), each logged as `channel_delivery` with `via:"ack"`. Skipped for a meeting participant or owner run. |
| `SessionEnd`'s `sweep()` | Ages an unacknowledged one out at `CHANNEL_AGE_CAP_MS` like any lane file. |

A **renamed fork of scribe** (`350`) plays the role `scribe`, so it reads and acknowledges the gap reports in that lane like scribe does, and no other entry there. Gap writers (reviewer, refactor and their forks) still write to `scribe/`.

"Handled" is whatever the scribe names: an enrich-only run (no SKILL.md edit, no stamp), a "left to
enrich" remainder and a concept with no graph all count. Maestro never parses a gap's `missing`
text, and never infers "handled" from a skill re-stamp. `payloadWrittenSince` (the `087` missing-
payload check) also accepts the sender's renamed gap reports in the receiver's lane, under the same
mtime rule. Test: `test/core/scribe-gap-retention.test.ts`.

## Restoring deliveries a restart cut off (`159`)

The one exception to deliver-once besides gap reports. A resumable SessionEnd keeps the session's
directory, so the `.consumed/` copies of what it delivered survive a `claude --resume` under the same
id. A run that the restart cut off never finished, so its payload would be lost: a cold inline and a
resume's `deliver:` line both read the live lane only, and the sender would be sent to rewrite a file
it already wrote (`missing:`, task 075).

`restoreInterruptedDeliveries` (`resume-delivery.ts`) moves such a payload back into the receiver's
live lane. It runs before the lane is read, in two places: a cold `SubagentStart`
(`maestro-inject-agent-context.js`, not on a resume) and `maestro-resume-target.cjs`. Once restored, the
normal paths take over: the cold start inlines it, the resume prints it as `deliver:`.

Nothing is restored unless the session's log holds a `kind:"session_end"` line (see
`session-end-reasons.md`). Then a consumed file comes back only when none of these holds:

| Guard | The payload is NOT restored when |
| --- | --- |
| No resumable end | the log has no `session_end` line. Deliver-once is untouched in an uninterrupted session. |
| Run stamp | its `run_id` is not this session's. |
| Gap report | it is a scribe gap report. An acknowledged one stays acknowledged. |
| Other scope | it sits in another scope's `.consumed/`. Only this session's scope is read. |
| Same-name lane file | the live lane already holds a file of that name. That one is the fresher payload. |
| Written after the end | its mtime is later than the `session_end` `ts`. |
| Receiver finished since | the receiver has a labelled `HANDOFF:` run logged after the payload's mtime. An earlier round already acted on it. |
| Re-delivered | a `channel_delivery` from that sender to that receiver is logged after the end. It was already handed to the re-run. |

Known limits:

- The receiver-finished guard counts only labelled handoffs. A run that stopped with no `HANDOFF:` line never blocks a restore.
- The re-delivery guard matches on sender and receiver, not file name.
- `unretire` refuses only a same-name file in the live lane. `retire`'s `renameSync` still overwrites a same-name copy already in `.consumed/`; that predates `159`.
- The timestamp checks compare file mtime with log `ts` (in ms), so a write and an end in the same millisecond cannot be ordered.

## Worktree runs: the paths shown and the guard (`163`)

A worktree session's lanes live in the MAIN checkout (the queue and the lanes resolve there), but an
agent resolves a relative path against its own worktree, where the lane does not exist. So any text
shown to a reader names the absolute `<main_root>/.claude/channels/...` path:

| Kept as | Form | Built by |
| --- | --- | --- |
| Route write path, payload read path, skill-gap note, the `Delivered to your channel` heading | absolute in a worktree session | `channelPathFor(rel, state.worktree)` (`handoff-channels.ts`), via `payloadRoutes` → `presentedFile` |
| `deliver:` and `missing:` lines (`maestro-resume-target.cjs`) | absolute in a worktree session | `channelPathFor` |
| Stored identity: `resume_deliveries`, `retire`, `missing_payload` files | always relative | unchanged |

- Callers pass the session's `worktree.main_root`, never the project dir the hook was given. Outside a
  worktree `channelPathFor` returns the relative path unchanged, so that text is byte-identical.
- **Lanes always resolve to the main checkout (`294`).** The hooks of a session *started* in its
  worktree (a host worker) have the worktree as project folder. `channelsRoot` in `handoff-channels.ts`
  maps it through `mainCheckoutRoot`, so every writer, stamper, reader, retirer and sweep agrees;
  `hookProjectDir` and `locateSessions` still return the worktree, where the session state is. Never
  join a project folder with `.claude/channels` yourself: use this module, `channelAbsPath` for one
  stored file. `channelRootRef(projectDir, state.worktree)` supplies the root for shown paths and the
  guard, including for a worktree session with no `worktree` block yet. A Maestro project in a
  subfolder of a repo is not mapped (`mainCheckoutRoot` reads only the checkout root's `.git`).
  Test: `test/core/host-worker-main-channels-294.test.ts`.
- **Trap:** a relative route path written by a worktree agent lands in the worktree's own
  `.claude/channels`, outside the lane the receiver reads.
- **The write guard has a second base.** `maestro-channel-write-guard.js` gets the main root from
  `channelRootRef` (`worktree.main_root` in `session.json` first) and passes it as `worktreeMainRoot` to `checkChannelWrite`. The main checkout's
  own scope directory is accepted next to the project's. **`190`:** the lane base is the project root
  (`projectDir`, from `gate-project.ts`), not the cwd, so a write from a subfolder of the checkout
  resolves to the same lanes; relative targets still resolve against the cwd. Both bases use one test (`inOwnScope`): real
  paths, no symlinked `.claude/channels` or scope directory, target inside `<scope>/`. Still denied:
  another task's scope, the legacy root layout, the main checkout's other files, and a raw `..`
  segment even when it resolves into the own scope.
- Tests: `test/core/worktree-channel-paths.test.ts`; the collision case in `channel-scope-collision.test.ts`.

## Stamping and lifecycle

`SubagentStop` mints/reads the session's `run_id` (`ensureSessionRunId`, stored in that session's
`session.json` — per session since `064`, so two concurrent runs can no longer mint each other's
stamp) and calls `writeStamp(cwd, scope, bareAgentName(agentType), runId, { skip })`. The stamping rules,
all in `handoff-channels.ts`:

| Rule | Why |
| --- | --- |
| Only the **sender's own** `SubagentStop` stamps, and only files whose filename sender segment is its bare type, in any receiver's lane of its own scope (`144`). | A parallel subagent of another type can't stamp someone else's write. |
| Only **unstamped** files are stamped; an existing stamp is never rewritten. | Idempotent, and a stale stamp stays stale (see below). |
| A file in `skip` (the session's `meeting_leftovers`) that still has the same path, `mtimeMs` and `size` is left unstamped. Once rewritten, it is stamped as usual. | The `run_id` lasts the whole session, so without this the sender's next workflow run would adopt a team-meeting participant's leftover as its payload. A snapshot comparison, so it doesn't depend on clock or mtime granularity. |
| A team-meeting participant's `SubagentStop` doesn't stamp at all. | See `team-meeting.md`. |
| A file written by an agent killed before its `SubagentStop` stays unstamped. | It is then treated like a foreign-run file: mentioned, never inlined. |

**Worktree runs (`104`):** the auto-mode classifier denies an agent's channel write intermittently
(the Maestro guard itself allows `.claude/channels/`). So in a worktree run the orchestrator does not
resume the agent to retry; it writes the missing channel file itself from the payload in the agent's
final message (the `handoff-issues` worktree note) and names the path in the receiver's prompt. A file
written after the sender's `SubagentStop` is unstamped, so the receiver is told the path rather than
having it inlined. `223`: that unstamped file is now also what resolves the warning. `fallbackDeliveries` (`resume-delivery.ts`) lists a lane's unstamped files, and `handoff-issues` and `maestro-resume-target.cjs` count them next to the stamped ones in `dropResolvedMissingPayloads` (still only a file newer than the warning, `156`). The post-mortem calls `payloadDeliveredAfter` and no longer reports `missing_payload` for a stop whose named files were delivered afterwards; a stop where nothing was delivered still reports it. The note applies to a Docker worker as well as a worktree, and tells the orchestrator to do it quietly (no stop, no question to the user). Cause found in task 219's log: the write was refused by the permission classifier, not a Maestro hook; the orchestrator's fallback file was unstamped, so nothing ever resolved the warning. Code Mode: a channel-only agent (reviewer, refactor) may run read-only checks in a `REPL` snippet (`confinedReplRefusal` in `repl-code.ts`: literal test, lint, typecheck and read-only git commands) and call `tools.Write` for its channel file; any other write or process stays refused, and a meeting participant keeps the strict check. A refused `tools.Skill` call names each injected skill's `SKILL.md` to Read instead (`358`; `guard-design`). The reviewer ends `HANDOFF: blocked`, never success, when a required check could not run. Known over-refusals of that read-only allow-list (default-deny by design, each pinned as refused in `channel-only-repl-223-round7-sweep2.test.ts`): `git describe`, `whoami`, `node`/`pnpm`/`just` `--version` or `list`, `pnpm exec <tool> --version`, `sed -n`, `ls -l`, `find`; a confined agent uses Read, Grep or Glob instead. Still owed from the host: the live Docker-worker check (see the task 223 notes); the fixture in those notes is not a live capture. The SubagentStart worktree block also tells worktree subagents their shell starts in
the main checkout (use `pnpm --dir`, `git -C`, no `cd`). Test: `test/core/worktree-channel-delivery.test.ts`.

**The allow rules (`139`, corrected by `197`).** `permissions.allow` holds two channel rules, one per file:
`Edit(/.claude/channels/**)` in the committed `.claude/settings.json` (portable, anchored), and the
machine-specific `Edit(//<main checkout real path>/.claude/channels/**)` in the gitignored
`.claude/settings.local.json`. The `139` rule was `Write(...)`, which never matched: file rules are
checked as `Edit`, and a single leading slash anchors at the session's PRIMARY working directory, so a
worktree session did not cover the main checkout's absolute paths (`163`). Installers remove the legacy
`Write` rule from both files, migrate a leftover absolute rule out of `settings.json`, and add
`**/.claude/settings.local.json` to the `.gitignore` `# Maestro` block; uninstall and `--purge` cover
both files (`addChannelAllowRules`, `channelLocalAllowRule`, `localSettingsPathFor`,
`removeChannelAllowRule`, `mainCheckoutRoot`, `channelAllowRules`). The payload instruction and the
worktree block tell agents to create a channel file with `Write` (it makes the folder), never `mkdir`
in Bash, which no rule covers. The `104` and `139` denials are inferred to come from the dead `Write` rule; not reproduced against a live classifier. **Evidence is one clean run, not
proof:** the denial was intermittent (tasks 101, 102, 137), so a worktree run with the rule in place
whose channel writes were all allowed (task 139, via an equivalent absolute rule in
`settings.local.json`) is consistent with the fix but cannot show it. The orchestrator-writes-it
fallback above therefore stays, and `handoff-issues` drops a `missing_payload` whose files are in
their lane stamped with this run's id (a resumed agent's earlier file) instead of reporting NO PAYLOAD.

A skipped leftover stays in its lane, is reported as unstamped (mentioned, not inlined) and is aged
out by `sweep()` like any other file. `unstampedFilesOf(projectDir, scope, sender)` is the snapshot
`closeMeeting` takes to build `meeting_leftovers`.

`SessionEnd`'s `sweep({ scope, reason })` retires **only the ending session's own** `<scope>/.consumed/`
outright (`144`) on a final end. On a resumable `reason` (`159`) that `.consumed/` is only aged out
like every other scope's, because the same session id may come back and restore from it. Then, across
every scope and the legacy layout, ages out anything past
`CHANNEL_AGE_CAP_MS` (14 days) — age-out is scope-blind because it depends only on the file's age.
Empty dirs are pruned after a 1-hour grace. Unlike the per-session files, a lane is **not** deleted at
`SessionEnd`: an undelivered, in-cap lane file (e.g. the scribe's, when no scribe ran) survives on
purpose — that is what lets a gap reach `@scribe` on a later run. The `SessionEnd` hook and the
delivery hook re-export the SAME `sweep()` from `lib/maestro-session.cjs`, so they cannot disagree
about "too old".

## Things that bite

- **A channel file's stamp, not its mtime, decides whether it's "this run".** `writeStamp` only
  stamps a file left **unstamped** by `SubagentStop` — a file stamped with a stale `run_id` stays
  stale forever, on purpose: `SessionEnd` deletes the session's directory, so the next run
  necessarily mints a new `run_id`, and a stamp minted in an abandoned run must never be mistaken
  for the current one. If a delivery that should have inlined is only being *mentioned* instead,
  check the `run_id` in the file's first line against the live session's, not when the file was
  written.
- **Retiring a channel file is the hooks' job alone — `SubagentStart` on a cold start, the resumed
  run's `SubagentStop` on a resume (`088`), the scribe's `SubagentStop` ack for a gap report (`112`)
  — never delete one by hand or from a script.** Retiring
  before the receiver has actually seen the file is the 085 bug. `retire()` moves a delivered file to `.claude/channels/<scope>/.consumed/<receiver>/`; it is
  never removed outright until `SessionEnd`'s `sweep()` ages it out (14 days). A delivered-but-then-
  failed agent's payload is recoverable for that window rather than gone the moment it was read.
- **A scribe that omits `SKILL_GAPS_HANDLED:` gets the same gap again on every later run** until
  the 14-day cap — by design, not a retirement bug. The instruction is in the injected delivery
  block, which a resumed scribe never sees (`088`), and since `114` also in the scribe report seed
  (`SCRIBE_ENDING_NOTE`) and the scribe agent file, which a resume keeps.
- **The desktop app surfaces both halves of this mechanism read-only (`037`)**, and neither surface
  writes back into it. `/session-log` renders a delivered payload on the *receiving* instance's Input
  panel from the `channel_delivery` log entry — see `log-view` in `apps/maestro/.claude/skills`.
  `/maestro` lists undrained lanes (files still sitting in `.claude/channels/`, not yet delivered)
  via a read-only `pendingLanes()` in `handoff-channels.ts`, splitting current-run from stranded off
  the same stamp described above; each lane is labelled `<scope>/<receiver>` (`legacy` for
  `scope: null`). `/agents`' Interactions pane (`agents-view`) labels each route's
  lane path but edits only the resolved `handoff_details` template, never the channel file itself.
