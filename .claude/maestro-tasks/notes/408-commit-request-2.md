# 408 commit request 2 (follow-up from r032)

**Base:** cdb2423ec645094c5b94db48100817fe4d4a1d35 on task-408
**Change:** test file only, apps/maestro/test/core/git-wrappers-408.test.ts (+4/-25). The hardcoded WRAPPERS list is replaced by the module's export WRAPPER_NAMES (from git-spawn-wrappers.ts), so a newly added wrapper is covered by the criterion-1 loop. Every existing case and assertion is kept.
**Export vs old list:** identical, the same 21 programs in the same order. None differ.

## Proposed commit message

    test(408): the wrapper test covers every program in the planner's exported list

    Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

## Verified (on the working tree over cdb2423e)
- git-wrappers-408 + parity: 2 files, 288 passed, 0 failed
- just typecheck: passed; just lint-file on the test file: passed (@test)
- full verification left to the landing

## Known gap
The test file now imports git-spawn-wrappers.ts, which does not exist at base 2521d435, so the file no longer loads at base and the earlier before-fix count (163 of 232 failed) cannot be reproduced from that commit.
