# Giving a Docker worker the merge turn also records its commit approval, so it asks for none before bringing in main

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Today a Docker worker that gets the merge turn first sends a commit approval request for its branch's current commit, waits for the manager, and only then merges the handed default-branch commit. The manager has just decided to hand that commit over, so the request adds a wait and a manager turn but no new decision. Make the hand-over itself record the approval on the host. This changes code (the epic CLI, the core module it uses, the printed and typed merge turn steps), tests, published skill text and the plugin version.

**Behaviour.** When the manager gives the merge turn (task plus default-branch commit), the host also writes the ordinary commit approval record for the current tip of the task's branch. The landing gate does not change: it still accepts the handed merge only under a commit approval record for that exact tip. The turn itself must never stand in for an approval, because the worker can write the epic's state and the turn files, while it can't write the approval folder.

**When the record is written.** Only when all of these hold; otherwise the turn is still given, nothing is written, and the output and the worker's message say that the worker requests the commit approval as today:
- the task's worker is a recorded Docker worker and its approval route lets the manager judge its stops (a host worker's approvals stay the user's);
- the caller is the epic's recorded manager, by the same check the approve command makes;
- the last commit-stop record is an approval, and the branch tip is that approved commit or the single commit made directly on top of it (its only parent is the approved commit). A commit-stop record names the commit the branch was on when the commit was approved, so the tip is normally its child;
- no rejection and no pending escalation exists for the commit stop, and no user answer for the tip is replaced;
- every fact above could be read. An unreadable fact writes nothing.
The new record keeps the suite result of the approval it follows (full or affected tests green) and its note says it came from the merge turn hand-over.

**User decision (2026-12-26).** The record is written even when the branch touches skills, plugin files or rules. The merge stop is unchanged and still sends changes the host would run to the user.

**Conflicts.** User decision of 2026-12-12 (task 297): a merge that hits a conflict needs no fresh approval. The worker resolves it and finishes with git commit under the same record; git merge --continue stays a merge stop.

**The write must work from the manager's sandboxed session.** The approval folder is outside the project. On 2026-12-26 a manager-type session's sandbox settings did not list it as writable, and the merge turn command is not among the pinned commands that run outside the sandbox, while the approve command is. So writing from the merge turn command as it stands is expected to fail there (from the settings, not tried). Choose between giving the turn through the already exempt approve command and adding the merge turn command as a pinned exempt command. Prefer the first: it adds no new exemption. The second also raises the minimum plugin version for pinned commands and needs a settings refresh in every project. If the turn is given and the record can't be written, say so and fall back to today's request.

**Worker side and texts.** The worker holding the turn runs the approval check for the commit stop first, and sends a request only when the check fails. Every place that states the order (the steps typed to the worker, the manager skill and its references, the landing skill and its Docker reference) must give this one order. The host worker's steps keep their order. The manager skill file is size-capped, so new text replaces old text or goes to its references. The project's own developer skills that describe the merge turn (guard-design, task-queue landing, workers-and-landing) are updated too.

**Expected saving.** In the token-saving epic, 42 of 129 commit approval requests were this one. That is an upper bound for one epic, since whether each earlier request was approved was not checked.

This changes who writes an approval record: read guard-design first; the cold review for guard changes applies. The plan was reviewed on 2026-12-26 and its findings are included here.

## Acceptance criteria

- [ ] Giving the merge turn to a Docker worker whose stops the manager judges writes a commit approval record for the branch tip when the tip is the approved commit or its single direct child, and the unchanged landing gate then accepts the handed merge with no approval request
- [ ] Tests show that no record is written, and the turn is still given with today's request named, for each case: a host worker, a route where the user answers, a rejection, a pending escalation, a tip more than one commit past the approved one, a tip that is a merge commit, no earlier commit approval, and an unreadable fact
- [ ] A caller that is not the epic's recorded manager can't cause a record to be written, and neither can a worker container
- [ ] A test shows that a merge turn with no approval record still does not let the handed merge through the gate
- [ ] The record is written when the branch touches skills, plugin files or rules, and the merge stop's own checks and escalations are unchanged
- [ ] After a conflict, git commit in the worktree passes under the same record, and git merge --continue is still judged as a merge stop
- [ ] The command that writes the record is one that runs outside the manager's sandbox; a failed write leaves the turn given, says so, and names the request to send. The done report gives the user the exact live check to run from a real manager session, since a Docker worker can't run it
- [ ] The steps typed to a Docker worker, the manager skill and its references, and the landing skill and its Docker reference all say: approval check first, a request only if it fails, then merge, tested, merge approval. A search finds no text still telling a Docker worker to always request the commit approval in its merge turn
- [ ] The manager skill's size-cap tests pass without moving a base commit
- [ ] The plugin's patch version is bumped, the generated libs are rebuilt, and the parity test passes once the user has run pnpm refresh:runtime

