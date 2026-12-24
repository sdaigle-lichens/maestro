# Report r317: 351-one-agent-can-be-placed-at-several-named-steps-of-a-workflow-each-backed-by-an-agent-maestro-generates-and-keeps-in-step.md

- Task: 351-one-agent-can-be-placed-at-several-named-steps-of-a-workflow-each-backed-by-an-agent-maestro-generates-and-keeps-in-step.md
- Written: 2026-12-24T17:51:54.660Z

# 351: the tested run is RED, from the environment, not from the code

**Commit:** 8f3b95f6. It contains bba9edfc: the merge of the handed commit said "Already up to date".

`tested` ran `pnpm verify` and failed at its first step, before any lint, typecheck or test ran:

```
turbo run lint
x IO error: failed to create directory `/Users/samuel-d/Documents/gits/maestro/.turbo/cache`
-> Read-only file system (os error 30)
```

Full log: .claude/logs/verify-20261224T175147.log

**Cause:** turbo resolves its cache to the main checkout's `.turbo/cache`, and that is read-only in this container. The same thing stopped `just typecheck` and `just check` earlier in this task (reviewer and orchestrator), so it is not caused by 351's change.

**Ran directly on the same code before the commit:**
- `pnpm --filter maestro typecheck`: exit 0.
- The 11 affected test files: 345 passed, 5 skipped.
- Parity: 44/44.
- Prettier and lint-file: clean.

**I have not retried or worked around it.** It needs one of:
- a writable turbo cache in the container (a mount, or TURBO_CACHE_DIR set on the worker);
- the full verification run on the host for 8f3b95f6.

Waiting for your routing.
