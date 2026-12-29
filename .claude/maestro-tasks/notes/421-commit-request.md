# 421 commit request

Proposed commit on task-421 (one file: apps/maestro/test/core/refresh-runtime-script.test.ts):

```
test(maestro): leave .mcp.json out of the stale plugin copy (421)

Claude Code's sandbox refuses to write a file named .mcp.json inside the
project, so the stale-plugin helper of refresh-runtime-script.test.ts
stopped with EPERM. The copy now skips that one file; it stays in
node_modules/.cache and no assertion or skip changed.
```

- Change: the stale plugin copy helper skips plugins/maestro/.mcp.json, with a comment saying why. The copy stays in node_modules/.cache. No assertion, skip, plugin file or version changed.
- Checks run on the uncommitted change (base 45490100): refresh-runtime-script.test.ts 11/11 passed, just typecheck passed, just lint-file passed. Run in the Docker worker, not inside Claude Code's sandbox.
- Review: SUCCESS. Docs: no change needed.
- Full verification left to the landing (the tested run in the merge turn). The sandbox host check (test file passes, just verify green, SANDBOX SKIPS 22) is the manager's.
- No sandbox-skipped-tests line is needed: this file is not on that rule's covered list.
