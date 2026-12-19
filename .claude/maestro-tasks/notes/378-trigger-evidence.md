# 378 — trigger evidence (from the user's host run of .scratch-378/manager-loads.py)

Raw report: /Users/samueldaigle/Documents/gits/maestro-task-378/.scratch-378/manager-loads-report.txt (20 sessions with 2+ matches).
Caveats of the scanner: it also counted non-load tool calls whose input mentions both "Skill" and "maestro-manager"
(skill-file drafts, /to-maestro-tasks args): sessions 04c6aa7b, 4b575952, 14f02bc9, 3f7a30fb, 4c82ac4b, 971699b8,
b8f94986, c348348d, c83b4d44, dd831ba1, e6903835 are mostly such false positives (not manager runs). The compaction
count is doubled (compact_boundary + isCompactSummary per compaction).

Real manager sessions, what came right before each maestro-manager load
(C = right after a compaction summary, E = an inbox Monitor <task-notification> event, U = a user turn, M = mid-turn after a tool result):

| session | loads | ~compactions | pattern |
| b0d2f35d (current token-saving manager) | 16 | 18 | U C U C C C U M M C E C U C C C |
| 7336ded2 | 8 | 9 | C M E C C M U M |
| 45020e32 | 6 | 7 | M C C M("Reloading the manager skill's spawning rules before starting 330") E C |
| 3f2c01f3 | 6 | 7 | U C U M M("First I'm reloading the manager's launch steps") C |
| 5b912015 | 5 | 6 | C C C M C |
| fbee9c11 | 5 | 5 | M E U E U |
| 7e302ea4 | 4 | 6 | M U C E |
| cb8d2b47 | 2 | 5 | C E |

Tally over the real manager loads: ~23 right after a compaction, 7 right after an inbox Monitor event
(text: "report rNNN ... is in <file> [...]. Run `reports <epic>` (maestro-epic.cjs) and read it before replying."),
the rest after a user turn ("yes", "start 342", "I did the fix") or mid-turn before a spawn/merge step, where the model
says it is *reloading* a section (spawning rules, launch steps).
No load followed text from maestro-epic.cjs's "A manager that is closed" line or maestro-task-status.cjs's
"escalation command is in the maestro-manager skill" line.

Reading (for the builder to confirm against the wording):
- Nothing in context tells the model the skill text is still present. Event handling is phrased as
  "handle it with the maestro-manager skill" (epic channel MCP instructions, always in the system prompt), and the skill's
  own frontmatter description says "Use when ... a worker session sends a report or a manager review request; or when
  another epic's manager sends a note" — both read as "invoke the skill" on every event, user turn or after a compaction.
- After compaction the skill's text is likely only partly kept (~20k tokens), so the model reloads to reread a section
  (spawning, launch, merge). The fix should say: the skill is invoked once per session; on an event, use the text already
  in context; re-invoke only when its text (e.g. the section you need) is no longer in context.

Note: the raw report from the user's host run was overwritten by a later smoke test of the scanner; this summary (written from it before that) is what remains. The scanner (now /Users/samueldaigle/Documents/gits/maestro/.claude/maestro-tasks/notes/378-manager-loads.py) was then tightened to count only real loads (a Skill call, or a REPL tools.Skill({skill: "maestro:maestro-manager"})) and one compaction per compact_boundary.
