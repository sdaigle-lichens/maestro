# Commit request: task 407 red-suite fix (one attempt), on top of cb309bb960f9250c89212c62cb15b63edfec5f02

## Proposed message
```
test(407): protected-copy-docker-324 reads the worker marker as isContainerWorker does

host, empty and unset keep the host text; Docker and ' docker ' now assert the
worker text, as docker does. No assertion dropped, no product code changed.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```

## Files
- apps/maestro/test/core/protected-copy-docker-324.test.ts (only file changed)

## Test diff
```diff
diff --git a/apps/maestro/test/core/protected-copy-docker-324.test.ts b/apps/maestro/test/core/protected-copy-docker-324.test.ts
index 7bef51cd..f3e6a5d8 100644
--- a/apps/maestro/test/core/protected-copy-docker-324.test.ts
+++ b/apps/maestro/test/core/protected-copy-docker-324.test.ts
@@ -74,11 +74,25 @@ describe("a Docker worker runs worktree and freeform-check itself (324)", () =>
     expect(text.startsWith("! ")).toBe(false);
   });
 
-  it("a runtime other than docker keeps the host text", () => {
+  // 407: the marker is read one way (isContainerWorker, trimmed and lowercased): `host`, empty and unset
+  // keep the host text; `Docker` and ` docker ` are the same worker as `docker`.
+  it("a runtime that is not docker, read as isContainerWorker reads it, keeps the host text", () => {
     recordInstalledPlugin(home);
-    for (const runtime of ["host", "", "Docker"]) {
+    const hostText = protectedCommandFor(main, "worktree", "", { env: envFor() });
+    expect(hostText.startsWith("! ")).toBe(true);
+    for (const runtime of ["host", ""]) {
       expect(protectedCommandFor(main, "worktree", "", { env: envFor({ MAESTRO_WORKER_RUNTIME: runtime }) })).toBe(
-        protectedCommandFor(main, "worktree", "", { env: envFor() })
+        hostText
+      );
+    }
+  });
+
+  it("Docker and ' docker ' get the worker text, as docker does (407)", () => {
+    recordInstalledPlugin(home);
+    const workerText = protectedCommandFor(main, "worktree", "", { env: docker() });
+    for (const runtime of ["Docker", " docker "]) {
+      expect(protectedCommandFor(main, "worktree", "", { env: envFor({ MAESTRO_WORKER_RUNTIME: runtime }) })).toBe(
+        workerText
       );
     }
   });```
Kept: `host` and `""` assert the host text, and the unset baseline is now asserted to be a `! ` host line. Moved: `Docker` goes from the host side to the new worker case, with ` docker ` added beside it. No assertion was dropped.

## Verified on this tree
- protected-copy-docker-324.test.ts: 36/36
- Every test file under apps/maestro/test that mentions MAESTRO_WORKER_RUNTIME, plus parity.test.ts: 110 files, 2660 passed | 13 expected fail | 8 skipped. Of the 115 paths rg matched, 5 are helpers or fixtures, which vitest does not run as test files.
- `just typecheck` ok
- Full verification: after the commit, `tested --base 2fca759b`
