# The HANDOFF contract

A subagent has no static knowledge of its handoffs. On the **first** run of an `agent_id`, `SubagentStart` (`maestro-inject-agent-context.js`) injects four blocks from its active-workflow instance (a resumed run: `agent-resume.md`):

1. **Skills.** `loaded_skills`: load each one first with the `Skill` tool. `referenced_skills`: load one only if the task involves its logic. Loaded for any matched instance wins over referenced. **An id outside the repository root's `.claude/skills` gets a note to `Read` the file (`061`)**: the Skill tool indexes only the root plus installed plugins, so a monorepo skill elsewhere answers "Unknown skill" (`resolveProjectSkillPath`/`isRootSkillPath`, `core/skill-resolve.ts`).
2. **Routing lines**: the labels this node may emit, `success` (when a success edge leaves it, resolved _through_ non-agent nodes to the next agent) plus each labeled `condition` edge. Unlabeled condition edges are not routable and are skipped.
3. The instruction to **end the final message with exactly one `HANDOFF: <label>`**, a condition label copied whole, parenthetical included (`198`), never one from another workflow, agent file or template.
4. **The payload protocol per route**, below.

The route walk is `handoffRoutes()` in `lib/maestro-session.cjs`, shared with the install-time sync. Which parts stay inline when the context is over budget (`300`): `hooks.md`, "Starting-context budget". Routing lines, the `HANDOFF:` instruction, payload file names and the shared agent-style text (`415`, `AGENT_STYLE` in `writing-style.ts`, first run of a workflow step only, never on a resume, meeting, owner run or off-workflow agent) always do.

## The payload protocol, resolved across three tiers

The protocol is the JSON shape the sender must **write to its channel file** (`036`), `.claude/channels/<scope>/<receiver>/<sender>.<n>.md`. One pure `resolveHandoff()` (`core/handoff-resolution.ts`) serves the hook and the app:

| Tier | Source | Editing surface |
| --- | --- | --- |
| 1 | the project file `.claude/handoffs/<sender>/<receiver>.md` | `/agents`' **Interactions** pane (also drops that pair's `syncedFrom`) |
| 2 | the machine-wide row in `~/.claude/maestro-handoff-defaults.sqlite` | `/templates`' **Handoffs** tab |
| 3 | the `SEED_HANDOFFS` constant (`core/handoff-seeds.ts`), compiled **inside** `lib/maestro-session.cjs` | none; edit the source |

- **The seed tier is a real source:** the sqlite bundle is `require`d in a try/catch, so on a `node` older than 22.5 the seed answers.
- **`--checkout-seeds` (`171`).** The global tier is machine-wide, so a sync that reads it can copy another checkout's body. The installer flag (`pnpm refresh:runtime` passes it) takes tier 3 for a checkout's tracked `.claude/handoffs/` and never opens tier 2.
- **A middle tier exists only if its bundle is where the running hook copy can `require` it.** `lib/maestro-handoff-defaults.cjs` and `lib/maestro-report-defaults.cjs` must stay `STATIC_ASSETS` (`035`): without them the project copy silently skips the global row (and a report has no seed at all).
- **Renamed forks (`350`).** `resolvePairProtocol` (`handoff-payload.ts`) tries `handoffCandidates` in order: the pair itself, then the pair with a renamed fork's role (its template's bare name, `roleOf`), sender side first, then both. Each candidate goes through all three tiers before the next, so a project file for the fork's own pair wins. The channel file keeps the fork's own names.
- Both ends are **bare** agent names (`maestro:test` → `test`), so the id `"<sender>/<receiver>"` is the project file's path. A route with no protocol gets the routing line and no payload.
- Protocols never live in `maestro.json` (its app/skill byte-identical invariant) nor in agent files. See `global-stores` and `agents-view` in `apps/maestro/.claude/skills`.

## What the orchestrator does with the line

`success` continues the success path. A label matching a condition edge routes to that edge's target: resuming it when `maestro-resume-target.cjs` finds a completed run (`039`), else a fresh `Task`. A missing or unknown line is never silently `success`.

