# After each hand-back the orchestrator gets its next action from code instead of looking it up

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Today the orchestrator spends about 7 of 18 turns in a Backend run looking things up between hand-backs: reading the plan, judging the hand-back, finding the route and the agent to resume. Move that routing into code and hand the orchestrator its next action with each report, as recorded in the user's choice (option B+, built as B first) in .claude/maestro-tasks/notes/347-sizing.md; read that note first, it is the design.

B first: when the session's workflow is recorded, the plan is built in code from the workflow's success path (the orchestrator no longer types step labels), after a workflow-name check that refuses an unknown name and lists the existing ones, except when no workflows are configured. Re-recording the same workflow keeps the existing plan; a real switch rebuilds it and says so. The plan logic (including the loop-back reset that keeps a passed manager review) moves into shared core code used by the task-status CLI, a new `next` command and the hook. `next` settles any interim hand-back, prints the hand-back issues and the plan, and exactly one action line: NEXT (a fresh dispatch or a resume with what to deliver), STOP (manager or human review), RUN (a step decided by a project script, such as the cold-review check), WAIT (a parallel agent still running) or ASK (no single route). A run with no plan is loud, never silent.

Then the hook: one new script on the existing UserPromptSubmit event. Measured live (probe logs in the note): every subagent report reaches the orchestrator as a new turn on which UserPromptSubmit fires, in both report formats (agent-message from=<id>, and task-notification with task-id under Code Mode), and the SubagentStop hook runs in no fixed order with it. So the hook reads the agent id from its own input, looks up the type in the dispatch entry, judges the hand-back from the report text it was given (falling back to the transcript if the text looks cut, else printing nothing), advances the plan and prints the next action. Only this hook and `next` write the plan; the SubagentStop hook only logs. Settled state is keyed per run (agent id plus run start), never per agent id, because a resume keeps the id. Refactor the existing hooks where needed (the user's words: "maybe the hooks should be refactored if needed"), for example one shared judge used by both. Agents with no type and reports with no planned step are ignored without being marked settled.

Rules kept: a report marks the one pending agent step of its type (types are unique per workflow); review stops and skill steps are never marked by a hook, only by the model; a loop-back follows the edge's target and lists the pending steps it skips, so the model decides whether to rerun them; a conditional step can be marked skipped, and a skipped step before a human review keeps that review stop current for the human-review gate and the worker question gate. Settle the open question from 347: whether task files may carry a workflow hint (none or a hint; never binding), and update the to-maestro-tasks rule only if a hint is chosen.

This changes plugin scripts, a hook entry, generated libs, the orchestrator template and its rendered copy, so it needs a patch bump of the maestro plugin version, regenerated libs, `! pnpm refresh:runtime` from the user and the parity test. The template text the code replaces is removed (about 1.6 KB net).

## Acceptance criteria

- [ ] Recording a workflow builds the plan from its success path; an unknown workflow name is refused with the list of existing ones, except when no workflows are configured; re-recording the same workflow keeps the plan
- [ ] `next` prints exactly one NEXT / STOP / RUN / WAIT / ASK line for each case in the 347 note's behaviour table, and a loud message when there is no plan
- [ ] The UserPromptSubmit hook delivers the next action with each report: fresh dispatch, SendMessage resume, two parallel agents, and under Code Mode; both report formats are parsed
- [ ] Tests: one agent id reporting twice (a resume) advances twice; both hook orders count one loop-back once; a run settled by the hook leaves no interim or missing record from the stop hook; no hook path marks a manager review or human review step done; a passed manager review survives a hook-driven reset; a skipped step before a human review keeps that stop current
- [ ] Agents with no type and reports with no planned step print nothing and are not marked settled
- [ ] An older runtime without the hook falls back to `next`, and the template says so
- [ ] The task-file workflow field question is decided and recorded; if a hint is chosen, the to-maestro-tasks rule is updated to allow it
- [ ] Plugin version patch-bumped, libs regenerated, the user has run `! pnpm refresh:runtime`, and the parity test passes
- [ ] The turns per hand-back are measured on one real Backend run after the change and compared with the 344 run's 18 turns in the 347 note

## Touched surfaces

- plugins/maestro/scripts/maestro-set-session-workflow.cjs
- plugins/maestro/scripts/maestro-task-status.cjs
- plugins/maestro/scripts/maestro-subagent-log.js
- plugins/maestro/scripts/ (new next-action hook script)
- plugins/maestro/hooks/hooks.json and the install hook manifest
- apps/maestro/src/core/ (new plan.ts and next-action.ts; human-review-gate.ts, worker-question-gate.ts, success-path.ts)
- plugins/maestro/templates/maestro/SKILL.md (STEPS region)
- plugins/maestro/scripts/lib/*.cjs (generated) and the .claude/scripts mirrors
- .claude/skills/maestro/SKILL.md (rendered STEPS, via pnpm refresh:runtime)
- plugins/maestro/skills/to-maestro-tasks/SKILL.md (only if a hint field is chosen)
- plugins/maestro/.claude-plugin/plugin.json (version; this task bumps it)
- parallel OK with the generated-agents sizing task: it writes only a note

## Manager direction (2026-12-18, after 343 landed)

343 merged into main (e6088e92) and overlaps this task: in maestro-task-status.cjs, `plan` refuses a `mark-task-done` step (case, spaces, underscores folded; exit 1, records nothing) and `done` and `plan-show` skip one left in an older plan; the orchestrator STEPS template says never to put `mark-task-done` in `plan`; plugin.json is 0.16.120 on main. Aim: when your merge turn brings in main, keep all three behaviours in the code-built plan (plan.ts and `next`), keep 343's tests in orchestrator-robustness.test.ts passing, keep its STEPS line, and bump plugin.json above 0.16.120.

## Blocked by

None — can start immediately

## Manager answers

The manager answered these questions of yours. They are settled: do not ask them again. An answer is never an approval.

### q013 (2026-12-18T18:11:09.645Z)

Question:

> # 348: host refresh:runtime needed before the commit stop
>
> 348's plugin changes are complete (all workflow steps done, task marked done, nothing committed yet). This container can't write .claude/scripts or .claude/settings.json, so please have the user run this on the host, in the task worktree:
>
> ! pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-348 refresh:runtime
>
> Once it has run, I re-run the parity test and the affected tests, then send the commit request.
>
> If unanswered: I keep waiting and send no commit request. Parity stays red only because the refresh hasn't run.

Answer:

> The user ran pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-348 refresh:runtime on the host. Re-run the parity test and the affected tests, then send your commit request.

### q014 (2026-12-18T18:37:02.947Z)

Question:

> # 348: the host refresh added 29 Maestro hooks to the tracked .claude/settings.json
>
> After `pnpm --dir <task worktree> refresh:runtime`, the worktree's tracked .claude/settings.json gained 211 lines: every Maestro hook (step0, session-log, channel-write, approval, secret and human-review guards, the new maestro-next-action, and the rest) as project-local commands. On the base commit (852c1375) that file has no maestro- hook at all; this repo gets them from the plugin. Committing it would likely run each hook twice, once from the plugin and once from the local copy, and it is a settings change, so it needs the user.
>
> The parity test and the affected tests pass without it (7 files / 227 tests, plus the template/STEPS files, 170 tests), and the type check passes.
>
> What I'll do if unanswered: commit everything else (code, tests, libs, .claude/scripts mirrors, the rendered STEPS, docs, the .claude/maestro.json runtimeVersion bump to 0.16.120), leave .claude/settings.json uncommitted, and restore it with `git checkout .claude/settings.json` in the worktree.
>
> Options:
> - Exclude it (recommended): the plugin keeps delivering the hooks, nothing doubles. A refresh:runtime that writes these may be a bug worth its own ticket.
> - Commit it: the project runs local copies of every hook. Check first that the plugin's hooks don't also fire.

Answer:

> The user's choice (asked in the manager session): exclude .claude/settings.json. Do not commit it; restore it with git checkout .claude/settings.json in your worktree, commit everything else, then send your commit request. The manager records the refresh writing these hooks as a post-mortem item.

### q015 (2026-12-18T18:42:38.208Z)

Question:

> # 348 merge turn: a second host refresh:runtime is needed before the merge commit
>
> The merge of c872ae21 into task-348 is resolved and green, except one mirror the container may not write. .claude/scripts/maestro-task-status.cjs still has conflict markers, and .claude/scripts/lib/maestro-session.cjs is stale (parity 42/44). Please have the user run, on the host:
>
> ! pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-348 refresh:runtime
>
> Once it has run, I restore .claude/settings.json (the refresh rewrites it with the Maestro hooks again; the user chose to exclude it in q014), stage the two mirrors, check for no conflict markers and a green parity test, commit the merge under the existing commit approval, then run `tested`.
>
> If unanswered: I wait and commit nothing. A commit now would put conflict markers on the branch.

Answer:

> The user ran pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-348 refresh:runtime on the host. Restore .claude/settings.json (excluded per q014), stage the mirrors, check for no conflict markers and a green parity test, commit the merge under the existing commit approval, then run tested.
