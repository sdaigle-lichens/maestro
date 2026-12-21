# Report r277: 387-the-host-s-writes-into-an-epic-s-worker-writable-folders-refuse-symbolic-links-instead-of-following-them.md

- Task: 387-the-host-s-writes-into-an-epic-s-worker-writable-folders-refuse-symbolic-links-instead-of-following-them.md
- Written: 2026-12-21T20:39:30.459Z
- From session: token-saving-387

# 387 done report

## Outcome
Host writes, creates, mkdirs and unlinks under an epic or task-scope folder, and the host's reads of .verdicts and .answers, now refuse a planted symbolic link or hard link instead of following it. The refusal names the path and says to remove it and run the command again. The task-310 descriptor-based acts moved, behaviour preserved, from worktree-footprint.ts to the new apps/maestro/src/core/no-follow-fs.ts, which worktree-footprint.ts re-exports. The shared stamped-write helper shared-stamp.ts uses it, and so do the tracker's status.json writes and the merge's stamp. plugin.json 0.16.145 -> 0.16.146. The libs are rebuilt; the .claude/scripts mirrors need `pnpm refresh:runtime` on the host.

## Commit and verification
Commit: none yet (uncommitted in worktree task-387; the landing commits).
Run on the working tree: just typecheck (pass); just check (pass); affected tests: no-follow-387.test.ts (37 new) plus 33 existing files, 690 passed, 0 failed; reviewer re-run 17 files, 355 passed. parity.test.ts is red only on stale .claude/scripts mirrors until `pnpm refresh:runtime` runs at the landing.
full verification left to the landing

## Inventory of host writers (sandboxed or excluded)
| Writer | Run as |
|---|---|
| approve / approval-escalate (.verdicts, then state under the lock) | excluded (fixed first) |
| finish-worker (state, .merge-turns tombstone) | excluded (fixed first) |
| docker-merge bookkeeping (merge-turn claim/release, tracker status.json and its stamp) | excluded (fixed first) |
| review-verdict (.verdicts) and the .verdicts/.answers reads | sandboxed |
| answer (.answers) | sandboxed |
| inbox: report, note, review request, question, launch-failed | sandboxed |
| ack and every state write (lock folder, owner file, stamped state.json) | sandboxed |
| createEpic / openTaskScope / ensureScopeTurnDirs (EPIC.md, inbox, .merge-turns, .tested) | sandboxed |
| writeStamped / stampExisting (.stamps in epics, task scopes, tracker) | both |
| writeTestedFile | container only, out of scope |

## guarded-files.txt lines for the user
```
apps/maestro/src/core/no-follow-fs.ts
apps/maestro/src/core/shared-stamp.ts
```
shared-stamp.ts is now in the file's "deliberately left out" comment block, so it also has to be taken out of that block.

## Findings
- guard-design SKILL.md: new row 41 (the folders, the method, what is not covered); row 8 and the "Shared guard helpers" section now name no-follow-fs.ts.
- Still not covered: state.json, inbox entry, and review and question body reads still go by path; nextInboxId and the turn sequence count planted names (nothing is written through them); the container-only stampsOf and isFreshShared twin in maestro-tasks.cjs; on macOS the race is narrowed, not closed.
- Behaviour changes: a symlinked .claude/maestro-tasks folder or epic folder is refused; readScopeRecords throws on a non-link listing error (it used to read as no records); a lock folder planted as a link counts as held until it goes stale, then it is removed.
- epics.ts (>1,500 lines) was not split: moving the lock, inbox, verdict and answer helpers out would create an import cycle.
- Open skill gaps for later: task-queue (maestro-tasks.cjs delegating to maestro-session.cjs) and workers-and-landing (what a refusal means for the manager); scribe.config.json guard-design globs lack no-follow-fs.ts.

## Post-mortem notes (post-mortem-add refused: post-mortem.json out of date in this container; please record on the host)
1. The orchestrator missed the manager review's "on-track, and guard-diff-check prints cold-review" edge, because it printed the workflow edges cut at 2,000 characters. The cold review ran only after backend round 2. Topic: orchestrator route check.
2. Backend round 1 checked the stamp folder but not each stamp entry (stampsOf listed names only), so a link planted under the current stamp name counted as a stamp. @test caught it, which cost one backend and test loop. Topic: name-only listing in a no-follow guard.

## Suggested ticket changes
None for this ticket. A follow-up could cover the remaining by-path reads (state.json, the inbox) and the maestro-tasks.cjs read twin.
