# Report r001: 424-commits-are-scanned-for-secrets-by-a-git-hook-and-verification-checks-the-plugin-version-bump.md

- Task: 424-commits-are-scanned-for-secrets-by-a-git-hook-and-verification-checks-the-plugin-version-bump.md
- Written: 2026-12-28T17:52:18.471Z
- From session: task-424

outcome: task 424 built and reviewed: secret scan (staged/tree/range), allowlist, hook installer (just install-git-hooks), plugin version check, lint wiring, CI fetch depth/base, shortened plugin-publishing rule, use-just-commands rule lines. No change under plugins/.
commit: none yet; work uncommitted on task-424 at 98a90d1cb361d9e3d71621330168a6e61ef0b02c (base 98a90d1cb361d9e3d71621330168a6e61ef0b02c).
ran: pnpm --filter maestro typecheck: pass; vitest on 4 files secret-scan-424, secret-hook-424, plugin-version-424, secret-hook-commit-424: 147 passed; lint-file on new tests clean.
full verification left to the landing. Tree mode and just lint pass only after commit (allowlist read from HEAD, per spec).
findings: one false alarm on this repo: apps/maestro/test/core/approval-guard-231.test.ts:62 private-key (PEM header stub, no key material), cleared by an exact file+rule allowlist entry with a reason. Defect fixed in-loop: load-time crash of the scan copy exited 1 (findings path), now exits 2 via import() in the hook.
user after merge: run just install-git-hooks once; check whether GitHub secret scanning push protection is available for this repo and turn it on.
post-mortem: p002 (commit gate blocks test repos, high), p003 (unverified write reported done), p004 (answer assumed an unavailable tool), p005 (crash exit code, low).
ticket changes: none.
