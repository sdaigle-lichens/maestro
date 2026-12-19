# Report r189: 371-post-mortem-review-prints-one-short-line-per-unreviewed-item-by-default-the-full-item-on-request-and-decided-items-move-to-an-archive-at-the-epic-end-boundary-without-reusing-ids.md

- Task: 371-post-mortem-review-prints-one-short-line-per-unreviewed-item-by-default-the-full-item-on-request-and-decided-items-move-to-an-archive-at-the-epic-end-boundary-without-reusing-ids.md
- Written: 2026-12-19T15:59:25.847Z
- From session: token-saving-371

# Task 371 done report

**Outcome:** done, committed on task-371 at d036ff6ac2ec252e42cb3587621f35b9eb359b4e (base bc84c00f). Not merged: waiting for the merge turn after 372.

**What was run on it:** type check, lint and format check green; parity, post-mortem-archive-371 (11 tests), post-mortem-items-252 and epic-boundary-cli: 118/118 passed after the host refresh:runtime. Reviews: reviewer-cold SUCCESS, test SUCCESS, reviewer SUCCESS. Full verification left to the landing (the merge turn's tested run).

**Measured saving (token-saving's real post-mortem.json, 50 items):** post-mortem-review output went from 29,294 bytes / 224 lines (bc84c00f) to 7,193 bytes / 54 lines, about 75% less. `--json` output is unchanged.

**Built:**
- one short line per unreviewed item; full item via `post-mortem-show <slug> <id>... [--json]`, which finds archived items
- end boundary (also on an already-ran re-run) moves decided items to post-mortem-archive.json; the archive outcome goes on its own line (manager note 2) and the already-ran line is unchanged
- ids count across both files; deciding an archived item is refused as already decided
- manager reference and SKILL.md, dev skills (task-queue, workers-and-landing) updated

**At the merge turn (manager note 1):** merge main in, rebuild the libs, re-bump plugin.json past main's version (368 takes 0.16.131), host reruns refresh:runtime. The branch changes host-run files (.claude/maestro.json runtimeVersion only, .claude/scripts mirrors, .claude/skills), so the merge needs the user's recorded answer.

**Findings (non-blocking):** the archive-failure line says `run boundary <slug> end again` with a literal <slug>; no test covers an unreadable live post-mortem.json during boundary end.

**Post-mortem:** clean session, no items recorded.

**Suggested ticket changes:** none.
