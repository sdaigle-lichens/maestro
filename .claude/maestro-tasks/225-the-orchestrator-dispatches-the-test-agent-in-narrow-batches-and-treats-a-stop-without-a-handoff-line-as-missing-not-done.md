# The orchestrator dispatches the test agent in narrow batches and treats a stop without a HANDOFF line as missing, not done

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Three guidance changes to the orchestrator's Step 3 (the published orchestrator template and the rendered STEPS region of this project's orchestrator skill), plus one rule in this project's own test agent and one in a developer concept skill. All of it is text: no workflow edge, no new mechanism.

(1) **An interim stop is resumed with the remaining work.** Seen live in the task 214 Docker worker post-mortem (2026-12-03): the test agent ran out of room and stopped without a HANDOFF line several times. The template already handles a missing HANDOFF line (Step 3, the `handoff-issues` bullet, from task 203: never default to success, resume the agent or pick the matching edge, tell the user). Extend that bullet with one sentence, do not add a second rule: when the agent stopped part-way (it says or shows that work remains), resume the same agent with `SendMessage` and the remaining work, rather than treating the step as done or starting the next step. Keep it general: the template ships to every project and many workflows have no test step, so do not name the test agent there. First confirm what "ran out of room" was in 214 if the evidence allows (context, turn limit or output length) and record it in the task notes; if it cannot be told, say so.

(2) **The test agent works in focused passes.** In this project's own test agent (`.claude/agents/test.md`, not published), add a short rule: work one test file or one concern at a time, run it, and end with a HANDOFF line before the context runs out, naming what is left if anything is. Do not add per-step multi-dispatch to the template: a success-path step is one task node and one agent, and several dispatches of one step would make the resume lookup (by agent type) and the single channel payload to the next step ambiguous.

(3) **A blocked stop in an epic goes to the manager first.** The template's `blocked` rule (an agent hit a setup or environment problem only someone outside it can fix) says today: stop, tell the user, resume the agent after they confirm. For a session whose task belongs to an epic with a manager (`maestro-epic.cjs of` prints a slug), the orchestrator first sends the manager a report naming the blocked agent, what it needs and why, and waits for the manager's answer (a `[manager message]` line for a containerized worker). The manager resolves an environment problem it can fix without doing task work, or relays it to the user; the manager never does the task's own work (the manager skill's rule that it never implements a task stands, so a missing source or test file is not something it writes). A session with no epic manager keeps asking the user as today. The manager's message is never the user's approval.

(4) **Update the guard sentence once task 228 has landed.** Template Step 3's approvals paragraph says a command the guard cannot read, "such as a script file the session wrote, gets past it". After task 228 a file run through an interpreter is judged; reword it to the limits that remain (a command built from pieces, code a test runner executes without naming its file), matching what 228 wrote in the maestro-architecture skill.

(5) **The backend agent checks the hand-written scripts too.** In the project's own developer concept skill that covers the plugin's generated libs versus its hand-written scripts, add one rule for the backend agent: before concluding that a subcommand or option does not exist, search the hand-written and built scripts under the plugin as well as the TypeScript entries (in task 221 the backend wrote a wrong subcommand name in the manager skill because a search of the entries missed one defined in a hand-written script). The backend instance in `.claude/maestro.json` loads no skills up front and lists `plugin-libs-parity` among its referenced skills: put the rule where the backend actually reaches it, and say in the task notes which skill and why.

