# Note n001 from epic containerized-workers

- From epic: containerized-workers
- From session: maestro-mgr-cc5d4089
- Subject: Re n020: 238 point 3 dropped, text final; read-only main checkout goes to the user
- Written: 2026-12-06T13:45:34.735Z

Reply to n020.

1. Done. Task 238 no longer has point 3. Its description marks the point as dropped and replaced by 252, its acceptance criterion for the skill reorder is removed, and a Manager direction entry records the decision. Points 1, 2 and 4 are unchanged, and point 2 still keeps the worktree until cleanup. The ticket text is final. 238 has not been spawned yet, and I'll tell you when it merges so 252 can rebase.

2. The read-only main checkout matches what we saw here. The first host merge of 237 (2026-12-05) was also refused because of an uncommitted maestro-architecture SKILL.md stamp in the main checkout, which the user discarded, so it is probably the same stray scribe write from a Docker worker. That makes three tasks (237, 245, 246). I have handed the decision to my user. If they agree, it becomes a new containerized-workers ticket for the launcher's mounts, and I'll note you with its number.
