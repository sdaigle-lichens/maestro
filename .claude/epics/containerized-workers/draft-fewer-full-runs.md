# Draft: one full test run per task, at the landing

Status: DRAFT for plan review, not a ticket. Not to be added to the tracker before 288 is merged.

## Title

A task runs the full test suite once, when it lands, and only the affected tests before that

## What to build

Parallel workers spend much of their time on full verifications. Task 288 started four before its first commit, two of them overlapping, and 252 started two. Nothing needs them that early: the run that counts is the one on the commit that gets merged. Maestro's own texts ask for the others: the test agent ("then run the full suite", twice), the reviewer ("run tests", no scope), the human review file and the epic report (a green full suite on the commit), the refresh step ("re-run the parity test and the full verification" before the commit stop), the manager's approval command (it refuses any stop, commit included, without a green full suite), and the ticket criteria that say the full verification is green.

**The rule.** While a task is built, tested, reviewed, corrected and committed, agents run the type check and the tests affected by the change. The project's full verification runs once, at the landing, on the commit to be merged. Maestro says when; which commands those are stays the project's business (its rules and its `verify_command`).

1. **Agents.** The published test agent and this repository's own copy: run the tests you wrote and those affected by the change, and don't run the full suite unless the orchestrator asks for it. The reviewer: lint, format and the affected tests; it doesn't repeat a run that another agent reported on the same commit.
2. **Orchestrator template.** One short rule in Step 3 says the above. A ticket criterion such as "the full verification is green" is met by the landing run: agents and the reviewer report it as left to the landing, not as a gap and not as a reason to run it. The human review file, the fallback brief and the epic report name the commit, what was run on it and its result, and say either "full verification green on it" or "full verification left to the landing". "Never approve a red suite" stays: any known failing test still blocks every stop. Not run yet is not red, and is never written as green.
3. **Where the one run happens.** Docker worker: the `tested` run of its merge turn (288), nothing before it. Host worker: step 6 of the landing skill, after the rebase and the regenerated files. A pull-request landing: the same step 6, before the push. A task that no landing skill, merge command or PR will verify: once, before it is marked done. A commit that already has a recorded or reported green full run is not run again.
4. **Host refresh.** After the user's refresh, the worker re-runs the parity test and the affected tests, not the full verification, then asks for the commit. This text is in the template, in the landing skill and in the message the runtime prints.
5. **Manager approvals (code).** For the commit and human-review stops, the approval command also accepts a suite value meaning "affected tests green, full verification left to the landing", and the record keeps it. For the merge stop only `green` is accepted, as today. A red, partial or missing value still escalates at every stop. Without this change a manager could not approve any commit of a worker that follows the new rule, and each one would go to the user.
6. **Manager skill.** A done report that says the full verification is left to the landing is acknowledged; a `Merge request:` still needs the green run on that exact commit. For a Docker worker's merge the manager no longer re-runs the suite on the merged result: 288 merges only what the worker's green run covered, plus bookkeeping, and its rule is that no project command runs on the host. For a host worker the run `merge` already does after the merge stays.
7. **This repository's rule.** The last sentence of the auto lint and format rule asks everyone who touches code for `just typecheck`, `just test` and a full `just lint` / `just verify` "before finishing". Reword it: while working, the type check and the affected test files; `just verify` once, at the landing, run by whoever lands. The template that rule comes from is in the `ai-dev-tools` repository and is changed there, not here.

Out of scope: making the suite faster, the queue for full runs (295), skipping the host worker's second run when main has not moved, and a hook that refuses a full run.

This is text in published agents, skills and the template, the rendered project copies, code in the approval logic and the runtime message, their tests, the developer docs, and a patch bump of the maestro plugin with regenerated libs and refreshed mirrors.

## Acceptance criteria

- [ ] No published agent, skill or template text, and no text in this repository's `.claude/agents` and `.claude/rules`, asks for a full suite or full verification before the landing; the done report lists every place checked and what it says now
- [ ] The template says the rule once, in Step 3, and how a ticket criterion asking for a green full verification is met
- [ ] The human review file, the fallback brief and the epic report say what was run on the commit, and a full run that has not happened is never written as green
- [ ] Each kind of landing (Docker merge turn, host merge, pull request, no landing at all) has exactly one place named for the full run before the merge, push or close
- [ ] Tests: at the commit and human-review stops the new suite value is accepted and recorded; at the merge stop it is refused; red, partial and missing escalate at every stop
- [ ] Test: the refresh message for a container worker asks for the parity test and the affected tests, not the full verification
- [ ] The manager skill accepts a done report that leaves the full run to the landing, still requires a green run on the exact commit for a merge, and no longer asks for a suite run on the host after a Docker worker's merge
- [ ] The auto lint and format rule of this repository has the new sentence
- [ ] maestro-architecture and the task-queue landing notes describe the rule
- [ ] Libs regenerated, mirrors refreshed (the user runs the refresh), parity test green, maestro plugin patch bump; this task follows its own rule: affected tests while working, the full verification once at its landing
- [ ] The done report gives a host check: count the full runs of the next Docker worker from its session log, expecting one, in its merge turn

## Touched surfaces

- plugins/maestro/agents/test.md, plugins/maestro/agents/reviewer.md, .claude/agents/test.md (shared with 225)
- plugins/maestro/templates/maestro/SKILL.md (Step 3, the review file format, Step 6, the container section) and the rendered .claude/skills/maestro/SKILL.md (shared with 225)
- plugins/maestro/skills/land-the-task/SKILL.md (steps 5 and 6), land-the-task-with-pr/SKILL.md, plugins/maestro/skills/maestro-manager/SKILL.md (approvals, the loop)
- apps/maestro/src/core/manager-approval.ts, apps/maestro/src/core/worker-runtime.ts, plugins/maestro/scripts/maestro-epic.cjs (`--suite`), their tests
- .claude/rules/auto-lint-format.md
- .claude/skills/maestro-architecture, .claude/skills/task-queue/sub-concepts/landing.md
- plugins/maestro/scripts/lib/*.cjs (generated), the .claude/scripts mirrors, plugins/maestro/.claude-plugin/plugin.json (version)
- 225 edits the same test agent and template Step 3: parallel OK, whoever merges second rebases. Every open plugin task shares version, libs and mirrors: whoever merges later rebases, rebuilds and takes the next patch version

## Blocked by

- 288
