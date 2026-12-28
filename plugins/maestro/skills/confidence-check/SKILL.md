---
name: confidence-check
description: "Scores confidence before implementing, with a rubric and go/no-go gates. Use when a workflow's start skills call for a confidence check before work begins."
allowed-tools: Read, Grep, Glob
user-invocable: false
---

# Confidence-Check Protocol

Before starting any implementation, score your readiness as a **Confidence Score (0.0 - 1.0)** and
report it in the "Mandatory Output Format" below.

## Evaluation Criteria

Four pillars, +0.25 each:

1.  **Context Discovery:** Have you verified the existing file structure and ensured you aren't duplicating logic?
2.  **Architecture Alignment:** Is the plan compliant with the project's tech stack and established patterns?
3.  **Root Cause / Intent:** For bugs, is the root cause identified? For features, is the user's intent 100% unambiguous?
4.  **Verification Plan:** Do you have a specific test or command ready to prove success?

> **Skills before source.** For Context Discovery and Architecture Alignment, check the available skills list first: if a project skill documents the file or logic you are about to open, read it before the source — don't rediscover from code what a skill already explains.

## Scoring in a /maestro run

In a `/maestro` run the main session only routes: the agents of the chosen workflow read the code. Score
each pillar from the request or the task file and the skill list, opening no source file:

1.  **Context Discovery:** the files, modules or areas the work touches are named, or a skill covers them.
2.  **Architecture Alignment:** a workflow's agents, and the skills they get, can make every change asked for.
3.  **Root Cause / Intent:** the goal, the scope and the expected result are clear. A bug report with no
    known cause counts as clear when the symptom and the expected behaviour are: finding the cause is
    the agents' work.
4.  **Verification Plan:** the task names how success is shown (a test, a command, an acceptance
    criterion), or the workflow has a test or review step.

Only an unclear goal, scope or expected result lowers the score. The gates below still apply. The same
rule holds for a task file and a freeform request. Outside a `/maestro` run, score with the Evaluation Criteria above.

## Execution Gates

- **Score >= 0.9:** Proceed. Output a brief "Reasoning Chain" and the score, then start.
- **Score 0.7 to < 0.9:** Present the score and a "Risk List." Ask the user for one specific clarification before proceeding.
- **Score < 0.7:** **STOP.** List the specific unknowns and wait for user guidance.

## Mandatory Output Format

**Confidence Score:** [Score]  
**Reasoning:** [1-2 sentences on why this score was given]  
**Plan:** [Brief bullet points of the next steps]

---

For complex tasks, think through edge cases before finalizing the plan.
