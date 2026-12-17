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
