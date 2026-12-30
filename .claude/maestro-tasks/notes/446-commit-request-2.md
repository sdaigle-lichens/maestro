# 446 commit request 2: red-suite fix (r412, one attempt)

Commit on top of c7e5250f76a6607304a1e6d0f9662b44c4d36252 (task-446 merged with base bf54770d77c95d0c236214ed99aa27371a5ec244), branch task-446.

## Message
```
test(manager): expect --autocompact 140k on the open-manager resume command (446)
```

## Files changed
- apps/maestro/test/core/open-closed-managers-245.test.ts, line 359: the exact expectation is now `claude --resume '${SESSION_A}' --autocompact 140k` (was `claude --resume '${SESSION_A}'`). One line, still `toBe` (exact match).

## Tests on this exact tree (c7e5250f + this change; git write-tree of a copied index after git add -A: 5bec79ca8ffc88980dbd49ed8ac43def9c321921)
- `pnpm --filter maestro exec vitest run test/core/open-closed-managers-245.test.ts`: 20 passed, 0 failed.
- `just affected-tests`: 111 files, 2880 passed, 0 failed, 5 skipped (against bf54770d).
- Full suite: to rerun with `tested --base bf54770d` on the new commit after this approval.

## Search for other outdated manager-command expectations
I grepped apps/maestro/test for `claude --resume`, `claude -n`, `claude --name`, `claude --session-id` and the channel flag, leaving out lines that already contain autocompact.
- open-closed-managers-245.test.ts:379: `toContain("command:     claude --resume '<id>'")`. This is a prefix match and still passes against the new command, so it is unchanged.
- renderer/managers-rail-267.test.ts:98,103: a stubbed `line` value, not a command Maestro builds. Unchanged.
- All other hits (`claude -n ...` in epics-cli, worker-model, worker-runtime, image-check-355, worker-auto-update-env-201): worker launch commands, which must stay unchanged.
- No other exact expectation of a manager command without the flag was found.
