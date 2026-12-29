# 424: no cleanup after the merge (user, 2026-12-28)

- User, verbatim: "task 424 is used to test the new size of the agents replies, so after it is merged, don't do the cleanup so I can run some metrics"
- After the verified merge: do not close or stop the worker, run `finish-worker`, close its herdr tab (pane w1:p1R), or remove its worktree, branch, container, transcripts or channel folder.
- 426 has the same hold (its manager: maestro-mgr-d07df4be). `worker-prune` and `prune` cover the whole project: run neither for any task meanwhile.
- Before 424 merges, message 426's manager (main moving makes 426 redo its full run). It was asked to do the same for 424.
- Lifted only when the user says the metrics are done. Then follow cleanup.md.
- After 424: evaluate it with the user before writing any ticket for the portable secret scan or the single landing command. Write them only if they still save cost or tokens, or simplify the workflow.
- User again, 2026-12-28: "don't clean up 424 or 426 until I say so". 426 merged into local main at eb57561e; its hold stays.
- 426: cleaned up per its manager (maestro-mgr-d07df4be), 2026-12-28. The 424 hold stays until the user lifts it.
- When 427 merges: tell maestro-mgr-d07df4be (its task 429 is blocked by 427 and 428).
- User, 2026-12-28: "I like the idea of the portable secret scan, we can wait for 427 to be done before we implement it". After 427 merges: plan it with to-maestro-tasks. Single landing command and the permissions-after-a-version-bump question: not answered yet.
- 431 (user, 2026-12-28: "I agree with your option 1"): evaluates the single landing command and the Haiku landing helper together. Start it only after 427 is MERGED (the tracker shows it ready once 427 is done). 424 stays uncleaned until 431 has measured it. Commit 431 to main only after 428 is merged and recorded.
- 427 merged 2026-12-28 (2422b34e, record 70be84e7). Its worktree, session and transcript are kept too: 431 measures its landing. Clean up 424 and 427 only after 431 has measured both and the user agrees.
