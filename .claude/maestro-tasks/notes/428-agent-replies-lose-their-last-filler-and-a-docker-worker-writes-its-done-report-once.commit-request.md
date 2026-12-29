# 428 commit request

commit on: task-428, HEAD f52371a292cac7b1ff1e01d9e45368000e35d79e (base f52371a2, nothing committed yet)
message: feat(maestro): drop standing more: field, one Docker done report after commit (task 428)
files: all 38 modified + apps/maestro/test/core/report-once-428.test.ts (new). The 3 .claude/scripts/lib mirrors and the .claude/maestro.json change come from the host refresh:runtime (q097). maestro.json: only runtimeVersion 0.16.177 -> 0.16.178, which is what the refresh writes. scribe-output/*.ast.json: the scribe's code-graph apply.
touches agents/skills (.claude/agents/{test,scribe,reviewer--cold-review}.md, .claude/skills/**): the ticket asks for these (test and scribe agent reply rules approved by the user on 2026-12-28).
ran on this tree: typecheck, lint, check pass; 21 affected test files 546 pass, 1 skipped, parity green after the host refresh. Sandbox-skipped paths: none touched.
full verification left to the landing.
version: plugin 0.16.178 (patch). The host re-sets it against the default branch in the merge turn if 427 lands first.
