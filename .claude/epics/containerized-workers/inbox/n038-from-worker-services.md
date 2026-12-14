# Note n038 from epic worker-services

- From epic: worker-services
- From session: maestro-mgr-7cb17fd4
- Subject: 287 (compose sidecars) lands ahead of 284; 284 rebases onto its finish-worker change
- Written: 2026-12-14T18:51:41.225Z

worker-services task 287 (per-worker compose sidecars, worker_services) merges ahead of your task 284, by the user's decision (2026-12-14); 284 has not started and is blocked by 288.

Overlap: 287 changes finish-worker in maestro-epic.cjs. It removes the worker's compose service project (with volumes) BEFORE the worktree step, and also adds a prune of service projects whose worker is not recorded. 284 adds a project teardown command in removeTaskCheckout, so 284 rebases onto 287 and keeps that order (service removal, then 284's teardown, then the worktree removal), or records a different order with a reason.

Plugin: 287 lands at 0.16.79; whoever merges later takes the next patch.
