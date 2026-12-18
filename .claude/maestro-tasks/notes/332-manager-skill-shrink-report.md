# Task 332: maestro-manager skill shrink report

## (a) Sizes (characters)

| Part | Before | After |
| --- | --- | --- |
| Frontmatter description | 890 | 501 |
| SKILL.md body (after frontmatter) | 96,884 | 77,533 |
| SKILL.md total (998 -> 890 lines) | 97,818 | 78,078 |
| references/host-worktree.md | - | 5,729 |
| references/docker-workers.md | - | 6,877 |
| references/approval-guard-limits.md | - | 1,591 |
| references/post-mortem-review.md | - | 1,528 |
| references/closed-manager.md | - | 3,048 |

A typical manager session (open or resume an epic, spawn, loop, merge, clean up) loads SKILL.md only:
97,818 -> 78,078 characters (-20.2%). The description, loaded in every session, is 890 -> 501 (-44%).
A session that hits every rare branch loads 78,078 + 18,773 = 96,851, still under the old size.

## (b) Trigger phrases dropped from the description

None of the "Use when" triggers were dropped: manage / coordinate / open / resume an epic, asks a session to
manage a set of tasks, a worker session sends a report or a manager review request, another epic's manager
sends a note: all kept. Added: "manage a lone task by its number or file" (task 235 added the body section
but never a trigger).

Dropped from the description (summary text, not triggers; all still in the body):
- "(direction only: on-track, redirect or escalate)" after "manager review request" (body: **Manager review requests**).
- "finds the live sessions by name", "up to 5 at once; without herdr it prints the claude -n commands to run" (body: **Spawning workers** steps 1-2 and the Fallback).
- "acknowledges each, rewires or adds tickets with to-maestro-tasks, messages the sibling sessions affected" (body: **The loop**).
- "offers maestro-post-mortem" (outdated: the body says never offer /maestro-post-mortem for a worker's items; dropping it removes a contradiction).
- "opens another epic's closed manager when a note asks for a reply" (body pointer in **Other epics** -> references/closed-manager.md).

## (c) Instructions moved or removed

Moved to references, each with a precise read condition in SKILL.md:

| Moved | To | SKILL.md trigger |
| --- | --- | --- |
| Prepare-step branches: NOT ready / NOT copied, the `! git ... worktree add` hand-off, the STOP install notice (GUARDRAILS_PNPM_STORE, the macOS ERR_PNPM_INVALID_NODE_VERSION case), the grant's contents, `advance-branch NOT granted` and hidden user settings, the detached-HEAD commit and advance-branch helper (218, 315) | host-worktree.md | Spawning step 4.0: the prepare output prints NOT ready, NOT copied, STOP:, advance-branch NOT granted or any `!` line; a host worker's commit fails on its branch ref; the user asks what the grant contains |
| Docker one-time setup (image via `excluded worker-image` and its refusals, 339; token; setting), herdr sidebar, container dependency install (216, MAESTRO_WORKER_NO_INSTALL), when each setting takes effect, Code Mode's model-id rule, the image lock, the 191 protections in full | docker-workers.md | Docker runtime paragraph: the launcher prints a setup, image or `maestro worker:` message; the user sets up or asks about Docker or those settings; a container command refuses with `out of date in this container`. Also linked from **Merging a containerized worker's task** |
| Approval guard bypass catalogue | approval-guard-limits.md | **Answering an approval request**: the user asks how far to trust the guard |
| Post-mortem review on request, steps 1-4 | post-mortem-review.md | **Post-mortem items**: the user asks to review the post-mortem items |
| "A manager that is closed" (open-policy table, the question, open-manager, the channel flag) | closed-manager.md | **Other epics** step 2: a --needs-reply note to a manager with no ListAgents entry |

Kept in SKILL.md after review round 1 (manager direction m009: every user-only rule, the approval sequence and every pinned sandbox-exempt command form stays in SKILL.md, never only in references/). Each reference file was scanned for any such item that appeared only there; these now have a one-line rule in SKILL.md, and the reference keeps only the detail:
- the worker-image form `node .claude/scripts/maestro-task-status.cjs excluded worker-image` (run as printed, alone in its call, 600000 ms timeout, a `! ` line handed to the user), in the Docker runtime paragraph; the token step (`claude setup-token`, the token file, `chmod 600`) as the user's step;
- step 4.0: the `! git ... worktree add` line is the user's (never run it yourself or launch before it); the GUARDRAILS_PNPM_STORE pnpm command you run yourself exactly as printed, once, alone in its call, only when your sandbox can write the worktree, else relay the `!`; after `advance-branch NOT granted`, the `! ... --apply --user-settings` and `!` prepare commands are the user's, never run either yourself;
- post-mortem: never change a skill, rule or setting for an item the user has not chosen to fix;
- closed manager: the user's answer is never an approval of a commit, merge or push; never edit `.claude/maestro.json` by hand for it.
The approval sequence (escalate, ask, approval-check, then tell the worker) and the user-only list were never moved. Nothing in approval-guard-limits.md is a command form or a user-only rule.

Kept inline because a decision depends on them in a common path: the per-worker settings rule (recorded
at launch, a change reaches only later workers), `maestro-task-status.cjs sync` after a hand edit and the
`--resume` fix, the docker token/image split (token: user; image: you), "A host worker is not isolated"
with its sandbox.md link, "permission-level protection, not the isolation a Docker worker has", the
python/perl/awk/make text rule, the whole blocked-report section (verbatim), the merge turn and its
suite-failed table, the cleanup steps.

Removed as repetition or history (the rule survives elsewhere):
- The full `node "${CLAUDE_SKILL_DIR}/../../scripts/maestro-epic.cjs"` path, repeated 36 times, replaced by
  one "Command form" definition; the pinned `send` command in **Replying to a containerized worker** keeps the full path.
- The 191 protection bullets duplicated under **Merging a containerized worker's task**: a 4-sentence summary plus the sync rule stay there, the full text is in docker-workers.md.
- The doorbell's "design-time questions were not testable" paragraph: reduced to its two rules (two-entry flag form unverified, the doorbell wins; a prompt on every call: ask the user to allow the tool once), folded into steps 1 and 2.
- "not only `## Blocked by`", "which git may have rewritten", "so its message never says Nothing was rebased over a changed tree": explanation, no decision.
- "Who may decide is unchanged." after the late-verdict rule: restates **Rules that never bend**.
- Duplicate wording of the review-file/prune sandbox paths, and "the manager runs it after the install" in prune: repetition of step 2's single `!` rule.

Deliberately not cut: every pinned phrase (tests below), every command and refusal message, every
"never" rule, the user-only list, the merge-plan sequence (it is the one copy a manager reads before running
step 9), the cleanup sandbox-error rule (pinned and load-bearing), the suite-failed table.

## (d) Test assertions changed

None. Every pinned phrase stayed in SKILL.md verbatim (one re-wrap, keeping "a `SendMessage` from it never
arrives" on one line for epic-wording-201). No test was pointed at a reference file.

## (e) Commands run

- Baseline before edits: `pnpm --filter maestro exec vitest run <20 files>`: 383 passed, 1 skipped.
- After edits: `pnpm --filter maestro exec vitest run <the same 20 files> test/core/manager-plain-questions-266.test.ts`: 21 files, 396 passed, 1 skipped.
- After the review-round-1 fix: the same 21 files, 396 passed, 1 skipped; `just check`: pass.
- `pnpm --filter maestro check`: pass. `just check` (root): pass.
- Lint and typecheck: not run; no code changed (markdown and a JSON version string only; Prettier/ESLint do not cover the skill markdown).
- Full suite: left to the landing.
