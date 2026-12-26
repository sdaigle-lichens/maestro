# Report r003: 400-a-documented-command-sequence-is-checked-against-the-code-before-hand-off.md

- Task: 400-a-documented-command-sequence-is-checked-against-the-code-before-hand-off.md
- Written: 2026-12-25T18:13:02.824Z

Outcome: task 400 done. The consumers rule in .claude/handoffs/backend/test.md now asks for one row per new or changed command in a skill or reference file's command sequence, when this repo's own scripts define the command and it can run on a temp project. Each row is checked against the code, including a second call on the same item. Two exclusions: commands that cannot run on a temp project or are not this repo's own (git push, gh, a command handed to the user), and unchanged commands. "consumers": [] stays right when nothing qualifies.

Commit: 1a903fae89d1a419b20303a9c32552fe86e5fea5 on task-400. Commit approved by the user's recorded answer (r002).
What was run on it: git diff review. One prose line in .claude/handoffs/backend/test.md; the JSON block is untouched; git diff --stat -- plugins is empty. No tests cover this text. Full verification left to the landing.

Findings: no published plugin file changed, so no version bump. This changes a hand-off template under .claude/, which agents get injected and the host reads, so the merge may need the user's recorded answer (host-run change).
Post-mortem: p001. The async @scribe report was not settled into the plan, so the step had to be marked by hand. Also: approval-request needed --from post-399-fixes-400, because the claim recorded no session name.
Suggested ticket changes: none.
