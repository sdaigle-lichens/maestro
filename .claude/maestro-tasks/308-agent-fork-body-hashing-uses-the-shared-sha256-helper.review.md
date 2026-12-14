# 308 — direction brief (manager review, round 1)

## Goal
hashAgentBody (agent-fork-record.ts) calls the shared `sha256` from shared-stamp.ts instead of an inline createHash; digest byte-identical; libs rebuilt; plugin patch bump.

## Deviations
None from the ticket. The .claude/scripts mirrors still need `pnpm refresh:runtime` from the user (sandbox cannot write them), so parity.test.ts is red on the stale mirror only until that runs.

## Decisions
- Pinned digest computed from the pre-change implementation (input: `name: scribe / description: Docs. / tools: Read` fixture → 135731e3…d8df93) and asserted as a literal in the existing agent-fork test.
- node:crypto import removed from agent-fork-record.ts (no other use).
- Version 0.16.70 → 0.16.71.

## Touches
- apps/maestro/src/core/agent-fork-record.ts
- apps/maestro/test/core/agent-fork.test.ts
- plugins/maestro/scripts/lib/maestro-agent-fork.cjs, maestro-agent-sync.cjs (generated)
- plugins/maestro/.claude-plugin/plugin.json

## Sibling impact
plugin.json version and generated libs overlap with 213, 300, 304 as the ticket already notes (second to merge takes the next patch). The sync lib bundles only sha256 + crypto/fs/path from shared-stamp; no node:sqlite pulled in.

## Questions
None.

## Proposed commit (commit stop)

Base HEAD fa9f2259, branch task-308, worktree /home/superadmin/gits/maestro-task-308. Staged by path (14 files):
.claude/maestro.json (runtimeVersion 0.16.71 from refresh:runtime), .claude/scripts/lib/maestro-agent-sync.cjs (mirror),
.claude/skills/task-queue/SKILL.md, apps/maestro/.claude/skills/{agent-fork-sync,plugin-libs-parity}/SKILL.md,
apps/maestro/src/core/{agent-fork-record,shared-stamp}.ts, apps/maestro/test/core/agent-fork.test.ts,
plugins/maestro/.claude-plugin/plugin.json, plugins/maestro/scripts/lib/maestro-agent-{fork,sync}.cjs,
scribe-output/{agent-fork-sync,plugin-libs-parity,task-queue}.ast.json

Message:

    refactor(agent-fork): hash agent bodies with the shared sha256 helper (308)

    hashAgentBody now calls sha256 from shared-stamp.ts instead of an inline
    createHash; digest byte-identical, pinned by tests (known input plus empty,
    no-frontmatter, multibyte and nameless-frontmatter edges). Plugin libs and
    the .claude/scripts mirror rebuilt; maestro plugin 0.16.71; concept skills
    list the new sha256 caller.

Verified: agent-fork.test.ts 33/33, parity.test.ts 44/44, typecheck green on the working tree; full verification left to the landing.

Committed as d2e07275 (approved r018), rebased onto main as 43b1dd73. The rebase conflicted only on the generated scribe-output/agent-fork-sync.ast.json, regenerated with `code-graph extract agent-fork-sync` (the landing.regenerate tool). Plugin libs rebuilt after the rebase: no drift.

## Proposed commit 2 (commit stop, HEAD 43b1dd73)

main's 95587cf9 also stamped agent-fork-sync 2.2, so this branch's 2.2 collided. Restamped with `code-graph skills stamp agent-fork-sync --bump minor` → 2.3, last-update 43b1dd73. One file: apps/maestro/.claude/skills/agent-fork-sync/SKILL.md (frontmatter only).

Message:

    docs(skills): restamp agent-fork-sync 2.3 after rebase (308)

Committed as fc3aa581 (approved r019).

## Merge plan (merge stop, task-308 tip fc3aa581)

Full verification: `pnpm verify` on fc3aa581 (base main 95587cf9) VERIFY PASSED, recorded GREEN, so full verification green on it; the merge skips its own run when the merged code is identical.

`merge-plan`: MERGE-PLAN READY, BEHIND 0 main, merges=clean. No local changes to restore or set aside; only bookkeeping paths (epic inboxes/state, status.json, review files), which the merge commits itself.

One step (SANDBOX-BLOCKED here, so it is handed to the user as a `!` line):

    CLAUDE_PROJECT_DIR='/home/superadmin/gits/maestro' node '/home/superadmin/gits/maestro/.claude/scripts/maestro-task-status.cjs' merge 308-agent-fork-body-hashing-uses-the-shared-sha256-helper.md

It merges task-308 into main with --no-ff, removes the worktree, deletes the branch, records the landing, and prints the VERIFY line.
