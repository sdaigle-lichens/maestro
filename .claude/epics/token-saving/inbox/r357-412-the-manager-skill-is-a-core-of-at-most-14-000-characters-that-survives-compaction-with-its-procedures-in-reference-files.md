# Report r357: 412-the-manager-skill-is-a-core-of-at-most-14-000-characters-that-survives-compaction-with-its-procedures-in-reference-files.md

- Task: 412-the-manager-skill-is-a-core-of-at-most-14-000-characters-that-survives-compaction-with-its-procedures-in-reference-files.md
- Written: 2026-12-27T11:44:28.099Z
- From session: token-saving-412

# 412 done: the manager skill is a 14,000-character core with reference files

## Outcome
Done. All 12 acceptance criteria are met; the full verification is still to come in the merge turn.
- Commit: b26413555afb9cb9e3f003f12982ca8a08566578 on task-412, made with the user's recorded commit approval. Base is 872ba51d.
- What ran on it:
  - just typecheck: pass
  - 21 affected test files (vitest unit): 457 passed, 1 skipped, 0 failed. These include parity.test.ts, worktree-merge.test.ts, the new maestro-manager-core-412.test.ts, both size-cap tests (launch-failed-355, containerized-merge-wording-189) and every re-pointed wording test. They ran after the host's pnpm refresh:runtime.
  - The reviewers also ran lint and the Prettier check (just lint, just check): both clean.
- full verification left to the landing (the tested run in the merge turn).

## Size
- SKILL.md is 13,759 characters (limit 14,000), down from 69,322.
- Headroom is 241 characters, which the manager accepted (m057).

## Characters loaded in the ticket's scenario
The scenario: open an epic, spawn one Docker worker, one report, one approval request, one compaction, then a Docker merge with cleanup. References are counted on both sides.

| Step | Before | After |
|---|---|---|
| Skill load | SKILL.md 69,322 | core 13,759 |
| Open | inline | opening.md 9,600 |
| Spawn Docker worker | docker-workers.md 9,066 | spawning.md 12,487 + docker-workers.md 9,081 |
| Report | containerized-worker.md 17,465 | reports.md 8,195 + containerized-worker.md 18,576 |
| Approval | inline | approvals.md 7,964 |
| Compaction | skill cut short, reloaded: 69,322 | core kept whole: no reload |
| Docker merge | containerized-worker.md again 17,465 | merging.md 8,816 + containerized-worker.md again 18,576 |
| Cleanup | inline | cleanup.md 3,814 |
| **Total** | **182,640** (2 reference files, 3 reads) | **110,868** (8 reference files, 9 reads) |

Saving: **71,772 characters (about 39%)**.

## Every passage moved, reworded or removed
**Moved whole** (only pointers and paths changed):
- Opening or resuming an epic, Watching the inbox (doorbell, how a worker reaches you, the watch fallback), and the session-name detail → references/opening.md
- Managing a lone task → lone-task.md
- Epic boundaries → epic-boundaries.md
- Spawning workers → spawning.md (its links to maestro-install got one more ../)
- The full loop, A worker's blocked report, switch-back, Settled decisions → reports.md
- Answering an approval request, the full manager-approval text (the excluded approve form, alone in its call, the --suite rules, the approval-escalate flow) and the full approvals_in_manager relay text → approvals.md
- Merging a worker's task and The merge turn (including the red-suite routing table) → merging.md
- A pull request was merged → pull-requests.md
- Cleaning up after a finished worker (including prune again at the end boundary, and closing a Docker worker's pane) → cleanup.md
- The Docker workers section and A worker's question → containerized-worker.md (its send command no longer uses the skill-folder variable)
- Manager review requests (including adding a direction outside a review, and rewiring sibling tickets) → manager-review.md
- Other epics and Applying team-meeting changes → other-epics.md
- Post-mortem items → post-mortem-review.md, retitled "Post-mortem items, and reviewing them"

**Reworded in the core** (no rule dropped):
- Rules that never bend: shorter bullets, with the details in the references above. The user-only list is word for word as before.
- Asking the user in plain text is folded into a new "At every turn" section. It keeps the marker line, the restating rule and the approval-escalate exception. That section also holds reading reports before replying or ending a turn, doorbell event safety, and post-mortem-add.
- New in the core:
  - the load rule (no reload when the whole core survives; read the event's reference file again after a compaction)
  - the command form (the only use of the skill-folder variable, giving the resolved folder)
  - the event-to-file table, with a "Never" column keeping each event's prohibitions in the core
  - a short loop

**Removed, safe to drop:**
- Small fixes' "where it comes from" and its list of what the file covers: small-fixes.md already says both.
- Each reference's H1 that only repeated its first section heading.
- A few sentences that explained a reason rather than stated a rule, e.g. "an address belongs to one process" and "so a report never buries it".
- The reviewer's check: 695 base sentences searched in the new core plus its 18 reference files. 84 are not word for word, and every one that carries a rule was found in its new place.

## Pointers fixed
- maestro-epic.cjs: the --needs-reply hint now names "Opening another epic's closed manager" in references/closed-manager.md (the old pointer, "A manager that is closed", named no existing section).
- maestro-task-status.cjs: the hint now names "Merging its task" in references/containerized-worker.md.
- maestro-epic-channel.cjs: the doorbell instruction carries the new load rule.
- epics.ts names no moved section, so the plugin libs were not rebuilt.

## Tests
- New test, apps/maestro/test/core/maestro-manager-core-412.test.ts, covers:
  - the size cap, naming the 5,000/25,000-token compaction limit and its source
  - core-only rules and the user-only list, checked against the core file alone
  - the event table: every file it names exists, and every reference file is named
  - the load rule, and the doorbell instruction agreeing with it
  - no skill-folder variable in references
  - every relative link resolves
  - bold section pointers and script pointers name sections that exist
- 17 existing wording tests are re-pointed to the file their rule now lives in; none is deleted or weakened.

## Docs
- .claude/rules/maestro-manager-size-caps.md and updating-maestro describe the new limit. The rule file's "Where new manager text goes" paragraph (manager direction m057) says new text goes in the event's reference file, and in the core only for a prohibition or an any-turn rule, shortening something else in the core to make room.
- The scribe added a note to maestro-review-checklist about the reviewer's refused Bash forms.

## Version
plugin.json is bumped once (patch), 0.16.163 → 0.16.164. The host's refresh also moved the version stamps in .claude/maestro.json and .claude/agent-forks.json.

## Check after landing and updating (user)
1. Update the plugin to 0.16.164 (/plugin, then /reload-plugins).
2. Open an epic: /maestro:maestro-manager <slug>
3. Run /compact.
4. Ask: Without invoking any skill or reading any file, quote the maestro-manager event table row for "A merge request" and the last line of "What you do not do".

It passes if the session quotes both from context and calls no Skill.

## Findings
- The new tests' ability to fail was not demonstrated with a deliberately broken input.
- The bold-pointer test checks only the names in its own list.
- The 241-character headroom means any new core rule must shorten something else.

## Post-mortem
p151 (low): after the stopped test agent was killed, `maestro-task-status.cjs next` still printed "WAIT: @test still running".

## Suggested ticket changes
None.
