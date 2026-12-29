# Developer skills: handle the 19 waiting skill-gap reports

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Documentation only: this repo's own developer skills, in the root skills folder and in the app's. No source code, no published plugin file, no version bump. If a report turns out to describe a bug in the code, name it in the done report and change nothing for it.

Agents reported missing or outdated text in the developer skills, and no scribe has handled those reports. They are copied in `.claude/maestro-tasks/notes/skill-gap-reports-2026-12-29.md` (tasks 290 to 428). About 30 gaps name these skills: guard-design, workers-and-landing, installing-maestro, updating-maestro, maestro-review-checklist, maestro-architecture, managers-rail, plugin-libs-parity, test-maestro (test-maestro-desktop in the report, its old name), agents-view and workflow-view. The reports' other fields (new rules, files added, process changes) count too when no skill covers them.

The reports are up to two weeks old and the skills have changed many times since. Check every gap against the current skill text and the current code before writing anything; never copy a report's claim unchecked. Each gap gets one outcome: already covered (say where), fixed (say where), obsolete (the code changed again), or left out because it would not change what an agent does.

The user wants loaded context kept as low as possible. Correct or replace outdated text rather than adding beside it, put detail in the matching sub-concept file and not in the SKILL.md, and state each fact once. A gap reported several times comes first: four reports say the review checklist does not tell a confined reviewer which read-only commands work and which are refused.

## Acceptance criteria

- [ ] A table in `.claude/maestro-tasks/notes/skill-gap-outcomes-2026-12-29.md` lists every gap of the 19 reports with its outcome (covered, fixed, obsolete, left out) and the file and section, or the reason
- [ ] Every statement added or changed was checked against the current code, and the reviewer confirms this on the changed statements
- [ ] The review checklist says in a few lines which read-only commands a confined reviewer can run and which common forms are refused
- [ ] No SKILL.md is larger than before by more than 300 bytes, and the done report gives the size of each changed SKILL.md before and after; no existing size limit is raised
- [ ] No file under plugins/ and no source or test file changes, except a wording test that pins a sentence this task corrects
- [ ] The full verification passes at the landing

## Touched surfaces

- .claude/skills/{guard-design,installing-maestro,maestro-architecture,maestro-review-checklist,updating-maestro,workers-and-landing}/ (SKILL.md and sub-concepts)
- apps/maestro/.claude/skills/{managers-rail,plugin-libs-parity,test-maestro,agents-view,workflow-view}/ (SKILL.md and sub-concepts)
- .claude/maestro-tasks/notes/skill-gap-outcomes-2026-12-29.md (new)
- parallel OK with 441, 442 and 443 (epic manager-sidebar; they change managers-rail, 442 also workers-and-landing manager-page.md): whoever merges second takes main in and keeps both changes
- parallel OK with 437 (on hold, also changes several of these skills): 437 takes this task's text in when it restarts
- The manager, not the worker, drops the 19 original reports after the merge (gap-reports --drop)

## Blocked by

None — can start immediately