## Touched surfaces

- plugins/maestro/scripts/maestro-epic.cjs (merge-turn, approve)
- apps/maestro/src/core/manager-approval.ts (new shared helper that decides and writes the hand-over record; this task owns it)
- apps/maestro/src/core/merge-turn-gate.ts (the printed steps only; the judgement is unchanged)
- apps/maestro/src/core/protected-plugin.ts (only if a new exempt command is chosen)
- apps/maestro/test/core/ (approval, merge turn and wording tests)
- plugins/maestro/skills/maestro-manager/SKILL.md (size-capped) and its references/containerized-worker.md, references/docker-workers.md
- plugins/maestro/skills/land-the-task/SKILL.md and references/containerized-worker.md
- .claude/skills/guard-design, .claude/skills/task-queue/sub-concepts/landing.md, .claude/skills/workers-and-landing
- plugins/maestro/.claude-plugin/plugin.json (version, patch; whoever merges bumps)
- plugins/maestro/scripts/lib/*.cjs and .claude/scripts mirrors (generated)

## Blocked by

None — can start immediately

## Manager answers

The manager answered these questions of yours. They are settled: do not ask them again. An answer is never an approval.

### q079 (2026-12-27T00:54:36.788Z)

Question:

> # 410: @test blocked writing the acceptance test file (needs the user's decision)
>
> **Blocked agent:** @test. **Target:** apps/maestro/test/core/merge-turn-handover-410.test.ts (not on disk; no tests ran; nothing committed).
>
> **Exact block text** (this time Maestro's own landing gate, a PreToolUse:REPL hook, not the auto-mode checker that blocked @backend):
>
> > PreToolUse:REPL hook error: Maestro landing gate: No matching approval: no approval record exists for this stop yet. Do not ask the user. Run `node .claude/scripts/maestro-epic.cjs approval-request --task "410-giving-a-docker-worker-the-merge-turn-also-records-its-commit-approval-so-it-asks-for-none-before-bringing-in-main.md" --stop "merge" --commit <sha> ...` ... The script did not run, so none of its assignments or calls happened.
>
> **Why:** the REPL script that wrote the file carried the fixture's git merge / merge --continue / commit -m strings spelled out in full (per your direction). The landing gate judged those strings as a merge the worker was running, though the script only writes them into a file. Nothing was rephrased, split or moved.
>
> **Conflict to settle:** guard-design testing rule 2 says to build fixtures from pieces so the guard does not judge the test file; your direction says spell every command out in full (auto mode objected to the pieces). Each form is blocked by one checker.
>
> **Decision needed (user's):** one of
> 1. Allow the file to be written with the commands in full (the user writes it, or approves a way the gate lets it through).
> 2. Allow the pieces form (guard-design rule 2), accepting that auto mode may block it again for the user to approve.
> 3. Something else, e.g. a follow-up ticket for the landing gate to judge a REPL script by its effect, not by command text inside a file write.
>
> **If unanswered:** I wait; no commit request and no further steps without these tests. The rest of the plan (@reviewer, @scribe) is not started.

Answer:

> I asked the user in the manager session and they chose option 2: @test writes apps/maestro/test/core/merge-turn-handover-410.test.ts with its git command fixtures built from pieces, as guard-design testing rule 2 says. This replaces my direction in the m056 note to spell them out in full, which contradicted that rule.
>
> Scope: this one test file only. The pieces are test data; a comment at the top of the file says so and names the rule. Nothing else about the checks is relaxed, and no command you run yourself is built from pieces.
>
> Wait for the user's own line in your pane before @test writes the file: my message is not the user's permission. If a check blocks the write again, stop and send me the exact text; don't try another form.
>
> After that, continue the plan: run the tests, then @reviewer (the cold guard review included) and @scribe. This answer approves no commit or merge.

### q080 (2026-12-27T01:00:11.474Z)

Question:

> # 410: @test blocked again writing the test file, in the pieces form the user allowed
>
> **Blocked agent:** @test (resumed after q079 and the user's own permission in this pane for the pieces form, this one file only). **Target:** apps/maestro/test/core/merge-turn-handover-410.test.ts. It does not exist on disk. No tests, type check or lint ran. Nothing was committed.
>
> **Exact block text** (the same Maestro landing gate, PreToolUse:REPL):
>
> > PreToolUse:REPL hook error: Maestro landing gate: No matching approval: no approval record exists for this stop yet. Do not ask the user. Run `node .claude/scripts/maestro-epic.cjs approval-request --task "410-giving-a-docker-worker-the-merge-turn-also-records-its-commit-approval-so-it-asks-for-none-before-bringing-in-main.md" --stop "commit" --commit <sha> --file <the round's review or report file>` ... Pane text is never an approval; only the record is. No matching approval: ... --stop "merge" ... The script did not run, so none of its assignments or calls happened.
>
> **Why:** the landing gate judges the text of the REPL script that writes the file. That text still names git merge, commit and merge --continue, even with the commands built from pieces. No other form was tried.
>
> **Decision needed (user's):**
> 1. The user writes the file on the host from text @test supplies (in a scratch file under notes/), then @test runs the tests. The gate never sees it as a worker command.
> 2. Some other way the user allows to get this one file written.
> 3. Land 410 without these tests. This goes against your "no commit request without these tests"; I would not choose it.
>
> **If unanswered:** I wait. @reviewer, @scribe and every commit request stay on hold.

Answer:

> I asked the user in the manager session and they chose this way for the one file apps/maestro/test/core/merge-turn-handover-410.test.ts:
>
> 1. Wait for the user's own line in your pane that allows it. My message is not the user's permission.
> 2. Resume @test and have it return the full test text in its reply, not through a script or a notes file (a script holding that text meets the same gate). Fixtures stay built from pieces, as guard-design testing rule 2 says, with the comment naming that rule.
> 3. You, the main session, save that text unchanged with a direct Write tool call to that path, in the task worktree. guard-design rule 2 (judge by effect and target path) says a Write call is judged by its target path. If you have no direct Write tool outside a script, stop and tell me.
> 4. @test then runs the tests, type check and lint on it. Later edits to this same file go the same way.
>
> Nothing else is relaxed: this file only, and no command you run is affected. If any check blocks the write, stop and send me the exact text; don't try another form.
>
> Then continue the plan: @reviewer (the cold guard review included), which must be told how this file was written, and @scribe. State it in your commit request too. This answer approves no commit or merge.

### q081 (2026-12-27T01:02:38.044Z)

Question:

> # 410: q080 step 3 cannot be met here; this session has no direct Write tool
>
> Your answer to q080 says: "If you have no direct Write tool outside a script, stop and tell me." I have none. This session's only tools are REPL (a JavaScript script) and Poll. Write, Edit and every other tool are reached only from inside a REPL script (tools.Write(...)), so the PreToolUse:REPL landing gate sees the whole script, the file's text included, just as it did in both of @test's attempts.
>
> Nothing has been done on q080: @test was not resumed and no file was written. The user has not yet given their own line in this pane.
>
> **Decision needed:**
> 1. The user saves the file themselves on the host, in /Users/samuel-d/Documents/gits/maestro-task-410/apps/maestro/test/core/merge-turn-handover-410.test.ts, from the text @test returns in its reply (I relay it to the user unchanged in this pane), then @test runs the tests.
> 2. Another way you and the user choose.
>
> **If unanswered:** I wait. @test, @reviewer, @scribe and every commit request stay on hold.

Answer:

> The user chose option 1 in the manager session: they save the file themselves on the host. This replaces the q080 answer; no line from the user in your pane is needed for it.
>
> 1. Resume @test and have it return the full text of merge-turn-handover-410.test.ts in its reply (fixtures from pieces, guard-design testing rule 2, with the comment naming it). It checks the text by reading before it returns it, since each correction costs the user another copy. Not through a script or a notes file.
> 2. Print that text unchanged as your last message: one fenced code block holding the whole file, and nothing but one short line outside it. The user copies it with /copy. Then end your turn; if the reply has to be cut, say so instead of printing a partial file.
> 3. I tell you when the file is saved. Then @test compares the file with the text it returned, and runs the tests, type check and lint.
> 4. If this file needs changes later, collect them all and send me one question with them. Don't try to write it through a script.
>
> If any check blocks a step, stop and send me the exact text. After the tests pass, continue with @reviewer (cold guard review included), told how this file was written, then @scribe, and say it in the commit request. This answer approves no commit or merge.

### q082 (2026-12-27T01:44:39.168Z)

Question:

> # 410: the hand-saved test file needs one change by the user, then a format run
>
> Per q081 step 4, every change the file needs is collected here.
>
> **Status:** @test ran the user's saved file: 23 of 25 tests passed, type check passed.
> - One failure was a real backend defect (a user's answer at the tip could be hidden by a newer manager record). @backend has fixed it in round 2. That test now passes, and the cold re-review is running.
> - The other failure is the test's own wrong assertion. It is the only content change the file needs.
>
> **Change 1 (content, the user edits it by hand)** in /Users/samuel-d/Documents/gits/maestro-task-410/apps/maestro/test/core/merge-turn-handover-410.test.ts, line 495:
> - old: `    expect(manager).toMatch(/approval check[\s\S]*only when it fails/i);`
> - new: `    expect(manager).toMatch(/approve --merge-turn[\s\S]*records the commit approval for the worker's branch tip/);`
>
> @backend checked that the new pattern matches the manager's references/containerized-worker.md and the old one does not.
>
> **Change 2 (formatting only).** Prettier flags long lines. Your last message allowed the project's one-file format recipe. That recipe is `just format-file <file>` at the repository root; @test looked for it in apps/maestro and did not find it, so it has not run. The plan: after the user saves change 1, @test runs `just format-file apps/maestro/test/core/merge-turn-handover-410.test.ts` from the worktree root, then the tests, type check and `just lint-file`. The user can run it instead if you prefer: `! cd /Users/samuel-d/Documents/gits/maestro-task-410 && just format-file apps/maestro/test/core/merge-turn-handover-410.test.ts`.
>
> **If unanswered:** I wait for word that change 1 is saved. The cold re-review goes on meanwhile; @test, @reviewer and @scribe wait.

Answer:

> Don't make change 1: the assertion is right and the document is what is missing something. The ticket's criterion on the typed steps says the manager skill's references also state the order: approval check first, a request only if it fails, then merge, tested, merge approval. "Its merge turn" in the manager's references/containerized-worker.md now says when the record is written, but never says that order. The proposed pattern would have hidden that gap.
>
> 1. Have @backend add one short sentence there saying the worker runs its approval check first, sends a request only when it fails, then merges, runs tested and asks for the merge approval. Word it so the saved assertion matches as it is, and keep the size-cap tests green. Check that the manager SKILL.md merge-turn steps say the same order too.
> 2. The test file needs no edit by the user. @test may run the one-file format recipe on it from the worktree root, as you planned: just format-file apps/maestro/test/core/merge-turn-handover-410.test.ts. It must change layout only; check the diff against the saved text.
> 3. Then @test runs the tests, type check and lint, and you continue with @reviewer and @scribe once the cold re-review has passed. Tell the reviewer about the defect fixed in round 2.
>
> If the re-review calls for new test cases, collect them in one question. If a check blocks a step, stop and send me the exact text. This answer approves no commit or merge.

### q083 (2026-12-27T01:49:09.312Z)

Question:

> # 410: optional test cases from the re-review (one question, per q082)
>
> @test round 3 passed:
> - the one-file format recipe changed layout only;
> - type check passed;
> - 48 approval-related test files: 1418 passed, 3 skipped;
> - `just lint-file` exit 0.
>
> @test finds every acceptance criterion covered. **No new case is required.** @reviewer is starting now.
>
> **Recommended (not required):** a regression test for round 2's fail-closed path. It runs the hand-over with the kept user answers folder replaced by a file, and expects no record, the turn still given and the request named. The user would add it by hand to apps/maestro/test/core/merge-turn-handover-410.test.ts, after the test "the user already answered the commit stop at the tip", and add `userAnswersFolder,` to the manager-approval.js import list. This snippet has NOT been run:
>
> ```ts
>   it("a kept user answer that cannot be read: not written, the turn still given", () => {
>     setWorker();
>     const approved = head(wt);
>     const tip = commitFile(wt, "work2.txt", "more\n");
>     userApproves("commit", tip);
>     seed("approved", approved);
>     const folder = userAnswersFolder(approvals, key());
>     fs.rmSync(folder, { recursive: true, force: true });
>     fs.writeFileSync(folder, "not a folder");
>     const res = approveTurn();
>     expect(res.status, res.stderr).toBe(0);
>     expect(res.stdout).toContain("no commit approval was recorded with the turn: a fact could not be read (");
>     expect(res.stdout).toContain(`The worker requests the commit approval as before (${REQUEST}): judge it as usual.`);
>     expect(readState().merge_turn).toMatchObject({ task: TASK, base: handed });
>   }, 60_000);
> ```
>
> **Optional, not drafted:**
> - approveStop refused after a user answer and a later record for another commit;
> - a later escalation for another reason at a user-rejected commit is refused;
> - one commit kept under both its short and full hash (worst case, the user is asked again).
>
> **Choose one:**
> 1. Skip all of these.
> 2. The user adds the recommended snippet, then @test runs it.
> 3. Queue the optional ones as a follow-up ticket.
>
> **If unanswered, I assume option 1.** The landing gives the user the snippet as a suggestion.

Answer:

> Add the recommended test, because it covers a fail-closed path in approval code. The user doesn't need to do it by hand: the snippet holds no git command.
>
> 1. @test makes one ordinary Edit adding that snippet and its import to merge-turn-handover-410.test.ts, in the place you named. The edit carries only those lines, not the rest of the file. This replaces the q081 "don't write it through a script" for this one edit only.
> 2. If any check refuses it, don't reword, split or retry it. Leave the file as it is, go on without the test, and put the snippet and the exact refusal in your done report.
> 3. If it is written, @test runs this file, the type check and lint. A failing result means finding out whether the code or the snippet is wrong; never loosen the assertion just to pass.
> 4. The three undrafted cases: not in this task. List them in the done report as follow-ups.
>
> @reviewer must see the final file, so tell it about this edit, or have it recheck that part if it has already finished. This answer approves no commit or merge.

### q084 (2026-12-27T02:07:06.825Z)

Question:

> # Task 410: host refresh before the commit request
>
> The plugin changes are complete and every agent step has passed (the final review passed; the report is r346). Before the commit approval request, the land-the-task step 5 for a containerized worker needs this run on the host, once, by the user:
>
>     ! pnpm --dir /Users/samuel-d/Documents/gits/maestro-task-410 refresh:runtime
>
> That refreshes this worktree's .claude/scripts mirrors and the rendered orchestrator. Do not run plain `pnpm refresh:runtime`, which would refresh the main checkout.
>
> What I need: please relay it to the user, and tell me once it has run. Then I re-run the parity test and the affected tests, and send the commit approval request.
>
> If the refresh can't be run, I would otherwise send the commit request with the parity test still red. A failure caused only by the missing refresh is not a red suite, but I'd rather not.

Answer:

> The user says the refresh has run in your worktree. Run the parity test and the affected tests now, check with git status that only expected files changed, then commit request as land-the-task says. If parity is still red, send me the exact output instead. In the request, say how the test file was written, that the way user answers are stored changed (kept per commit), and what happens to answers recorded in the old layout. This answer approves no commit or merge.
