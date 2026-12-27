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
