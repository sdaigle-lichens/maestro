# 360: why an agent's message file goes missing or is overwritten between rounds

Status: investigation only. No code, plugin, version or generated file changed.
Post-mortem items: p018 (token-saving, task 338) and p031 (token-saving, task 348).
Source read: apps/maestro/src/core/*.ts (TypeScript, not the generated .cjs), the orchestrator template, and .claude/settings.json.

## Short answer

The two events are different mechanisms and must not be merged:

| Event | Mechanism | Settled by evidence? |
| --- | --- | --- |
| p018: the defect payload was missing when the resumed agent re-read it | The file had already been retired to .consumed/ by an earlier stop or switch. Not a refusal. | Partly. The retire paths are known; which one fired is not in the post-mortem record. |
| p031: round 2 reused the round 1 name, and a read was reported refused or missing | Overwrite by design: a sender always writes <sender>.1.md. A "refused" read is not a Maestro guard decision (no hook gates Read). | Overwrite: yes, from code. Refusal: no. Maestro has no code path that refuses a Read of a lane file. |

## The three things, kept apart

1. **REFUSED read** (a guard, scope or permission refusal). Evidence in the post-mortem is the reviewer's words "the read was refused". Maestro's write guard does not cover reads:
   - channel-write-guard checkChannelWrite (apps/maestro/src/core/channel-write-guard.ts:40-45, WRITE_TOOL_PATH_KEYS) keys only Write, Edit, MultiEdit and NotebookEdit. A Read never reaches it.
   - The repo permission file (.claude/settings.json:1-12) has no Read allow or deny for .claude/channels/. Its only channel rule is allow Edit(/.claude/channels/**). The Read deny entries there cover ~/.config/maestro/keys only.
   - Candidate that code does support: a sandbox scope refusal in a worktree session. A worktree session names the ABSOLUTE main-checkout channel path (handoff-payload.ts:85-86, channelPathFor; template SKILL.md:43). A worker sandbox may not allow that path for reads. This is an inference from the design, not from a captured denial.
   - The refusal cannot be named from the evidence. The post-mortem gives no denial text and no hook name. So: REFUSED is possible through a sandbox scope; the named hook (channel-write-guard) is excluded for reads.

2. **MISSING file** (retired before re-read, p018). Retire call sites, all moving files to <scope>/.consumed/<receiver>/ by rename:
   - retireResumeDeliveries (apps/maestro/src/core/resume-delivery.ts:218-245, retire call at :238): runs at the resumed run's own SubagentStop and retires exactly the files recorded in session.json resume_deliveries for that agent. After that stop, the file is in .consumed/. A later re-read by the same agent finds nothing in the lane.
   - retire (apps/maestro/src/core/handoff-channels.ts:525-529): the rename itself.
   - retireScope (handoff-channels.ts:671-690, retire at :682): on a task switch, every lane file of the old scope moves. Gap reports are kept (:677).
   - Cold SubagentStart inline-and-retire of same-run hand-offs: documented in .claude/skills/maestro-architecture/sub-concepts/channels.md ("Delivery" and "Hand-offs too large to inline"). The exact call site was not read in this pass; treat its line as unverified.
   - The orchestrator template says the same (plugins/maestro/templates/maestro/SKILL.md:65): a skill step must leave the lane file, because "only SubagentStart retires one". The payload is retired at the receiver's own stop, not at the sender's.
   - p018's own evidence: the agent "had the content from the first read", then reported the file gone. That matches a re-read after retirement, not a refusal.
   - Which of the retire paths fired: the record does not say. The log of that run (session.json resume_deliveries, channel_delivery entries with via:"resume"/"path") would settle it. Not read here.

3. **OVERWRITTEN file** (same lane name reused across rounds, p031):
   - laneFor (handoff-channels.ts:213-215) always returns <sender>.1.md. Its comment (:205-212) says a second write overwrites the first by design.
   - writeStamp (handoff-channels.ts:286-331) stamps the file in place (:312-313). It moves a file off the slot only for a scribe gap report (:317-322). A reviewer-cold file is stamped and stays on the .1.md slot.
   - So if round 1's reviewer-cold.1.md was not yet delivered and retired when round 2 wrote, round 2 replaced it. If it was already retired, round 2 just creates the name again in the lane. Either way the reviewer reading "the file doesn't exist any more" is consistent with retirement, and "backend.1.md refused" is consistent with a read of a retired or replaced file.
   - Evidence limit: the two reviewers' reports are not in the record, so it cannot be told whether the file was replaced, retired or refused.

## Causes, with file and line

| Item | Cause | File and line |
| --- | --- | --- |
| p018 | Lane file retired at the resumed run's stop; the agent re-read later | resume-delivery.ts:218-245 (retire :238); handoff-channels.ts:525-529 |
| p018 (alternate) | Scope switch retired the lane | handoff-channels.ts:671-690 (:682) |
| p031 | Fixed write slot per sender | handoff-channels.ts:213-215 |
| p031 | Stamp keeps the slot | handoff-channels.ts:286-331 |
| p031 (round check) | Resumed sender's next-numbered file is accepted | handoff-payload.ts:219-222 |
| p031 (reader) | Missing-payload resolution by run id, fixed earlier as 0.13.23 | resume-delivery.ts:339-360 |

## Fix options, ranked

| Rank | Option | Cost | Risk |
| --- | --- | --- | --- |
| 1 | Per-round file names: <sender>.<round>.md, round taken from the plan's loopback count (plan.loopbacks, already in session.json). laneFor, writeStamp's nextFree and route text change. Readers already accept \.\d+\.md (handoff-payload.ts:219-222). | Medium: one path function, route text, tests for loop-backs. | Two files in one lane for one sender; delivery must pick the newest for the run. Needs the rule for which file a run reads. |
| 2 | Readers pointed at the retired copy: when a resumed agent needs an earlier payload, route it to <scope>/.consumed/<receiver>/<file>. | Low: route text and a path. | The copy is aged out after 14 days and wiped at a final session end (channels.md, sweep). Later rounds can still overwrite the lane name. |
| 3 | Retire later: move the retire from the receiver's stop to the start of the next round. | Medium: retireResumeDeliveries and the deliver-once rule. | Lanes grow; a cold re-run could deliver twice. Changes the deliver-once design. |

Rejected: injection only with no re-read — breaks the rule that payloads travel on channels (template SKILL.md:188).

**Recommendation: option 1**, the per-round name. It removes the overwrite (p031) and gives a resumed run a file its earlier stop did not retire (p018), using the .N.md support that already exists. Option 2 is the cheap interim for p018 only. A fix is a later task; this note does not change code.

## Open questions (cannot be settled from the record)

- Which retire path removed the p018 file (resume stop, scope switch or cold start). Needs the run's session.json and log.jsonl.
- Whether p031's "refused" was a sandbox scope denial or a missing file. Needs the reviewers' tool errors verbatim.

## User's pick

Option 1, per-round file names (`<sender>.<round>.md`). Picked by the user on 2026-12-18, relayed through the epic manager (question q023). The fix becomes a later task; nothing is built here.

## After task 361

p018 stays open: per-round names (task 361) do not fix it. A resumed run's stop still retires every file delivered to it, whatever its round (`retireResumeDeliveries`, `via:"resume"` and `via:"path"`), so an agent that re-reads a delivered file after that stop still finds it in `.consumed/`. Option 2 or 3 above is still needed for p018.
