# Report r277: 327-the-epic-manager-closes-a-merged-docker-worker-s-pane-itself-because-close-worker-can-read-the-host-launch-record-from-the-manager-s-sandbox.md

- Task: 327-the-epic-manager-closes-a-merged-docker-worker-s-pane-itself-because-close-worker-can-read-the-host-launch-record-from-the-manager-s-sandbox.md
- Written: 2026-12-17T15:20:50.516Z
- From session: containerized-workers-327

# Task 327 done report

**Outcome:** done, committed on task-327 at 9ca7a6d91346f8b10a8461548407b34579a0bc95, with the user's recorded commit approval (r276).

**Confirmed cause (criterion 1):** the manager's sandbox denies reads under the home folder. Its allowWithinDeny lists the workers cache and worker-modules folders but not ~/.config/maestro/launches, which merge-trust's readLaunchRecord reads. A refused read (EPERM) counts as an unreadable record, so close-worker refused with NOT closed. The claude-tools guardrails scope hook also refused reads there, and its code honours ~/-expanded allowRead entries. This was confirmed statically and from the manager's own sandbox config (q052), NOT by a live refusal of close-worker.

**Fix:**
- Install and update (installRuntime and maestro-install.js) add ~/.config/maestro/launches, or MAESTRO_LAUNCHES_DIR when set, to settings.local.json sandbox.filesystem.allowRead ONLY.
- They never add it to allowWrite and never add ~/.config/maestro as a whole: keys and approvals stay denied.
- Uninstall (both implementations) removes it from allowRead only.
- The unreadable-record NOT closed message names /maestro-update as the fix.
- Published maestro-install (SKILL.md, references/sandbox.md), maestro-update and maestro-manager docs are updated, and so are the developer skills installing-maestro, workers-and-landing and task-queue (epics, landing).

**Criterion 4 reading (q054):** the ticket's wording about a missing record did not match the existing, intended behaviour. A missing record with a Docker epic still closes, per task 280. The criterion is read as "a host or unreadable record still refuses". The existing 280/288 tests stay green.

**Run on 9ca7a6d9's content:**
- After the host refresh:runtime, parity.test.ts plus the 8 affected test files passed: 9 files, 271/271 tests.
- The type check passed.
- New tests (workers-cache-allow-248, worker-close-280) cover: the allowRead-only entry from both installers, no allowWrite entry, the MAESTRO_LAUNCHES_DIR override, removal by both uninstallers, an unreadable record or folder refusing, and the message naming /maestro-update.
- Full verification left to the landing (the tested run of the merge turn).

**Version rule for the merge turn:** every change under plugins/maestro bumps plugins/maestro/.claude-plugin/plugin.json by a patch. It is 0.16.100 on the branch (main at a7e18d8b had 0.16.99). If 324 or 325 lands first, I need to re-bump above main's version, rebuild the libs and have the refresh plus parity run again in the merge turn.

**Host check owed:** after /maestro-update (or the install) writes the new read-only entry, the manager runs close-worker on a merged Docker worker. This epic's own cleanup is the natural place.

**Findings, not blocking (from @reviewer):**
- Uninstall works out the entry from the environment at uninstall time, so a MAESTRO_LAUNCHES_DIR that differs between install and uninstall leaves the entry behind.
- The fix message always names ~/.config/maestro/launches, even when the override is set.

**Post-mortem:** p056 (the ticket criterion contradicted the existing behaviour; low).

**Suggested ticket changes:** none for 326, which is still blocked by this task because both change worker-delivery.ts (here only the refusal message text).
