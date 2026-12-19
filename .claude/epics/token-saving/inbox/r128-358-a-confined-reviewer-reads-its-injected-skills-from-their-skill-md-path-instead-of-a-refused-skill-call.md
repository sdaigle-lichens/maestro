# Report r128: 358-a-confined-reviewer-reads-its-injected-skills-from-their-skill-md-path-instead-of-a-refused-skill-call.md

- Task: 358-a-confined-reviewer-reads-its-injected-skills-from-their-skill-md-path-instead-of-a-refused-skill-call.md
- Written: 2026-12-19T00:33:16.819Z
- From session: token-saving-358

Outcome: 358 done — a confined (channel-only) agent keeps tools.Skill refused by the 223 check; the refusal text and the injected skill list now name each injected skill's absolute SKILL.md path readable where it runs (worktree, project, main checkout; nested ids resolve to their folder), or say it is not readable there (plugin ids, unknown ids). Every other 223 refusal unchanged.

Commit: 3dad2be4579b1dda7fe1144b47b311c4e234a9fa on task-358 (base 38c33a1f).
Run on it: after the host's refresh:runtime, parity.test.ts + 7 affected test files 178/178 passed; type check passed; both plugin scripts lint clean (just lint-file). Cold review SUCCESS; reviewer SUCCESS (round 2, after a FAIL: a test for missing hook-spawn tests).
full verification left to the landing (the merge turn's tested run).

Live check: a worker cannot start a live Code Mode subagent from its tests; it will be seen when the next confined reviewer's skillsTriage shows guard-design loaded by a Read of the SKILL.md path named in its injected list / Skill refusal.

Findings: plugin 0.16.124 -> 0.16.125 (shared with the B task: merge this first, B rebases). Not tested: fallthrough past an unreadable SKILL.md (chmod ineffective as root in the container); the worktree hook test uses a plain temp folder, not a git worktree. skill-resolve.ts left off guarded-files.txt per manager answer.
Post-mortem: p044 (confined reviewer cannot lint), p045 (injected payload name mismatch), p046 (test skipped hook-spawn tests on a false premise), p047 (plan re-record resets finished steps).
Suggested ticket changes: none.

Note: p047 is likely already covered by task 359 (re-recording a plan keeps finished steps).
