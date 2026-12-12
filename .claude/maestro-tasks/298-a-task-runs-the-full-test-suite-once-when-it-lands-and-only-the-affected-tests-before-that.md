# A task runs the full test suite once, when it lands, and only the affected tests before that

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Parallel workers spend much of their time on full verifications. Task 288 started four before its first commit, two of them overlapping, and 252 started two. Nothing needs them that early: the run that counts is the one on the code that gets merged.

The rule: while a task is built, tested, reviewed, corrected and committed, agents run the type check and the tests affected by the change. The project's full verification runs once, at the landing. Maestro says when; which commands those are stays the project's business (its rules and its verify_command).

1. Agents and agent-loaded skills. The published test agent and this repository's own copy: run the tests you wrote and those affected by the change, not the full suite unless the orchestrator asks. The reviewer: lint, format and the affected tests. It may rely on a run another agent reported for the same verified tree; its pass, blocked and never-assert-without-running lines say so too. This repository's fast-test-suite skill orders the whole unit suite before and after each test change: it measures the changed files instead, and the whole-suite timing only when the task is about suite speed.
2. Report and handoff defaults. The test report default and the test-to-reviewer handoff default demand the project test suite. Both accept 'full suite: left to the landing' as the stated reason, with the old default bodies kept as prior seeds and this repository's copies updated.
3. Orchestrator template. One short rule says the above. A ticket criterion such as 'the full verification is green' is met by the landing run: agents report it as left to the landing, not as a gap and not as a reason to run it. The human review file, the fallback brief and the epic report name the commit, what was run on it and its result, and say either 'full verification green on it' or 'full verification left to the landing'. Any known failing test still blocks every stop. Not run yet is not red, and is never written as green.
4. Where the one run happens. Docker worker with a merge: the tested run of its merge turn. Docker worker with a pull request (no merge turn): step 6 of the landing skill, in the container, before the push. Host worker with a merge: step 6 of the landing skill, recorded, and merge skips its own run when the merged code is identical. Host worker with a pull request: step 6, before the push. A merge command with no landing skill: the run merge does after the merge. No landing at all: once, before the task is marked done. The landing skill's container table gets a row for step 6, and its step 7 report no longer expects a result a Docker worker does not have yet.
5. The host skip. The tested command also accepts a host worker without a merge turn, with --base being the default-branch commit its rebase is on. The record goes where a Docker worker's goes and never changes the runtime choice. That no-turn path is refused inside a container, so a Docker worker cannot record a run outside its merge turn. merge compares the merged code with the recorded commit's, ignoring the bookkeeping paths 288's check already ignores, and skips its run only on a green record with no other difference, printing a skip line that names the recorded commit. No record, a red one, a task in no epic, any other difference or any doubt means it runs. The record is the worker's claim: a false one skips a test run and can never make the host run anything.
6. Handover into the merge turn. A done report that says the full run is left to the landing is acknowledged, and that starts the merge turn. The merge request comes only after the tested run is green.
7. Manager approvals (code). For the commit and human-review stops, the approval command also accepts a suite value meaning 'affected tests green, full verification left to the landing', and the approval record gets a field that keeps it. For the merge stop only green is accepted. A red, partial or missing value still escalates at every stop. The command's usage, the escalation text and the manager skill's red-or-partial lines say the same.
8. Manager skill and ticket writing. For a Docker worker's merge the manager no longer re-runs the suite on the merged result. For a host worker's merge, the manager accepts the merge's own run, or its skip line naming the green recorded commit, and the landing skill relays that line in place of the VERIFY line. to-maestro-tasks gets one line saying a criterion asking for a green full verification means the landing run.
9. Host refresh. After the user's refresh, the worker re-runs the parity test and the affected tests, not the full verification, then asks for the commit. This text is in the template, in the landing skill and in the message the runtime prints.
10. This repository's rule. The last sentence of the auto lint and format rule asks everyone who touches code for just typecheck, just test and a full just lint or just verify before finishing. Reword it: while working, the type check and the affected test files; just verify once, at the landing, run by whoever lands. The template that rule comes from is in the ai-dev-tools repository and is changed there, not here.

