Merge request: task 459, merge commit ad2d22bb403146153e995438d7cb8fd964d3865e on task-459

Blocked workers and other sessions now show Claude Code's permission prompt in their chat, with Allow once and Deny when it is recognised. Docker workers have the buttons too, since the host check passed.

Full test runs on this commit (default branch 814b8369 merged in, no conflicts):
- Run 1: red. 37 tests failed in test/renderer/maestro-settings-page-456.test.ts (456's file); the first one timed out at 60s. That file passed 37/37 when run alone. Log: /Users/samuel-d/Documents/gits/maestro/.claude/logs/verify-20261231T182939.log
- Run 2 (the rerun the manager asked for, with nothing else running): green. maestro:test:  Test Files  606 passed (606) Log: /Users/samuel-d/Documents/gits/maestro/.claude/logs/verify-20261231T183408.log
Full verification is green on this commit. No sandbox-covered path changed.

Needs your answer as well: the branch changes .claude/skills/** (the guard-design, workers-and-landing manager-page and managers-rail skills), a host-run change.

Accepted deviations: the card unlocks only when the screen changes; a Docker worker under Other sessions gets no card.
Hand checks after the merge: Allow once and Deny on an other session with two commands waiting; on a host worker if one runs; on a Docker worker, including that its pane reads blocked.
