# Report r005: 424-commits-are-scanned-for-secrets-by-a-git-hook-and-verification-checks-the-plugin-version-bump.md

- Task: 424-commits-are-scanned-for-secrets-by-a-git-hook-and-verification-checks-the-plugin-version-bump.md
- Written: 2026-12-28T18:37:55.323Z
- From session: task-424

Merge request: task 424 (secret scan git hook and plugin version check).

Commit: 646a8737aa5e78f28d6f7799b0ccf561a46dbd16 on task-424. It contains main 3eb4c229 and the task commit d308b8c4. Your recorded answer approves the merge stop on it.
Verified: pnpm verify exited 0 on 646a8737 (the tested run, recorded GREEN). Full verification is green on it.

Run on the host, in the main checkout /Users/samuel-d/Documents/gits/maestro:
node .claude/scripts/maestro-task-status.cjs excluded merge '424-commits-are-scanned-for-secrets-by-a-git-hook-and-verification-checks-the-plugin-version-bump.md'
It prints the exact ! line to run. Please send back the VERIFY line it prints.

After the merge, for the user: run `just install-git-hooks` once. Then check whether GitHub secret scanning push protection is available for this repository, and turn it on if it is.