Out of scope: making the suite faster, the queue for full runs (295, and its recipes), and a hook that refuses a full run. Accepted trade-off: a failure that only the full suite finds now shows at the landing.

This is text in published agents, skills and the template, including messages in source code, the rendered project copies, seed defaults, code in the approval logic, the merge and tested commands, their tests, the developer docs, and a patch bump of the maestro plugin with regenerated libs and refreshed mirrors.

## Acceptance criteria

- [ ] No published agent, skill, template or default text, and no text in this repository's .claude/agents, .claude/rules or agent-loaded skills, asks for a full suite or full verification before the landing; the done report lists every place checked and what it says now
- [ ] The template says the rule once, and how a ticket criterion asking for a green full verification is met
- [ ] The human review file, the fallback brief and the epic report say what was run on the commit, and a full run that has not happened is never written as green
- [ ] Each of the six landing cases is written in exactly one place in the landing and manager texts
- [ ] Tests: a host merge skips its run only when the merged code is identical to a recorded green full run's; a different tree, a red run, a missing record or a task in no epic makes it run
- [ ] Tests: tested records a host worker's run without a merge turn, and refuses that no-turn path inside a container
- [ ] Tests: at the commit and human-review stops the new suite value is accepted and recorded; at the merge stop it is refused; red, partial and missing escalate at every stop
- [ ] Test: the refresh message for a container worker asks for the parity test and the affected tests, not the full verification
- [ ] The manager skill accepts a done report that leaves the full run to the landing, still requires a green run on the exact commit for a merge, no longer asks for a suite run on the host after a Docker worker's merge, and accepts the merge's skip line for a host worker's
- [ ] The auto lint and format rule of this repository has the new sentence
- [ ] maestro-architecture and the task-queue landing notes describe the rule
- [ ] Libs regenerated, mirrors refreshed (the user runs the refresh), parity test green, maestro plugin patch bump; this task follows its Manager direction: affected tests while working, one full run at its landing
- [ ] The done report gives a host check: count the full runs of the next Docker worker from its session log, expecting one, in its merge turn

## Touched surfaces

- plugins/maestro/agents/test.md, plugins/maestro/agents/reviewer.md, .claude/agents/test.md (shared with 225)
- apps/maestro/.claude/skills/fast-test-suite
- apps/maestro/src/core/report-defaults.ts, handoff-seeds.ts, .claude/reports/test.md, .claude/handoffs/test/reviewer.md (shared with 239)
- plugins/maestro/templates/maestro/SKILL.md and the rendered .claude/skills/maestro/SKILL.md (shared with 225)
- plugins/maestro/skills/land-the-task, land-the-task-with-pr, maestro-manager, to-maestro-tasks
- apps/maestro/src/core/manager-approval.ts, worker-runtime.ts, plugins/maestro/scripts/maestro-epic.cjs, maestro-task-status.cjs, their tests; apps/maestro/test/core/write-tasks-root.test.ts pins old template text
- .claude/rules/auto-lint-format.md
- .claude/skills/maestro-architecture, .claude/skills/task-queue/sub-concepts/landing.md
- plugins/maestro/scripts/lib/*.cjs (generated), the .claude/scripts mirrors, plugins/maestro/.claude-plugin/plugin.json (version)
- Order: the merge-turn gate task, then this one, then 289. 225, 239, 252, 280, 284: parallel OK, whoever merges second rebases. Every open plugin task shares version, libs and mirrors: whoever merges later rebases, rebuilds and takes the next patch version

## Manager direction

- While building, testing, reviewing and at the commit stop, run the type check and the affected tests only, even where the agent, template or rule texts you load still ask for the full suite. The full verification runs once, at the landing. The reviewer and the human review accept "full suite: left to the landing". A known failing test still blocks every stop.

## Blocked by

- `297-in-its-merge-turn-a-docker-worker-can-bring-the-handed-default-branch-commit-into-its-own-branch-under-its-commit-approval.md`
- `288-a-docker-worker-s-merge-trusts-the-tests-it-ran-in-its-container-and-runs-no-project-command-on-the-host-with-test-failures-going-to-the-manager-first.md`
