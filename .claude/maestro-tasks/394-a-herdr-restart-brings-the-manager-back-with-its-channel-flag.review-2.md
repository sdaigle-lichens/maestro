# 394: commit request (task branch task-394, on 75ff9c1aa0)

## Changed
- **New:** apps/maestro/src/core/manager-herdr-resume.ts. It decides when to report and builds the two herdr calls, and holds the record and the retry. It starts no processes itself.
- **Hook:** plugins/maestro/scripts/maestro-session-name.js runs the herdr calls in a detached child, attempt 1 at SessionStart and retries at UserPromptSubmit, at most 5 per start.
- **Exports:** apps/maestro/src/core/plugin-entries/maestro-epic.ts. The generated plugins/maestro/scripts/lib/maestro-epic.cjs and the .claude/scripts mirrors (maestro-epic.cjs, maestro-session-name.cjs) were refreshed on the host.
- **Test:** apps/maestro/test/core/manager-herdr-resume-394.test.ts (19 tests, spawning the real hook against a fake herdr).
- **Docs:** .claude/skills/maestro-architecture/{SKILL.md, sub-concepts/herdr-relay.md} and .claude/skills/workers-and-landing/SKILL.md, plus scribe-output/{maestro-architecture,workers-and-landing}.ast.json (code-graph apply).

## Did
- @backend: probe runs 1 to 4 on the host, then built row G per q071, and fixed the pane-id gate after @test round 1.
- @test: round 1 found the pane-id defect; round 2 green.
- @reviewer: SUCCESS, every q071 point met.
- @scribe: docs aligned with the final code.

## Deviations from the ticket
- None in scope. The not-supported note was not written: the probe showed herdr supports it (q071).
- Known limit, documented: a stored command outlives its manager, because a release drops the command.

## Verified
- Commit: the proposed commit on top of 75ff9c1aa0.
- Run on it: `just typecheck` ok, and the 12 affected test files pass 306 of 306 (parity included, after the host refresh). Prettier and lint are clean.
- **Full verification left to the landing** (the tested run in the merge turn).
- The user's live herdr restore check has not been done. Its steps are in notes/394-herdr-restart-channel-flag.md.

## Not committed
- .claude/maestro.json: only runtimeVersion 0.16.147 -> 0.16.150, a side effect of the refresh.
- .claude/maestro-tasks/notes/394-* (untracked notes and probe), and the 4 git-ignored probe run logs (394-herdr-probe-run{1..4}.log), which exist only in the worktree. I propose to waive those logs at merge (`--accept-ignored`), since the note quotes the evidence. That decision is the user's.

## Version rule
Every change under plugins/maestro/ bumps plugins/maestro/.claude-plugin/plugin.json. This is a **patch**: no new skill, agent, command or hook event. The host applies it in the merge turn, from the default branch's version.

## Proposed commit message
    feat(maestro): give herdr a manager's resume command with its channel flag (394)

    With manager_channels on, a recorded manager in a herdr pane reports
    --state unknown, then the same call with
    'claude --resume <id> --dangerously-load-development-channels plugin:maestro@<mp>',
    retried at later prompts (max 5 per start), never blocking the hook.

    Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

## Note for the approver
This commit changes .claude/skills/** and the .claude/scripts mirrors, files the host runs. By the approval rules, that needs the user's answer, not a manager record alone.
