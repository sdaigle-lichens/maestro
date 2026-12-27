# 408 commit request

**Task:** 408-the-pinned-git-guard-reads-a-shell-started-through-another-program.md
**Branch:** task-408, HEAD 2521d435 (base; nothing committed yet)
**Status:** done. Every plan step passed (@backend, manager review m005 on-track, @test, @reviewer, @scribe; the cold review ran 2 rounds, then hit its cap).

## Proposed commit message

    fix(408): the pinned git guard reads a shell started through another program

    The git spawn planner now scans the words behind a wrapper program (env,
    nice, timeout, command, exec, xargs, sudo, doas, setsid, find -exec, time,
    flock, script, watch, parallel, stdbuf, ...) for git or a shell, in both the
    string and argv forms, as the approval guard does. A shell's -c script is
    read by the same rules, a shell reading stdin is refused, and env -S,
    script -c, flock -c, watch and parallel text is read as a command. Settings
    that drop the pin (env -i/-u/-C, env PATH=/GIT_*=, exec -c in any option
    order, sudo/doas before git) are refused. The scan lives in the new leaf
    module git-spawn-wrappers.ts. Guard-design row 44 records the accepted false
    refusals and the forms still unread.

    Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

## Files staged (by path)
- apps/maestro/src/core/git-spawn-wrappers.ts (new), apps/maestro/src/core/protected-plugin.ts
- apps/maestro/test/core/git-wrappers-408.test.ts (new)
- .claude/skills/guard-design/SKILL.md, .claude/skills/guard-design/guarded-files.txt, apps/maestro/.claude/skills/plugin-libs-parity/SKILL.md, scribe-output/guard-design.ast.json
- plugins/maestro/.claude-plugin/plugin.json (0.16.161; becomes 0.16.162 in the merge turn as directed)
- plugins/maestro/scripts/lib/{maestro-epic,maestro-skill-availability,maestro-stop-instructions,maestro-worker-runtime}.cjs (generated) and their .claude/scripts/lib mirrors
- .claude/maestro.json, .claude/agent-forks.json (runtimeVersion / pluginVersion stamps 0.16.160 -> 0.16.161, written by the host's pnpm refresh:runtime)

This changes skills (guard-design, plugin-libs-parity) and host-run files (.claude/scripts/lib, .claude/maestro.json).

## Verified
- Commit: the working tree on 2521d435, after the host's pnpm --dir <WT> refresh:runtime.
- just typecheck: passed.
- vitest over parity, git-wrappers-408, planted-git-289, pinned-refusal-289, shell-names-407, worktree-teardown-284, merge-turn-297 and landing-212: 8 files, 994 passed, 6 skipped, 0 failed. The parity test is green.
- The new test file failed 163 of 232 at base 2521d435 (@test's run), which shows the tests fail before the fix.
- full verification left to the landing (the tested run of the merge turn).
