# Question q083: 410-giving-a-docker-worker-the-merge-turn-also-records-its-commit-approval-so-it-asks-for-none-before-bringing-in-main.md

- Task: 410-giving-a-docker-worker-the-merge-turn-also-records-its-commit-approval-so-it-asks-for-none-before-bringing-in-main.md
- Question file: .claude/maestro-tasks/notes/410-giving-a-docker-worker-the-merge-turn-also-records-its-commit-approval-so-it-asks-for-none-before-bringing-in-main.question-5.md
- Written: 2026-12-27T01:48:52.605Z
- From session: token-saving-410

# 410: optional test cases from the re-review (one question, per q082)

@test round 3 passed:
- the one-file format recipe changed layout only;
- type check passed;
- 48 approval-related test files: 1418 passed, 3 skipped;
- `just lint-file` exit 0.

@test finds every acceptance criterion covered. **No new case is required.** @reviewer is starting now.

**Recommended (not required):** a regression test for round 2's fail-closed path. It runs the hand-over with the kept user answers folder replaced by a file, and expects no record, the turn still given and the request named. The user would add it by hand to apps/maestro/test/core/merge-turn-handover-410.test.ts, after the test "the user already answered the commit stop at the tip", and add `userAnswersFolder,` to the manager-approval.js import list. This snippet has NOT been run:

```ts
  it("a kept user answer that cannot be read: not written, the turn still given", () => {
    setWorker();
    const approved = head(wt);
    const tip = commitFile(wt, "work2.txt", "more\n");
    userApproves("commit", tip);
    seed("approved", approved);
    const folder = userAnswersFolder(approvals, key());
    fs.rmSync(folder, { recursive: true, force: true });
    fs.writeFileSync(folder, "not a folder");
    const res = approveTurn();
    expect(res.status, res.stderr).toBe(0);
    expect(res.stdout).toContain("no commit approval was recorded with the turn: a fact could not be read (");
    expect(res.stdout).toContain(`The worker requests the commit approval as before (${REQUEST}): judge it as usual.`);
    expect(readState().merge_turn).toMatchObject({ task: TASK, base: handed });
  }, 60_000);
```

**Optional, not drafted:**
- approveStop refused after a user answer and a later record for another commit;
- a later escalation for another reason at a user-rejected commit is refused;
- one commit kept under both its short and full hash (worst case, the user is asked again).

**Choose one:**
1. Skip all of these.
2. The user adds the recommended snippet, then @test runs it.
3. Queue the optional ones as a follow-up ticket.

**If unanswered, I assume option 1.** The landing gives the user the snippet as a suggestion.
