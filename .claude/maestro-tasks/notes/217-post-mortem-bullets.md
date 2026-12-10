- **Problem:** @backend and @reviewer did not know the exact handoff payload schema or write the channel files in a worktree run, and @reviewer once ended HANDOFF with trailing text, so I had to write payloads and ask for a plain HANDOFF line.
  **Fix:** none
- **Problem:** @reviewer found a real leak (stale-state removal and relay start outside the launcher's try/finally) only after @test passed, which cost a loop-back through @backend, @test, @reviewer and @scribe.
  **Fix:** none
- **Problem:** The live-check step 7 for 281 (check-281 branch) could not work in a worker container (ref guard allows only task-217), and my script kept going and committed on task-217 before I reset it.
  **Fix:** none