**Label normalisation (`183`).** `normalizeHandoffLabel` (`core/handoff-label.ts`) strips surrounding quotes (straight and curly), trailing `. , ; : !` and a trailing closing tag such as `</result>` (`357`), and a trailing payload note (`453`): `(payload: <path>)`, the path bare or in backticks, or a cut-off `(payload`, so `success (payload: x)` routes as `success` at the hand-back gate, the stop judgement and the next action. `(payload)` with no colon and any other parentheses stay. Inner text is compared exactly (case-insensitive). `maestro-subagent-log.js` reads the label through the same `lastHandoffLabel`.

**Near-miss labels (`198`).** Only when no edge matches exactly, `resolveHandoffRoute(label, routes, verdict?)` (`core/handoff-route.ts`) looks for ONE edge the label names, e.g. `FAIL: backend code` for `FAIL: backend code (a test exposes a defect)`.

- **Verdict class.** A label starting `FAIL` sees only FAIL edges, any other only non-FAIL edges. With no verdict prefix, the report's verdict is the tiebreak. `success` is a target in one case only, below.
- **A repeated prefix (`457`)**, `HANDOFF: HANDOFF: <label>`, is read as one, for every label (`normalizeHandoffLabel`).
- **The success receiver's bare name (`457`)**, `HANDOFF: reviewer`, is a near miss of `success`: only with a SUCCESS verdict, when the whole label is that name, the step has one success receiver and no condition edge leads to it. Otherwise it stays unrouted. `edge` is then `success`, and the plan moves along the success edge.
- **A fit**: the written text (verdict prefix and edge punctuation stripped) is a word-boundary prefix of the edge's text, or names that edge's receiver as a whole word.
- **One fit** → `near`: a non-blocking `near_miss` issue; `handoff-issues` prints `routed <written> -> <edge>` and the orchestrator follows that edge. **Two or more** → `unrouted` with `candidates`. **None** → `unrouted`. It stops and asks whom `stop handoff-issues` names (the manager first in an epic) on both. A later non-blocking settle of the same agent id (a clean label or a near miss) clears that agent's `unrouted` issues; its other kinds and other agents' issues stay (`settleHandback`, `453`).
- **The payload follows the resolved edge** (`checkPayload`, `expectedLoopbackPayloads`, `maestro-resume-target.cjs`). A `near_miss` never hides a `missing_payload`, and that issue keeps the `edge` it was routed by (`457`).
- **Limits.** No fuzzy scoring: a typo, a reordered label or a bare `FAIL` is not guessed. Only the sender's edges in the ACTIVE workflow count; with no recorded workflow nothing is judged.
- **`blocked` differs by path.** The stop check tests the exact `blocked` label first. The resume-target path (`resolvedEdgeLabel`) does not, so `blocked` can resolve there as a near miss of an edge such as `blocked: needs credentials`. No test covers it.

### The short reply (`425`)

