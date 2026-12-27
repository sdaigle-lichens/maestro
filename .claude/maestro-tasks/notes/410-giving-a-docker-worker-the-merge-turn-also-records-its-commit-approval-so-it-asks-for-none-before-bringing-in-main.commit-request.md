# Commit request: task 410 (task-410, base cc747af77519aaeb19d683064ca10bae710f3712)

Commit on task-410 in /Users/samuel-d/Documents/gits/maestro-task-410. The approval is asked for at HEAD cc747af77519aaeb19d683064ca10bae710f3712, before the commit.

## Proposed message

    feat(epic): record a Docker worker's commit approval when it gets the merge turn (410)

    approve --merge-turn <task> --base <sha> gives the turn and writes the
    commit approval for the branch tip only when every fact holds (Docker
    worker on a manager-judged route, recorded manager caller, last commit
    record an approval at the tip or its single child, no rejection, pending
    escalation or replaced user answer, all facts readable). Otherwise it
    writes nothing and names today's request. User answers are also kept per
    commit so a later record cannot hide them. Plugin 0.16.163.

## Files (staged by path, all of them the task's own)

- Source: apps/maestro/src/core/{manager-approval.ts, merge-turn-gate.ts, runtime-instructions.ts, plugin-entries/maestro-epic.ts}
- Tests: apps/maestro/test/core/merge-turn-297.test.ts (updated), apps/maestro/test/core/merge-turn-handover-410.test.ts (new)
- Plugin: plugins/maestro/.claude-plugin/plugin.json (0.16.162 -> 0.16.163), scripts/maestro-epic.cjs, scripts/maestro-task-status.cjs, scripts/lib/maestro-epic.cjs and lib/maestro-stop-instructions.cjs (rebuilt), skills/land-the-task/{SKILL.md, references/containerized-worker.md}, skills/maestro-manager/{SKILL.md, references/containerized-worker.md}
- Host refresh output (pnpm --dir <WT> refresh:runtime): .claude/scripts/{maestro-epic.cjs, maestro-task-status.cjs, lib/maestro-epic.cjs, lib/maestro-stop-instructions.cjs}; .claude/maestro.json and .claude/agent-forks.json (only the version stamp 0.16.162 -> 0.16.163)
- Developer skills: .claude/skills/guard-design/sub-concepts/merge-turn-gate.md, task-queue/{SKILL.md, sub-concepts/landing.md}, workers-and-landing/{SKILL.md, sub-concepts/approval-records.md, sub-concepts/landing-code.md}

This changes skills, plugin files, settings-adjacent config (.claude/maestro.json) and .claude/scripts, so the user's answer is needed, not the manager's alone.

## How the test file was written

apps/maestro/test/core/merge-turn-handover-410.test.ts was saved by hand on the host by the user (q079-q081). Auto mode and the Maestro landing gate refused every agent write of a file with git merge/commit fixtures. Its fixtures are built from pieces, as guard-design testing rule 2 says, which the user allowed for this one file. Later (q083) @test added one test, "a kept user answer that cannot be read", and its import with two Edit calls. Nothing refused those, and the user saved nothing else.

## Change to how user answers are stored

writeApproval with source user now also keeps the answer at <keyDir>/<stop>.user-answers/<commit>.json, written atomically and never pruned. userRecordFor reads the newest record, then the kept answers, and throws on anything unreadable. approveStop and escalateStop refuse on that error, and the merge-turn hand-over writes nothing. So a later manager record can no longer hide a user's answer.

**Answers recorded in the old layout** (before this change): they live only in the newest-record file, not in the kept folder. As long as that file is still the newest record for the stop, it is read as before. Once a later record replaces it, the old answer is no longer seen, exactly as before this change. Nothing migrates them. Only answers recorded from now on are protected.

## Checks on the working tree (this commit's content)

- parity.test.ts: 44/44 passed (after the host refresh)
- merge-turn-handover-410, merge-turn-297, containerized-merge-wording-189: 69/69 passed
- Earlier on the same code: typecheck exit 0; 48 approval-related files 1418 passed, 3 skipped; prettier clean; lint-file exit 0; final review SUCCESS; cold review SUCCESS (round 3)
- Full verification left to the landing (the tested run of the merge turn)
