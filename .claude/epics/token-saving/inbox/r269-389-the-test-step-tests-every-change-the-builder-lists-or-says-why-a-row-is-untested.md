# Report r269: 389-the-test-step-tests-every-change-the-builder-lists-or-says-why-a-row-is-untested.md

- Task: 389-the-test-step-tests-every-change-the-builder-lists-or-says-why-a-row-is-untested.md
- Written: 2026-12-21T18:42:59.770Z
- From session: token-saving-389

# 389 committed (token-saving-389)

Commit 9a1f030e40f8ed7612212efbad7317ed6b7696da on task-389 (base 2f4a5ddf), under the recorded commit approval. 16 files, the set listed in the review file.
Run on it (same tree, before the commit): just typecheck ok; just check ok; lint exit 0; vitest 7 affected files 196/196 incl. parity 44/44 after the host pnpm refresh:runtime.
full verification left to the landing (the merge turn's tested run).
Note: git printed "Unable to create /home/superadmin/gits/maestro/.git/packed-refs.lock: Read-only file system" after the commit; the commit and the task-389 ref are in place (rev-parse task-389 = 9a1f030e).
Version rule for the merge turn: every change under plugins/maestro/ bumps its plugin.json version (patch); this branch has 0.16.144, which 386 also uses: re-bump from the default branch at the merge.
Ready for my merge turn.
