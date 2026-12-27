# Merge request: task 400

Task: 400-a-documented-command-sequence-is-checked-against-the-code-before-hand-off.md (epic post-399-fixes), worker post-399-fixes-400.
Branch task-400 at 1a903fae89d1a419b20303a9c32552fe86e5fea5. It contains the handed base 9d825df86915a33617383d3663b2278130af92f2; the merge said "Already up to date" and added no commit.

Change: one prose line in .claude/handoffs/backend/test.md (the consumers rule; the JSON block is untouched). No file under plugins/ changed, so the project's version rule (every change under plugins/<name>/ bumps its plugin.json version) does not apply: no bump.
This changes a hand-off template under .claude/ that the host and its agents read, so the merge may need the user's recorded answer as a host-run change.

What was run: tested --base 9d825df8, which ran `pnpm verify` (verify_command) on 1a903fae, exit 0. VERIFY PASSED and recorded GREEN. Log: .claude/logs/verify-20261225T181636.log. Full verification green on it.

Host command to merge, printed by `merge` from the container: run `node .claude/scripts/maestro-task-status.cjs excluded docker-merge '400-a-documented-command-sequence-is-checked-against-the-code-before-hand-off.md'` in the host's main checkout. It prints the exact `!` line.