A workflow agent's final message is a plain-text reply of at most 500 characters, resumed runs included: `verdict:` (SUCCESS or FAIL; the scribe has none, the reviewer keeps BLOCKED), `result:`, `checks:`, `not run or failed:`, `doubts:`, `SKILL_GAPS_HANDLED:` (scribe, when it applies), and `HANDOFF:` last. Doubts, failures, and failed or skipped checks do not count toward the 500 characters (`430`): each is one short line, only when it could change a decision, and a failed or skipped check is always named. Only facts new to the main session (`433`): `result:` is one sentence on the outcome, `checks:` only checks, every heading kept; a failure, skipped check or doubt the main session already has (its prompt, the task file, the agent's earlier reply) and unchanged is named in a few words (`known: <test file> (2)`), a new or changed one, or one known only from a handoff file, gets one self-contained line (what, why, what is needed); a point found fine is no doubt, and the full suite left to the landing is never mentioned. The orchestrator names the known failures and open doubts in each dispatch prompt. Two cases may exceed 500 characters: a refused handoff-file write (the reply then carries the payload), and a `blocked` or unrouted `partial` ending. The detail lives in the handoff files. `more:` is no standing field (`428`): every format adds `more: <receiver>/<file>` (the handoff file under the task's channel scope, then its `.consumed/` folder once delivered) only when a fact that could change a decision is missing from the reply. This holds for the seeded reports (the pre-`430` and pre-`433` bodies stay as prior seeds), the bundled reviewer and refactor agents and the project's cold reviewer. The builder and test agent files state the limit and the fields in one line, and the scribe never lists files it checked and left unchanged. The main session (orchestrator) writes its review file and done report from the replies, and reads a handoff file only on a `more:` line. The shared style line (`AGENT_STYLE`, `writing-style.ts`) states the limit for a subagent's final reply only.

### Verdict and HANDOFF must agree (`083`)

A reply `verdict: FAIL` with `HANDOFF: success` is **invalid**; the routing block and the report seeds (`VERDICT_HANDOFF_NOTE`, `report-defaults.ts`) say so. `checkHandoff` (`core/handoff-check.ts`) judges every workflow agent's final message: a **missing** line or a **contradiction** goes on the log entry (`handoff_issue`), into `session.json` `handoff_issues`, and out as a `systemMessage`. The orchestrator runs `maestro-task-status.cjs handoff-issues` after each subagent returns (it prints and clears the list) and routes deliberately or resumes the agent for a corrected line. Agents on no workflow instance and meeting participants are never judged.

**The scribe's ending rule lives in its reply (`114`)**, since it carries no verdict and a resumed scribe never sees the routing block: `SCRIBE_ENDING_NOTE` and the scribe agent file. `SKILL_GAPS_HANDLED:` first (when gaps were acted on), `HANDOFF:` last; `success` when the docs are done even with skipped steps, else a routed condition label or the deliberately unrouted `partial`.

### Defect, or blocked on the user

- **A code defect** takes its condition edge back to the implementer. The default and Tests seeds wire `@test → <impl>` (`FAIL: a test exposes a code defect`, split per agent for fullstack; none in tdd, where failing tests come first).
- **A problem only the user can fix** (a port in use, missing credentials) ends `HANDOFF: blocked` (`BLOCKED_LABEL`). With no `blocked` edge, `checkRoute` returns kind `blocked` and `handoff-issues` prints `BLOCKED on the user`. In an epic with a live manager the orchestrator sends the manager a `report` first; the manager acknowledges it only after answering (`304`), and the worker resumes the same agent once a host step is confirmed. Otherwise it tells the user what to do and resumes the same agent.
- **Work left is not blocked (`453`).** A `blocked` reply that names no setup or environment problem, only work left to do, is resumed with the remaining work and told to no one; when in doubt it is blocked. The builder agents say so, and that a ticket point which cannot be built as written ends `partial` naming the point and the choices, never `blocked`.

### Seeded follow-up routes (`227`, `239`)

Seeded edges reach only a **new** seed. An existing project gets them through `/update-workflow`, or through the `offers` of `maestro-workflow-drift.cjs` in `maestro-update` step 8 (an update never rewrites workflows). An offer appears only when the workflow has the steps involved and no condition edge already joins the two.

| Route | Label | Bound |
| --- | --- | --- |
| `scribe` → `test` (`default`, `tdd`, `Tests`) | `test change needed that scribe cannot make` (`SCRIBE_TEST_FOLLOWUP_LABEL`) | once per task |
| builder → `test` | `PARTIAL: a test file or test run the <builder> could not write or make` | once per task (`partialRequest` in `<builder>/test`) |
| `scribe` → builder | `PARTIAL: a code change or published plugin doc the scribe may not make`, plus ` (<builder>)` when the workflow has several | once per task (`first_request_this_task` in `scribe/<builder>`) |
| builder → `reviewer` | `a fix asked for after the review (by reviewer, refactor or scribe) is done: re-review` | one re-review per request (`fixes_requested_after_review` in `<builder>/reviewer`) |

The builder rows (`builderFollowupRoutes`, `builder-followup-routes.ts`, the one spelling of the labels) are seeded in `default` and `tdd`, not in `Tests` or the infra-only `default`. The bounds are in the handoff details and the template, not a runtime counter.

The scribe picks its label by the files that must still change: only test files → the `@test` label; any other file → the builder label; neither edge → `partial`. Where the builder edge exists, a bare `partial` is a near miss of it, so a scribe with a second need ends `success` and reports a known gap.

**Broken tests go to @test (`438`).** A builder's payload to `test` carries `brokenTests`, grouped by why the tests fail (old rule, new rule); its reply gives only their count. A failure it can't explain is its own defect to fix. In a workflow with a builder and no test step, the builder fixes the tests it breaks; no shipped workflow has that shape (checked on the project's `maestro.json`: every builder workflow has a `test` node).

**Listed broken tests before the test step (`453`).** A cold or human review that runs before the workflow's test step may go on when every failing test is one the builder listed with a reason; the review file shows them as expected failures, never green, and the run is reported not green. The orchestrator copies only that list and the builder's test run (command, result, tree) to `.claude/maestro-tasks/<task>.broken-tests.md` and gives the cold reviewer that path (`broken_tests` in the paths-only overlay, `PATHS_ONLY_PAYLOAD`); an older four-path overlay counts as the generator's own (`PREVIOUS_PATHS_ONLY_PAYLOADS`). After the test step every failing test blocks; @test checks each reason against the ticket, the final reviewer the changed assertions.

**After a cold review fix (`457`).** The fix can break more tests, so a builder that hands it back (a condition edge from a builder to a paths-only step, `brokenTestsRefreshRoutes`) writes its whole test payload again in that run, `brokenTests` and its test run included, even when nothing changed. The orchestrator remakes `<task>.broken-tests.md` from it, and @test finds the newest list in its lane. A payload not written again is a `missing_payload` issue with `non_blocking: true` (`checkBrokenTestsRefresh`): `handoff-issues` names the file (`TEST PAYLOAD not written again`), and the route stays the cold re-review. The orchestrator resumes the builder before that step starts, for both payloads: a hand-back without the cold review payload in the same run is a blocking issue, and one made after the cold re-review routes to another cold round. Every reader asks `isBlockingIssue`, never the kind.

## Reading the hand-back from the transcript

**The line may arrive in a tool call (`078`, `087`).** Current Claude Code ends every subagent with `SubagentHandback({message})`, and then the `SubagentStop` payload has no `last_assistant_message`. `handbackHandoff` (`core/handoff-label.ts`) recovers the label from the transcript, matching every tool in `HANDBACK_TOOLS` (`SubagentHandback`, `SendMessage`).

**The hook waits for the flush (`124`).** Claude Code fires `SubagentStop` **before** it writes the final hand-back line to `agent_transcript_path`. `awaitHandback` re-reads every `HANDBACK_POLL_MS` (100 ms) for up to `HANDBACK_WAIT_MS` (3 s; `MAESTRO_HANDBACK_WAIT_MS` overrides, the test suite sets 0). It stops early once any call of the current run is present (a labelless one is a real `missing`) or the file cannot be read.

**Only the current run's hand-back counts (`151`, `153`).** A resumed agent's transcript still holds the previous run's call. Two rules:

- A run opens on a non-`tool_result` user entry whose `promptId` differs from the current run's and that is not a bare `isMeta` entry without the coordinator origin. A resume prompt is `type:"user"`, `isMeta: true`, `origin: {kind: "coordinator"}` with a NEW `promptId`; a string `isMeta` reminder after the hand-back is not a boundary. Entries with no `promptId` open a run on any non-`tool_result` user entry that is not `isMeta`-only.
- A hand-back or file-writing call whose `timestamp` is older than this run's last `kind:"dispatch"` log entry (`runStartedAt`, 1 s slack) belongs to an earlier run, even if the resume prompt is not in the file yet. On timeout the result is `missing`, never the old label.

Limit: with no dispatch entry or no entry timestamps, an unflushed resume prompt is not detected and the earlier run's hand-back is kept. Fixtures with a hand-back timestamp must be dated after the test's own dispatch (`handbackTranscript` uses 2099).

## Interim stops are judged at the run's final stop (`160`)

A workflow agent can stop to wait on background work and be resumed, so one run is several stops. A stop with no hand-back can also be the last one, so the judgement is deferred, never dropped. The `SubagentStop` input has nothing that says "interim"; the transcript decides.

**`isInterimStop`** (`handoff-label.ts`) is true when the current run made no real hand-back call after the bounded wait. A real hand-back is:

- a `SubagentHandback` call (any text);
- a `SendMessage` with an uppercase `HANDOFF: <label>` at the start of a line (a leading quote is tolerated, `UPPER_HANDOFF_LABEL_RE`);
- a malformed line: a whole line that is `HANDOFF`, an optional colon and one word, trailing punctuation, backticks and asterisks tolerated (`MALFORMED_HANDOFF_LINE_RE`). It is final and flagged `missing` at once.

Any other `SendMessage`, including prose that mentions the handoff, is a progress note. An unreadable or absent transcript means "cannot tell": judged at once, no marker.

**The log marker.** The `kind:"handoff"` entry gets `interim: true` (absent otherwise, never `false`) and `settles_in_log: true` (`169`), no `handoff_issue`, and `status`/`label` stay `unknown`/null. No `systemMessage`, and no channel stamp at the stop: a stamp refreshes mtimes, which would let a stale file pass the payload check later. Once a late hand-back lands, `maestro-resume-target.cjs` stamps that run's files (`stampLateHandback`, `resume-delivery.ts`), unless its missing payload was already reported or the agent was dispatched again since (`457`).

**Orchestrator response.** An interim stop is not a route: resume the same agent with the remaining work, never start the next step, and say so in one line.

**Deferred judgement.** The stop writes `session.json` `pending_interim[agent_id] = {ts, agent, agent_id, transcript_path, run_since, cwd, scope}` (`interim-stop.ts`). What settles it:

- **Resumed:** its next `SubagentStart` clears its marker, and every other marker gets `moved_on: true`. A helper such as Explore, a meeting or an owner run never counts as moving on; a workflow agent started inside another agent's run does (limit).
- **A repeat interim stop** without a resume refreshes the marker but keeps `moved_on` and `seen`.
- **A judged stop** clears the marker and judges itself.
- **`handoff-issues`** first RE-READS each marker's transcript (`landedHandback`, from `run_since`). A hand-back flushed after the wait settles it through the same judgement as an on-time one (`judgeLandedHandback`: line, verdict, route, payload). Otherwise a marker with `moved_on` or `seen` becomes a `missing` issue; the rest print "not flagged yet" and get `seen: true`. `next` settles the same way (`457`). `plan-step` settles only the landed ones (`settleInterims(state, false, true)`, `landedOnly`); every other marker stays as it is.
- **`handoff-issues --final` (`203`)**, after the path's last agent step, settles every marker as `missing` at once. `done` refuses (exit 1, nothing marked) while any marker is pending, naming the agent and the command.

Limit: an agent resumed only after the orchestrator dispatched another one is flagged in the meantime, and that flag is stale.

**The settle record (`169`).** Each settlement appends one `kind: "interim_settled"` line to the log (`logSettlements`, `interimSettleEntry`) with `agent`, `agent_id`, `stop_ts`, `settled_as` (`missing`, or `late_handback` for a hand-back that landed later, valid or not), `label`, a late hand-back's `verdict` (`457`: `next` rebuilds the report from this line, and a label can route by its verdict) and, when the judgement found one, `handoff_issue`.

**One reading of a late hand-back (`457`).** `withLateHandbacks` (`late-handback.ts`) folds a late hand-back into its interim stop, as the `handoff` entry the report would have left on time, at the stop's place in the log. The resume check (`latestWorkflowHandoff`), the restart restore (`lastFinishedRunAt`), the still-running check (`stillRunning`) and the run metrics (`buildRunRecord`) read the log through it. Given the session state, it also folds a pending stop whose transcript holds the hand-back though nothing settled it yet (the resume check, the restore and the metrics); `plan-step` settles such a stop first, as `next` does, and leaves every other marker as it is. A new reader of a logged label uses it too. Two readers keep the interim stop and its settle record apart, and take the label from the record and the status from `handoffStatus` (`text.ts`: the label and the `edge` its judged issue kept): the post-mortem digest and the desktop log view's run card (`buildInstances`). Until something settles the stop, both show it as it was logged.

**How the post-mortem digest reads an interim last stop**, in this order:

| Log holds | Digest outcome |
| --- | --- |
| an `interim_settled` line for that `agent_id` after the stop (log order, not timestamps) | the record: `missing HANDOFF`, the judged kind, else its label |
| no such line, but the stop has `settles_in_log: true` or the log has any `interim_settled` line | `interim stop, not settled yet`: Pending, not a Problem |
| neither (a log older than `169`) | inferred `missing HANDOFF` |

A judged issue on a run's final stop is that run's outcome. Only the last stop of a resumed run counts, so a later clean hand-back supersedes an earlier judged one.

## A payload route must be written (`087`)

`missing_payload` (`checkPayload`, `handoff-check.ts`): the label names a route whose pair resolves a protocol (`payloadRoutes` in `core/handoff-payload.ts`, shared with the injector), and the sender's channel file for that receiver was not written **during this run**.

- **"This run" starts at the agent id's FIRST `dispatch` log entry** (`agentRunStartedAt`, `160`; 1 s mtime slack, `payloadWrittenSince`), so a payload written before a resume counts. The transcript boundary keeps the LAST one (`runStartedAt`). With no dispatch entry, the file merely existing counts. The sender's next-numbered file (`test.2.md`) counts too.
- It runs only when `checkHandoff` and `checkRoute` found nothing, never for an interim stop, and never for a **resumed run that wrote no file** (`runProfile`, `153`): that run only re-verified. Known limit: only `EDIT_TOOLS` count as writing, so a resumed run that changes files through Bash reads as re-verify-only and its skipped payload is not flagged.
- **Response.** The orchestrator **resumes** the sender to write the named file; it never skips it or dispatches the receiver without it. When the write is denied in a worktree run, it writes the file itself from the payload in the sender's final message; when that holds none, it resumes the sender for the payload JSON, never inventing one.
- **Receiving side (`088`).** `maestro-resume-target.cjs` records the issue (and prints `missing:`) when a loop-back's expected payload is not in the target's lane, whether the target is resumed or cold.
- **What resolves it (`139`, `156`).** `handoff-issues` and `maestro-resume-target.cjs` drop a `missing_payload` whose files sit in the lane stamped with this run's id **and** were written at or after the issue's `ts` (1 s slack). An earlier run shares the run id, so its payload must not resolve it. An unreadable mtime or an unparseable `ts` never does.
- **After a restart (`159`)** `restoreInterruptedDeliveries` moves a cut-off run's delivered payload back into the lane (`channels.md`). A `missing:` line then means the restore skipped that file or the sender never wrote it.

**The orchestrator never sees the payload (`036`)**; its job is routing only. One exception: a **skill step** has no `SubagentStart`, so if it needs the upstream payload the orchestrator reads `.claude/channels/<scope>/<downstream receiver>/<upstream sender>.*.md` itself, **without retiring it**, and the downstream agent still gets its delivery.

## Condition edges from a review node

**Orchestrator-driven, not HANDOFF-driven:** no subagent emits a line there.

- **`human review`.** The orchestrator summarises and asks with `AskUserQuestion` (`Approve` / `Request changes`; plain text when that tool is unavailable or fails). The review file's path is the FIRST line of both the Approve preview and the printed summary, and a shortened digest ends by saying the full text is in the review file. A correction is dispatched to the agent the `condition` edge points at (`human requested code corrections` → `@backend`), never edited in its own context. Only the seeded infra-only `default` has this node (`buildInfraWorkflow`, `seed.ts`).
- **`manager review` (`132`).** The verdict comes from the epic's manager: `review-gate.md`.

## This repository's Backend test-fix loop (`167`)

Project-local, not in the plugin; it stops a loop where each fix patches one rule and @test finds its neighbour.

- `.claude/handoffs/test/backend.md` carries `defectClass` and `sameClassProbes`; @backend fixes the whole class in one round.
- `.claude/handoffs/backend/test.md` carries `grammar` (accepted forms, rejected forms, one example of each) when the change classifies free text; @backend writes it before coding.
- A `test -> refactor` condition edge fires when the new `defectClass` equals that of the previous two backend rounds. @test records it in its own ledger, `.claude/channels/<scope>/defect-classes.md` (`round <n> | <defectClass>`), and quotes the three values; not in `.consumed/`, which `SessionEnd` can sweep. `416`: the ledger ages out after 14 days and goes with its task's folder once the task is finished (`channels.md`). The pair has no handoff file, so no payload is required.

## Things that bite

- **A hand-back the gate refuses (`275`) is not the run's hand-back.** The stop hook, the digest and `handoff-issues` skip it; the corrected call is judged. Rules and the refusal cap: `hooks.md`, "Hand-back gate".
- **Anything `.md` under `agents/` is discovered as an agent**, with **All tools** when it has no frontmatter, so never keep protocols there.
- **To add a pair *that Maestro ships*, add a key to `SEED_HANDOFFS`** (a pair only *this machine* needs is a Create on `/templates`' Handoffs tab), then run `pnpm --filter maestro build:plugin-libs`, or the hook reads the old bundle. Editing an *existing* seed body also needs its previous text in `PRIOR_SEEDS`, or every machine that already opened the global store silently keeps the old one.
