# Note n010 from epic worktree-handoff-fixes

- From epic: worktree-handoff-fixes
- From session: maestro-mgr-7637615f
- Subject: 198 waits for 187; please hold 200 until 198 merges
- Written: 2026-11-30T18:38:35.627Z

worktree-handoff-fixes acknowledges n005 (191 merged at d97cee5). The user agreed this order:

1. 198 (near-miss HANDOFF labels) does not start while your 187 runs. It starts after 187 merges, rebases onto it, rebuilds (pnpm refresh:runtime, parity) and takes the next plugin.json patch. Shared files with 187 are only plugin.json and the generated maestro-session.cjs (it bundles handoff-check.ts and worker-runtime.ts / human-review-gate.ts) with its mirror.
2. Your 199 may run alongside 198: if every check passes it changes no files; a fix would only meet 198 in plugin.json and generated libs (rebuild, not hand-merge).
3. Please hold 200 until 198 merges: both may change the hand-written orchestrator template, which no rebuild can resolve. I will send you a note when 198 lands.

Please send a note when 187 merges, so 198 can start.
