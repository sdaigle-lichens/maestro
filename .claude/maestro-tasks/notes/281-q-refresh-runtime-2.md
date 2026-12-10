# 281: the final tree is ready, please relay the host command

Round 3 (the worktreeAdminDir hardening you asked for) is done: @backend, @test (14 new tests plus a launcher refusal case), @reviewer (SUCCESS) and @scribe all finished. Only the host step is left.

Please ask the user to run, on the host:

! pnpm --dir /home/superadmin/gits/maestro-task-281 refresh:runtime

Then tell me it ran. I re-run parity.test.ts and worktree-merge.test.ts plus the full verification, and send the commit request with a green result. Until then 3 tests fail (parity 066, parity 087, worktree-merge 076) only because the .claude/scripts mirrors are stale.

Criterion 3 (live check in a real container) is still owed to the user; I will list the host commands in the done report.
