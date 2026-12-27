# The manager skill is a core of at most 14,000 characters that survives compaction, with its procedures in reference files

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

The published maestro-manager skill is one file of about 68,700 characters (measured 2026-12-26 on plugin 0.16.162). Compaction keeps only the first 5,000 tokens of each invoked skill (25,000 tokens shared by all skills, most recent first; source: https://code.claude.com/docs/en/skills.md), so after every compaction the manager holds a cut-short copy and must load the whole file again. One long manager session loaded it 7 times, about 144,000 tokens or 22% of its context growth.

Split it: SKILL.md becomes a small core that fits in what compaction keeps, and every procedure moves to a file under the skill's references folder, read only when its event happens. This changes published skill text, script messages that name a moved section, the doorbell channel's reload wording, tests (one new size test and the tests that read the manager skill), this repo's own size-cap rule and developer skill, and the plugin version. It changes no guard, approval or command behaviour.

**The limit.** At most 14,000 characters (JavaScript string length, frontmatter included), user decision of 2026-12-26. By an estimate of 3.34 characters per token that is about 4,200 tokens, which leaves room under 5,000. A new test enforces it and names the source of the limit. The two existing size-cap tests keep passing and no base commit moves.

**What the core holds, safety rules and the table first:**
- the role, the command form, and the load rule. The load rule changes: a compaction that keeps the whole core needs no reload; after a compaction, read again the reference file for the event at hand.
- every prohibition, and the user-only list in full. A rule may be worded more briefly, never dropped or left only in a reference.
- every rule that applies at any turn, not at one event. Examples: with manager_plain_questions on, no AskUserQuestion for its own questions, the marker line, and the restating rule for an open question; reading unacknowledged reports before ending a turn while a worker is active.
- one event-to-file table: for each event (opening or resuming, spawning, a report, an approval request, a merge request or merge turn, a pull request merged, a blocked report, a worker's question, a manager review request, a small fix, post-mortem items, cleaning up, an epic boundary, a lone task, another epic's note, a team meeting, a silent doorbell), the file to read, with 'read before you act' wording.
- the loop in compact form, and what the manager does not do.
If all of this can't fit in 14,000 characters, ask the manager with a proposal. Never drop a rule and never raise the limit alone.

**The references.** The command form and the paths to scripts and sibling skills use a skill-folder variable that the harness replaces in SKILL.md when the skill loads. How that variable behaves in a file read later is untested, so no reference uses it: the core states the resolved folder once, and references write <manager skill dir>. containerized-worker.md uses the variable today and is fixed. A relative link moved from the core into references needs one more parent step.

**Section names.** Text in other places points at sections by name: other references, other published skills, the maestro template, script messages (in maestro-task-status.cjs, the approval-escalation hint naming the manager skill 'under the merge turn'; in maestro-epic.cjs, the reply hint naming a section 'A manager that is closed', which no published skill file contains today, so it is already broken: point it at the closed-manager reference) and core messages in epics.ts. Every named section must exist, under that name, in the file the text names. The doorbell channel's server instruction about invoking the skill again is brought in line with the new load rule.

**The saving is measured, not assumed.** Compare the characters loaded before and after for one full scenario: open an epic, spawn one Docker worker, handle one report, one approval request, one Docker merge with its cleanup, with one compaction before the merge. Count the references read on both sides. Avoid a split so fine, or so coarse, that this scenario reads most of the text again.

**Tests that pin wording** keep guarding the same rule in the file where it now lives; a core rule is asserted against the core alone, not against the core and references joined together.

The epic's quality bar applies: list every passage that was moved, reworded or removed, with where it lives now or why it is safe to drop. The plan was reviewed on 2026-12-26 and its findings (F1 to F6) are included here. It runs after the merge turn hand-over task, which edits the same skill and references: split the text as that task leaves it.

## Acceptance criteria

- [ ] SKILL.md of maestro-manager is at most 14,000 characters, and a new test fails above that limit and names the compaction limit and its source
- [ ] The core alone holds every prohibition, the full user-only list and every rule that applies at any turn; tests assert these against the core file alone
- [ ] The core holds one event-to-file table, every file it names exists, and every reference file is named in it
- [ ] The load rule in the core and the doorbell channel's instruction agree: no reload when the whole core survived a compaction, and the event's reference file is read again
- [ ] No file in the skill's references folder uses the skill-folder variable (tested), the core gives the resolved folder, and every relative link in the core and references points to an existing file (tested)
- [ ] Every manager skill section named in a reference, another published skill, the maestro template or a script message exists under that name in the file named (tested)
- [ ] The done report gives the characters loaded before and after for the full scenario, references counted on both sides; the total after is lower and the amount is stated
- [ ] The done report lists every moved, reworded or removed passage with its new place or the reason it is safe to drop; no rule or edge case is lost
- [ ] Tests that pinned manager skill wording still guard the same rule in its new file, and none is deleted or weakened
- [ ] The two existing size-cap tests pass and no base commit moves; the size-cap rule file and the updating-maestro skill describe the new limit
- [ ] The plugin's patch version is bumped once, and the parity test passes once the user has run pnpm refresh:runtime
- [ ] The done report gives the user the exact command to check the split in a real manager session after landing and updating: open an epic, compact, and see that the core is still whole

## Touched surfaces

- plugins/maestro/skills/maestro-manager/SKILL.md and references/ (existing and new files)
- plugins/maestro/scripts/maestro-epic-channel.cjs (instruction text; it has no .claude/scripts mirror)
- plugins/maestro/scripts/maestro-epic.cjs and maestro-task-status.cjs (only messages that name a moved section), with their .claude/scripts mirrors
- apps/maestro/src/core/epics.ts (only if a message names a moved section; then plugins/maestro/scripts/lib/*.cjs is regenerated)
- other published skills and plugins/maestro/templates/maestro/SKILL.md (only pointers to a moved section)
- apps/maestro/test/core/ and test/renderer/ (tests that read the manager skill, one new size and link test)
- .claude/rules/maestro-manager-size-caps.md, .claude/skills/updating-maestro/SKILL.md, and other developer skills that name a moved section
- plugins/maestro/.claude-plugin/plugin.json (version, patch; whoever merges bumps)
- Overlaps 410 on the manager skill, its references, maestro-epic.cjs and plugin.json: runs after it

## Blocked by

- `410-giving-a-docker-worker-the-merge-turn-also-records-its-commit-approval-so-it-asks-for-none-before-bringing-in-main.md`

## Manager answers

The manager answered these questions of yours. They are settled: do not ask them again. An answer is never an approval.

### q085 (2026-12-27T11:34:24.914Z)

Question:

> # 412: host refresh before the commit
>
> **What I need:** please have this run on the host (land-the-task step 5; a container cannot write .claude/scripts):
>
>     ! pnpm --dir /Users/samuel-d/Documents/gits/maestro-task-412 refresh:runtime
>
> and tell me when it has run.
>
> **Why:** the change edits plugins/maestro/scripts/maestro-epic.cjs and maestro-task-status.cjs (message text only). Their .claude/scripts mirrors are stale, so parity.test.ts and worktree-merge.test.ts (byte-identity) fail until the refresh runs. Every other affected test passes.
>
> **What I do next:** once it has run, I re-run the parity test and the affected tests, then request the commit approval.
>
> **Otherwise:** I wait. I won't commit with the mirrors stale, because the parity test would stay red.
>
> **Version note for the merge turn:** plugin.json was bumped as a patch, 0.16.163 → 0.16.164, from the base 872ba51d. If the default branch has moved past 0.16.163 by the merge turn, the host applies the version rule there (one patch above the default branch's version).

Answer:

> The user has run pnpm refresh:runtime for your worktree. On the host, the .claude/scripts copies of maestro-epic.cjs and maestro-task-status.cjs are now identical to the plugin sources. Rerun the parity test, worktree-merge.test.ts and the affected tests, then request the commit approval. Your version note is right: main is still at 0.16.163, so 0.16.164 stands for now.
