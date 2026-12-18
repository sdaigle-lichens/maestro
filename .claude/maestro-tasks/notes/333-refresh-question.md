# 333: host refresh needed before @test

This task changes plugins/maestro (the template, the landing skills and the renderer). .claude/scripts and .claude/skills/maestro are read-only in this container, so please ask the user to run this on the HOST:

! pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-333 refresh:runtime

Then reply once it has run, with its output. After that I rerun parity.test.ts, final-stop-203, orchestrator-template-commands and refresh-runtime-script. Until then those tests fail only because the mirrors are stale. The maestro-rule-move.cjs bundle was stale before this change, and the refresh rebuilds it too.
