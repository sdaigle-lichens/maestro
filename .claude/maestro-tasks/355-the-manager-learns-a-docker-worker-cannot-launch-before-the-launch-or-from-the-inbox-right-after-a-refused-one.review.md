# Direction brief: task 355, round 1 (manager review)

## Goal
The manager learns that a Docker worker cannot launch: (1) before the launch, `ready` asks the launcher's read-only image check and prints the build step (or one "image state unknown" line) above the launch lines; (2) after a refusal before the container starts, the launcher writes one `launch-failed` inbox entry with the full recovery.

## Deviations
- The image record lives at `~/.cache/maestro/workers/<project>-<hash8>/.image-record.json`, a file in the workers cache folder the ticket names. Every plugin image build writes it, and a real `prune` removes it when it removes that image.
- `launch-failed` entries use the prefix letter `f` (`fNNN`). The epic-end guard also counts them, in addition to the reads the ticket lists.
- No tests written yet: they belong to the @test step, from the builder's test hints.
- The hand-back label arrived as `success</result>` (p035 bug). Routed as success per manager answer q019.

## Decisions
- New subcommand `maestro-worker-runtime.cjs image --check [--json]`. It reuses the same tag computation as `run`, never calls docker and always exits 0. The pinned exempt form refuses the extra argument, so the check stays sandboxed.
- The launcher tracks how far a launch has got and clears that just before `docker run`. Any refusal before that point writes the entry, deduplicated on task and reason while it is unacknowledged.
- Known limits are written as code comments: the first `ready` after landing says unknown until a build; an image removed outside the plugin is caught only by Part 2.
- In SKILL.md, the existing inbox-kinds sentence names the new kind and got shorter.

## Touches
- apps/maestro/src/core/epics.ts: ready/formatReady, the inbox kind, isInboxEntry, orphan recovery, ack, reports/show, the epic-end guard.
- apps/maestro/src/core/worker-runtime.ts: the image record write/read, the check, prune's record removal.
- apps/maestro/src/core/plugin-entries/maestro-epic.ts and maestro-worker-runtime.ts.
- plugins/maestro/scripts/maestro-worker-runtime.cjs, maestro-epic.cjs, maestro-epic-channel.cjs (instruction string).
- plugins/maestro/skills/maestro-manager/SKILL.md (no growth); plugin.json 0.16.121 → 0.16.122; regenerated lib bundles.

## Sibling impact
Shares plugin.json and the lib bundles/mirrors with 350 (merge order: 350 first, then this task re-bumps and refreshes). The `.claude/scripts` mirrors need a host `pnpm refresh:runtime` before the commit (parity: 2 mirror failures until then).

## Questions
None.

## Verified
Working tree on task-355 at da2075b5 (base da2075b5), after the host ran pnpm refresh:runtime (q021): just typecheck passed; 12 affected test files incl. parity.test.ts, image-check-355 and launch-failed-355: 250 passed. Full verification left to the landing.

## Route notes
Every agent's hand-back arrived as `success</result>` (p035); each was routed as success per manager answer q019: @backend, @reviewer-cold, @test, @reviewer, @scribe.

## Commit request
Files: the 24 modified paths in `git status` (src, plugin scripts and libs, plugin.json, SKILL.md, .claude/scripts mirrors, .claude/maestro.json runtimeVersion, four .claude/skills docs, scribe-output) plus the two new tests. Proposed message:

```
feat(maestro): tell the manager a Docker worker cannot launch (355)

Part 1: maestro-worker-runtime.cjs image --check compares the tag run would
use with a record every image build writes in the workers cache folder;
ready prints the build step and changed inputs (or one "image state unknown"
line) before Docker launch lines. Never calls docker; not sandbox-exempt.
Prune removes the record with the image.

Part 2: a launcher refusal before the container starts writes one
launch-failed (fNNN) inbox entry with the reason, the printed fix,
remove-worker and the relaunch, deduplicated while unacknowledged; reports,
show, ack, orphan recovery, watch, the doorbell and the channel instruction
handle the kind.

Plugin 0.16.121 -> 0.16.122; libs regenerated, .claude/scripts mirrors
refreshed; tests image-check-355 and launch-failed-355.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```

## Merge request
Merge task-355 at b8b1350a44dcfc735ab3fdebe6270958889f7439 into the default branch on the host (merge turn, handed base da2075b5, "Already up to date"). Full verification: `pnpm verify` via `tested`, VERIFY PASSED, recorded GREEN for b8b1350a containing da2075b5 (log .claude/logs/verify-20261218T214626.log). Full verification green on it.
Host-run files change (.claude/scripts mirrors, .claude/skills, .claude/maestro.json): needs the user's recorded answer (host-run-change).
