# Report r100: 355-the-manager-learns-a-docker-worker-cannot-launch-before-the-launch-or-from-the-inbox-right-after-a-refused-one.md

- Task: 355-the-manager-learns-a-docker-worker-cannot-launch-before-the-launch-or-from-the-inbox-right-after-a-refused-one.md
- Written: 2026-12-18T21:44:07.092Z
- From session: token-saving-355

Outcome: task 355 done and committed on task-355 at b8b1350a44dcfc735ab3fdebe6270958889f7439 (base da2075b5).

Run on it: just typecheck passed; 12 affected test files (parity.test.ts after the host refresh:runtime, image-check-355, launch-failed-355, epics-cli, epic-inbox-ids-173, epic-doorbell-246/247, worker-runtime-cli, worker-prune-docker-180, pinned-image-prune-339, worker-launch-refusal-329, worker-launcher-lib-216): 250 passed. Full verification left to the landing (my tested run in the merge turn).

What landed: Part 1 image --check + image record (written by builds, removed by prune), ready prints the build step and changed inputs or one unknown line before Docker launch lines, never calls docker, not sandbox-exempt. Part 2 launch-failed (fNNN) inbox kind written on any refusal before docker run, deduped while unacknowledged; reports/show/ack/orphan recovery/watch/doorbell/channel instruction handle it. SKILL.md sentence shorter. plugin.json 0.16.121 -> 0.16.122 (version rule: patch bump over the default branch's version, apply in the merge turn if main moved). Dev docs: workers-and-landing, task-queue, guard-design skills.

Known limits: the first ready after landing says image state unknown until the next build; an image removed outside the plugin is caught only by a launch-failed entry.

Findings (non-blocking, judged by @reviewer): an image --with-package build overwrites the record with a tag run never uses (false stale/unknown possible, never false current); the host launcher writes inbox/fNNN by path into a worker-writable folder (wx, same accepted pattern as addWorker; noted in guard-design); acknowledgeReport's error text still says "has no report or note" for an unknown launch-failed id.

Host-run files changed (.claude/scripts mirrors, .claude/skills, .claude/maestro.json runtimeVersion): the merge needs the user's recorded answer (host-run-change).

Route notes / post-mortem: every agent hand-back (@backend, @reviewer-cold, @test, @reviewer, @scribe) arrived as success</result> (p035, fixed by 357); each routed as success per q019. No other problems; no post-mortem items recorded.

Suggested ticket changes: a small follow-up to record the image only when no extra packages are given, and fix the ack error wording.
