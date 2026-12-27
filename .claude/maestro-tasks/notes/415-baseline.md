# 415 baseline and figures

Base commit: 165f4ada (MAESTRO_WORKER_BASE). Measured in the task-415 worktree, 2026-12-27.

## Characters added by the change (counting method)

Characters are JS `String.length`.

| Where | Before | After | Added | How counted |
| --- | --- | --- | --- | --- |
| Per workflow subagent, first run | - | - | +561 (+375 when the agent writes no payload) | the real SubagentStart hook, same matrix as `context-size-300.test.ts` (every agent of every workflow in this repo's maestro.json x main/docker/worktree x with/without a 3,200-char hand-off); "before" = the same installed libs with AGENT_STYLE emptied and the new payload sentence removed. 375 = AGENT_STYLE (368) + the part separator; 186 = the payload-file sentence (185) + its space. First pass (600-char limit) was +794 / +577 |
| Per resumed subagent run | - | - | +186 | the payload sentence only (the resume gets `payloadRequirement`, never the style) |
| Plan reviewer / meeting / owner run | - | - | 0 | hook output unchanged |
| Per /maestro session (orchestrator SKILL.md) | 26,435 | 27,272 | +837 | template length; of that the STEPS region 23,536 -> 24,372 (+836: the two style lines are 520 (368 + 150 + 2 newlines), the rest the side-file and Step 5/6 lines). First pass was +1,199 |
| Per manager session (manager core SKILL.md) | 13,758 chars, 2,249 words | 13,744 chars, 2,232 words | -14 chars, -17 words | core length; references grew (read on demand per event) |
| Stop texts (printed per stop) | - | - | +40 to +150 each | MANAGER_REVIEW, HUMAN_REVIEW, APPROVALS_IN_MANAGER, QUESTION, DOCKER_MERGE |

## Today's median sizes (before this change takes effect)

Source: the main checkout's shared `.claude/` folders, read 2026-12-27. Medians of the body (inbox files: text after the header block).

| Kind | n | Median chars | Source and classification |
| --- | --- | --- | --- |
| Handoff payloads (consumed channel files), all | 383 | 2,620 | `.claude/channels/*/.consumed/**/*.md`, 83 scopes |
| - to non-scribe receivers | 292 | 3,668 | same |
| - scribe gap reports | 91 | 1,398 | same |
| Epic done reports | 393 | 1,831 | `.claude/epics/*/inbox/r*.md`, not merge/approval/blocked (heuristic) |
| Blocked reports | 31 | 1,472 | r-files saying blocked, no `## Outcome` (heuristic) |
| Merge requests | 55 | 909 | r-files whose body starts `Merge request:` |
| Commit requests (approval request, commit stop) | 286 | 715 | r-files with `Approval request:` naming the commit stop (heuristic) |
| Other approval requests | 244 | 787 | same, other stops |
| Worker questions | 167 | 957 | `inbox/q*.md` |
| Notes between managers | 149 | 734 | `inbox/n*.md` |
| Manager review requests | 204 | 530 | `inbox/m*.md` (the brief itself is in the review file) |
| Subagents' final messages | - | not readable here | transcripts are under the host's `~/.claude/projects/`, outside this container |

Host command for the final-message median (read-only, prints n and median):

```
node -e 'const fs=require("fs"),p=require("path"),r=p.join(require("os").homedir(),".claude/projects");const L=[];for(const d of fs.readdirSync(r)){if(!d.includes("maestro"))continue;const w=(x)=>{for(const e of fs.readdirSync(x,{withFileTypes:true})){const f=p.join(x,e.name);if(e.isDirectory())w(f);else if(f.includes("/subagents/")&&f.endsWith(".jsonl")){let last="";for(const l of fs.readFileSync(f,"utf8").split("\n")){try{const j=JSON.parse(l);if(j.type==="assistant"){const t=(j.message.content||[]).filter(c=>c.type==="text").map(c=>c.text).join("");if(t)last=t}}catch{}}if(last)L.push(last.length)}}};w(p.join(r,d))}L.sort((a,b)=>a-b);console.log("n",L.length,"median",L[L.length>>1])'
```

## Context blocks moved to a file, per agent (before -> after)

Same matrix. "Over-budget log" = a `context_over_budget` entry in the session log: **it appears in no case, before or after.** Every output stays <= 8,500. The style part is "required", so it never moves out.

Cases where the spilled set changes (31 of 204 first-run cases; all others are identical before and after). Re-measured with the 400-character text:

| Session | Workflow / agent | Hand-off | Before | After |
| --- | --- | --- | --- | --- |
| main | default / backend | yes | payload-shapes, report | payload-shapes, report, test-hint-shapes |
| main | default / test | yes | report | payload-shapes, report |
| main | Documentation / backend | yes | none | payload-shapes |
| main | Tests / test | yes | report | payload-shapes, report |
| main | Tests / scribe | yes | none | report |
| main | Tests / backend | yes | none | payload-shapes |
| main | Backend / backend | yes | payload-shapes | payload-shapes, report |
| main | Backend / test | yes | report | payload-shapes, report |
| main | Frontend / test | no | none | report |
| main | Backend - Simple / backend | yes | report | payload-shapes |
| docker | default / frontend | yes | payload-shapes | payload-shapes, report |
| docker | default / reviewer | yes | none | payload-shapes |
| docker | default / scribe | yes | report | payload-shapes, report |
| docker | Documentation / backend | yes | report | payload-shapes, report |
| docker | Tests / backend | yes | report | payload-shapes, report |
| docker | Tests / frontend | yes | none | payload-shapes |
| docker | Backend / reviewer | yes | none | payload-shapes |
| docker | Frontend / frontend | yes | payload-shapes | payload-shapes, report |
| docker | Frontend / reviewer | yes | none | payload-shapes |
| docker | Backend - Simple / backend | yes | report | payload-shapes, report |
| worktree | default / backend | no | payload-shapes | payload-shapes, test-hint-shapes |
| worktree | default / frontend | yes | payload-shapes | payload-shapes, report |
| worktree | default / scribe | no | none | report |
| worktree | Documentation / backend | yes | report | payload-shapes, report |
| worktree | Tests / reviewer | yes | none | payload-shapes |
| worktree | Tests / backend | yes | report | payload-shapes, report |
| worktree | Backend / backend | no | none | payload-shapes |
| worktree | Backend / reviewer | yes | none | payload-shapes |
| worktree | Frontend / frontend | yes | payload-shapes | payload-shapes, report |
| worktree | Frontend / reviewer | yes | none | payload-shapes |
| worktree | Frontend - Simple / frontend | yes | payload-shapes | payload-shapes, report |

Unchanged everywhere: refactor, reviewer--cold-review, the Review and Refactor workflows (nothing spills before or after). A resumed run and the plan reviewer spill nothing in both.

## Shortened manager-core passages and where each rule still stands

| Core passage (before) | Now in the core | Rule still stands in |
| --- | --- | --- |
| `approvals_in_manager` bullet: the dead-manager sentence (worker cannot detect it, waits, user tells it to run `approval-request --unreachable`, say so when the setting is turned on) | "Dead manager: the worker's `approval-request --unreachable` (approvals.md)." | references/approvals.md, the `approvals_in_manager` paragraph (full text, unchanged) |
| "What you do not do": "; those belong to the worker's session and the user" | dropped | the Rules bullet "Your message is a teammate's request..." and "Implement, claim or mark done a worker's task" (kept) |
| "What you do not do": "Edit another epic's tickets or message its workers; go through its manager." | dropped (duplicate) | Rules bullet "**Never edit another epic's tickets** or message its workers: send its manager a note." |
| Events intro: "Each row's file (under `references/`) holds the procedure; its "never" column is the core's copy of the prohibitions there, which hold even before you read it." | "The "never" column holds before reading the file." | the load paragraph ("Every procedure is a file in `references/`") and the heading "read the file before you act" |
| Loop step 1: "A done report names the commit, what ran on it and the result, and `full verification green on it` or `full verification left to the landing` (both complete)." | dropped | references/reports.md step 1 (same rule, longer) |
| Loop step 4: "(if `SendMessage` or `ListAgents` is unavailable, tell the user)" | dropped | references/reports.md step 4 |
| Rules: "the commands reread before writing and touch only their own entries" | "workers write them too." | the prohibition itself is unchanged; the reason is a property of the commands |
| Intro: "consistent as results come in" | "consistent." | wording only |
| Session names: "(don't message it)" after "is not running" | dropped | "is not running" plus the event table and `ListAgents` rule; references/other-epics.md "If not, don't message it" |
| Small fixes: "without a ticket and without asking the user, as one local commit, then tell the user in one line" | "without a ticket or asking the user, as one local commit, then tell the user in one line" | wording only |

Added to the core: the **Writing** bullet (reworded to the compact agent-style list, 2026-12-27) under "At every turn" (user style with its exception for required notices and relayed text; agent style with its never-shorten list for worker messages, `EPIC.md`, `EPIC-decisions.md`, notes and side notes).

## Live check after the merge (host)

1. `! pnpm refresh:runtime`, then `/plugin` update and `/reload-plugins` (plugin 0.16.167).
2. `pnpm --filter maestro exec vitest run test/core/parity.test.ts`: green.
3. Run one `/maestro` task on the Backend workflow. In the session log (`.claude/maestro_sessions/<id>/log.jsonl`) the first SubagentStart of each workflow agent carries "Agent-only text: result, facts, required fields."; a resumed run and a plan-reviewer run do not; no `context_over_budget` entry.
4. After the task: compare its consumed payloads, epic report, any question, commit and merge request and the agents' final messages with the medians above (same classification; run the node command above for final messages).
5. In a manager session: ask for a status and a post-mortem review; the reply leads with the answer, keeps the "[maestro-question]" marker, the workers-started line and any printed approval question unchanged.
