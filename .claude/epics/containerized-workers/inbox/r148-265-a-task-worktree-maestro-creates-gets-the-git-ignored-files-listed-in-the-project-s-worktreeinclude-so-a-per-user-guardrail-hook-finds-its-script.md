# Report r148: 265-a-task-worktree-maestro-creates-gets-the-git-ignored-files-listed-in-the-project-s-worktreeinclude-so-a-per-user-guardrail-hook-finds-its-script.md

- Task: 265-a-task-worktree-maestro-creates-gets-the-git-ignored-files-listed-in-the-project-s-worktreeinclude-so-a-per-user-guardrail-hook-finds-its-script.md
- Written: 2026-12-07T22:39:07.642Z
- From session: containerized-workers-265

Done report for task 265.

Outcome: worker-worktree, worktree and freeform-check copy the git-ignored paths listed in the main checkout's .worktreeinclude into the new worktree before the commit grant; settings.local.json merged, never replaced; tracked, missing, not-ignored, existing, out-of-repo and symlink-outside paths skipped and named with reasons. Docker worker gets it through worker-worktree (launcher runs it in-container), no extra code. Plugin 0.16.38.

Commit: 517a44dfe3061bca58671ba941cc5a800e9aef05 on task-265. Verified: full just verify green on this exact tree (lint, check, typecheck, test: 321 files, 6174 passed, 0 failed), parity.test.ts 44 passed; nothing changed after that run.

Findings: @test found a real defect (tracked glob/folder matches not named; mixed folder mislabelled), fixed by @backend and re-verified. Gaps without tests: adopting an existing worktree via 'worktree' does not re-copy; Docker path rests on code reading. Docs: task-queue and maestro-architecture skills (maestro-manager skill wording unchanged, still accurate).
Suggested ticket changes: none. Overlaps 264 and 222: the second merger rebases and takes the next patch.
