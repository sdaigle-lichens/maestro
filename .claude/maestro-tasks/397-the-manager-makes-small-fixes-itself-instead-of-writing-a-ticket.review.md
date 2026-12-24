# Direction brief, round 1: 397, the manager makes small fixes itself

## Goal

Let the maestro-manager make a small fix itself, as one local commit with a one-line note, without a ticket and without asking the user.

## Changed

- New `references/small-fixes.md` in the maestro-manager skill: all the rules.
- `SKILL.md`: a short `## Small fixes` section, a pointer in The loop step 3, and the exception named in each passage that forbade a direct fix.
- `references/post-mortem-review.md`: exception in the intro and step 4.
- `references/containerized-worker.md`: "the implementation" became "the worker's implementation".
- `plugin.json`: 0.16.154 to 0.16.155.

## Did

- @backend: wrote the text and the version bump. No test, script or TypeScript changed.

## Deviations

None from the settled rules.

## Decisions (the ticket was silent)

1. Main checkout not on the default branch: the manager does not switch it and writes a ticket.
2. A post-mortem item whose fix fails its check is recorded as `task`, with the ticket in its note.
3. A post-mortem item on the user-only list waits for a requested review; it is not raised at once.

## Touches

Only the maestro-manager skill and `plugin.json`. Still to come: wording tests (@test), review (@reviewer), and `maestro-architecture` passages (@scribe).

## Sibling impact

396 also edits `workers-and-landing`; no passage there needs a change for this task. Any unmerged task that bumps `plugin.json` bumps again if it merges later.

## Questions

In a project that lands through pull requests, these fixes stay as unpushed local commits on the default branch. The text does not say so. Leave it, or add a line?

## Verified

Uncommitted work on top of 47bc42d7.

- `landing-212`, `launch-failed-355`, `containerized-merge-wording-189` (both size caps included), run by the user outside the sandbox: 62 passed. `just check`: passed.
- 36 affected test files in the sandbox: 701 passed, 1 skipped, 4 failed. The 4 were in `landing-212` and pass in the user's run above.
- Lint and type check not run: no code changed.
- full verification left to the landing.

## Fallback to human review

The task is in no epic (`maestro-epic.cjs of` printed nothing and exited 0), so no manager can review its direction.