(6) **A missing payload seen again after task 223.** In the task 233 Docker worker (2026-12-05), the handoff check flagged `missing_payload` twice although task 223 was meant to let a Docker worker's subagents write their channel payloads, or have the orchestrator's fallback hand them over without a stop. First find out from that evidence (the epic's post-mortem notes; the worker log is gone, so say if it cannot be told) whether the agent never wrote the payload, wrote it to the wrong place, or the orchestrator did not use 223's fallback. If the template's guidance on the fallback is what was missed, tighten that one bullet; if it is a code defect in 223's path, record it in the task notes as a follow-up for the manager instead of fixing it here. This is not a payload-timing rule.

(7) **Sequencing: the scribe runs on final code, and a change after the review is re-reviewed.** In task 233 the reviewer ran before a later fix to the image tag, and the scribe was dispatched in parallel with a backend fix, so the review did not cover the final code and the docs could describe code that changed under them. Add to template Step 3, as guidance: start the documentation step only once the code steps it describes are final (no code step still running or pending a fix loop); when a code change lands after the review step has passed, route back to the review step for a re-review before the documentation and landing steps. Keep it general (no agent names); a workflow edge for the re-review is a separate task (239) and this guidance must not depend on it.

Do not add a payload-timing rule: the SubagentStart hook already injects the payload requirement on every pass. Includes the template edit, the patch version bump, regenerated libs, refresh:runtime mirrors (STEPS region included), the parity test and any test that pins the edited template text.

## Acceptance criteria

- [ ] The template's existing missing-HANDOFF bullet gains one sentence on an interim stop (resume the same agent with the remaining work, never treat the step as done); no second rule is added and the test agent is not named in the template
- [ ] What "ran out of room" was in task 214 is recorded in the task notes, or that it cannot be told
- [ ] `.claude/agents/test.md` tells the test agent to work one test file or concern at a time and to end with a HANDOFF line naming what is left before its context runs out
- [ ] The template's `blocked` rule sends a session in an epic with a manager to the manager first (agent, need, reason) and waits; the text says the manager fixes only environment problems it can fix without task work and otherwise relays to the user; a session with no manager keeps the current rule
- [ ] The approvals paragraph's guard sentence names the limits left after task 228, not "a script file the session wrote"
- [ ] The rule to search the hand-written and built scripts is in the developer skill the backend reaches, and the task notes say which one and why
- [ ] No payload-timing rule is added anywhere
- [ ] The cause of the two `missing_payload` flags in task 233 is recorded in the task notes (or that it cannot be told); a template gap is fixed in the existing fallback bullet, a code defect is recorded as a follow-up for the manager
- [ ] Template Step 3 says the documentation step starts only on final code and that a code change after a passed review goes back to the review step before documentation and landing, without naming agents
- [ ] The plugin version gets a patch bump, libs are regenerated, pnpm refresh:runtime mirrors are current (including the rendered STEPS region), the parity test passes and the full suite is green

## Touched surfaces

- plugins/maestro/templates/maestro/SKILL.md (Step 3) and the rendered .claude/skills/maestro/SKILL.md STEPS region
- .claude/agents/test.md (project agent, not published)
- apps/maestro/.claude/skills/plugin-libs-parity or the skill the backend reaches (developer docs, not published)
- plugins/maestro/.claude-plugin/plugin.json (version, patch bump, shared)
- plugins/maestro/scripts/lib/*.cjs (generated) and the .claude/scripts mirrors (shared)
- tests under apps/maestro/test that pin the orchestrator guidance text, if any
- Overlap with task 228 on the template's guard sentence and the maestro-architecture skill: merge order 228 then this task. Overlap with 217, 218, 222 and 224 on the plugin version and generated libs: parallel OK, whoever merges second rebases, rebuilds the libs and takes the next patch version

## Manager direction

- Rewritten after the manager's ticket review (2026-12-04, user-agreed): task 229 is folded in as parts (3) and (5), since both edit Step 3 of the template and needed the same bump and refresh; the per-dispatch batching rule moved from the template to the project's own test agent; the guard sentence (4) follows task 228. The title is kept for the file name.
- Amended after the containerized-workers post-mortem (2026-12-05, user-agreed): parts (6) `missing_payload` after 223 and (7) sequencing of the documentation and re-review steps added; both are Step 3 template text with the same bump and refresh.
- Data point for part (6), 2026-12-08, from code-graph's first Docker-worker run (its tasks 096 and 097): in both workers the backend, test and reviewer agents could not write their channel files into the main checkout, so each worker's main session wrote them (the template's worktree fallback). code-graph has the channel `Edit(...)` allow rules in both its settings.json and settings.local.json, so missing rules are not the cause. Use this with the 233 evidence. If the denial is systematic for Docker workers rather than intermittent, say so in the template's fallback bullet and record the cause as a follow-up for the manager (task 256 makes the channels a writable mount over a read-only main checkout and may change it).
- More evidence for part (6) (2026-12-06, note n021 from install-update-hygiene): two Docker workers in that epic had agents end `HANDOFF: success` with only a prose summary and no channel payload. Use these logs instead of 233's, which is gone.
  - Task 227's worker log is kept at `.claude/maestro_sessions/a4914361-8b05-4377-84e7-994c872332ee/log.jsonl`. The backend agent ended without a payload at 02:46:52 and was resumed; its payload came at 02:47:13 and said it "did not have the exact injected backend->frontend and backend->test shapes in front of me". The test agent did the same at 03:23:56 and was resumed, with the payload at 03:24:10.
  - In task 226 (that epic's report r005), the backend and reviewer agents ended without payloads, and the orchestrator wrote the channel files itself.
  - The same snag showed up in 237 here: a reviewer payload was missing.
  - Their unverified hypothesis: late in a long run, the sending agent no longer has the injected payload shape in view. Compare task 088: a resumed agent never sees the SubagentStart block, so the 227 backend's resumed pass guessed the shapes.
  - Settle from the log whether the shape is missing when the agent ends (a template or injection gap) or only on the resume. Record the answer in the task notes. This does not override "no payload-timing rule". If the cause is that a resume gets no handoff details, which is a code path, record it as a follow-up for the manager.

## Blocked by

- `228-the-approval-guard-judges-what-a-call-does-not-the-words-inside-a-file-being-written-and-only-the-epic-s-manager-can-record-an-approval.md`
