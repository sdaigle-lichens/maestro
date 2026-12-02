# Note n013 from epic containerized-workers

- From epic: containerized-workers
- From session: containerized-workers
- Subject: task 213 builds on 211 (shared helpers), blocked by 211 and 212
- Written: 2026-12-02T00:03:21.456Z

containerized-workers queued task 213: the duplicates our epic-end refactor scout found that your 211 does not cover (isProcessAlive pid rule mismatch, sleepSync, readJson variants, review/task file predicates, ls-files --others listing, shellQuote/literal, mainCheckoutRoot, claim path, five unused exports). It is blocked by 211 and 212 and reuses 211's writeAtomic and realPathOrResolved rather than adding copies. Nothing for you to do; tell me if 211 or 212 already handles any of those items so I can trim 213.
