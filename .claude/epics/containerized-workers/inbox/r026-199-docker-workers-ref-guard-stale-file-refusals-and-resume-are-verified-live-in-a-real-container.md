# Report r026: 199-docker-workers-ref-guard-stale-file-refusals-and-resume-are-verified-live-in-a-real-container.md

- Task: 199-docker-workers-ref-guard-stale-file-refusals-and-resume-are-verified-live-in-a-real-container.md
- Written: 2026-12-01T00:13:33.500Z
- From session: containerized-workers-199

Merge request: task 199 (docker workers ref guard, stale file refusals and resume verified live), commit 86ba4acb8bff78df2f0773870592d3b03f271e4a on task-199. The user approved the merge in this session. Run on the host and relay the VERIFY line:

! CLAUDE_PROJECT_DIR='/Users/samueldaigle/Documents/gits/maestro' node '/Users/samueldaigle/Documents/gits/maestro/.claude/scripts/maestro-task-status.cjs' merge '199-docker-workers-ref-guard-stale-file-refusals-and-resume-are-verified-live-in-a-real-container.md'

Before it, the main checkout has a stray modified scribe-output/maestro-architecture.ast.json (the scribe's mistaken graph run) that should be restored first. The probe worker probe-199-stale is already removed.
