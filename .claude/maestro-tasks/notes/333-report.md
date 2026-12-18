# Task 333 report (backend)

## 1. Sizes (characters, body = text after the frontmatter)

| File | Before | After | Saved |
| --- | --- | --- | --- |
| plugins/maestro/skills/land-the-task/SKILL.md body | 29798 | 24704 | 5094 (17%) |
| land-the-task references/worktree-teardown.md (new, read only on demand) | 3628 (word-for-word move) | 3186 | 442 (12%) |
| plugins/maestro/skills/land-the-task-with-pr/SKILL.md body | 7192 | 6564 | 628 (9%) |
| plugins/maestro/templates/maestro/SKILL.md body | 49749 | 41483 | 8266 (17%) |
| HANDOFFS region, this repo (9 workflows) | 583 | 514 | 69 |
| .claude/skills/maestro/SKILL.md, bytes, after `pnpm refresh:runtime` (measured by @test at 42,598, plus 53 for the Step 8 fix) | 50989 | about 42651 | about 8338 (16%) |

The estimate runs the real syncManagedRegions over the current rendered copy with the new template, then renders HANDOFFS from this repo's maestro.json with the new handoffTable. Frontmatter in all three skill files is byte-identical to before.

## 2. Instructions removed or moved

- land-the-task: the whole worktree-teardown section moved to references/worktree-teardown.md. A later pass shortened that file from 3628 to 3186 chars. It now groups the rules under When / Input / Where it is read / Failure / Docker check headings. It dropped two things. One is the sentence "A bare variable or glob matches nothing, so it is not seen (see the list below)": the not-seen list's last bullet still covers it. The other is the repeated "That check is made only by merge, for a Docker worker's task", which the Docker-check bullet's heading now states once. The body keeps the rules every run needs: when it runs, never inside a worker container, a failure never blocks the merge, and the user gets the exact `!` rerun command. It also says exactly when to read the reference file (setting or changing the command, a teardown note, or a merge asking about files it could run).
- Template: the channel allow-rules install note was dropped. It only explains why writes usually succeed; the action on a denied write is kept.
- Template: "a resume does not show the agent the payload's shape again" was dropped. The action it justified (name the fields or point to the handoff file) is kept.
- Template: "once the file exists, handoff-issues no longer reports it, nor the post-mortem" was dropped. It describes a consequence, not an action.
- Template: the session-name hook detail and the tracker-skips-same-numbered-file detail were dropped. Both are script behaviour and need no decision.
- Template, approval principle: the "permission-level protection" clause was dropped. It is still stated in Step 3.
- Template: "a first line starting missing: means a cold Task" was dropped. The general missing: rule covers it.
- Template, covered worker's blocked bullet: "the manager decides whether it can resolve it" was dropped. "The manager resolves ... or relays it to the user" says the same thing.
- Template: explanatory parentheses were cut across Steps 2-8 and the docker principle, for example the long "why" of MAESTRO_WORKER_BASE, node_modules install detail, the npm/npx note under worker_image.node, and the "manager watches the inbox" reason.
- HANDOFFS: the table header and separator rows were removed. The list is now `- <workflow>: <success path>`, and the empty-config placeholder is unchanged.

## 3. Deliberately not cut

- Wording that the tests pin, or that a gate reads, was kept:
  - Approval questions starting `Commit`/`Merge`/`Push` (classifyApprovalPrompt).
  - The human-review placement clauses, which must match SUMMARY_PLACEMENT word for word.
  - The Step 3 guidance key terms checked by orchestrator-template-commands, including their order and one-line placement.
  - The 189, 201, 203, 262, 298, 303 and 304 pins.
  - "a containerized worker is never asked to rebase".
  - The landing-212 rule that a line about rebasing must also hold the negation.
- Every landing step, approval gate and edge case.
- In references/worktree-teardown.md, everything the task named was kept:
  - never execute any file from {path}, tracked or git-ignored; compose, task-runner and sourced dot-env files count as executed; the git status-hiding precaution;
  - the full not-seen list and the scripts/ / bin/ / .sh advice;
  - the {path} quoting note, the MAESTRO_* env vars and the 10-minute limit;
  - merge, mark-merged and finish-worker, with when each runs it and where each reads the setting;
  - failure never blocks the merge, with the exact `!` rerun note, and safe to repeat;
  - never runs inside a worker container.
- Step 8's ignored-paths edge case, restored after review in its short form "`done` prints this list earlier but does not refuse". Without it, an orchestrator could read done's list as a refusal.
- The frontmatter, including allowed-tools and descriptions. The task forbids touching it.
- Text outside the managed regions of the rendered copy. A refresh never rewrites it.
- The "handoff table" wording in other skills, docs and comments (maestro-update, create-workflow, install). Some of it is in frontmatter descriptions, and none of it parses the format.

## 4. Changed test assertions

| File | Assertion | Rule it still guards |
| --- | --- | --- |
| real-project.test.ts:78 | dropped `toContain("| Workflow | Success path |")` | The header no longer exists. The row check below still proves the region was rendered. |
| real-project.test.ts:79 | row → `- default: @backend → manager review → @test → @reviewer → @scribe` | A save renders the workflow's success path into HANDOFFS |
| save.test.ts:195 | row → `- default: @backend → @test → human review → @scribe` | saveConfig re-renders the orchestrator from the saved graph |
| workflow-spec-cli.test.ts:200 | `/^- documented-flow: /m` | A spec create adds the workflow to HANDOFFS |
| workflow-spec-cli.test.ts:220 | `/^- existing: @backend → @reviewer$/m` | A spec update rewrites the changed workflow's row |
| fixtures/legacy/maestro-render-orchestrator.cjs | handoffTable emits the list | render.test's byte-identical comparison of the TS renderer against the legacy script |

No template-pin assertion was changed. Wherever a compressed line lost a pinned phrase, the phrase was put back into the template.

## 5. Run

- Both host refreshes have run. After them, parity.test.ts, orchestrator-template-commands.test.ts and final-stop-203.test.ts pass (94/94).
- @test's groups passed: 101, then 468 (1 skipped), then 847.
- Typecheck and lint passed.
- The full suite is left to the landing.

- Plugin version: 0.16.108 → 0.16.109 (patch: prose and render format, no new surface).
- Migration note: a project rendered before 0.16.109 keeps a table-format HANDOFFS region. `maestro-check-runtime` reports it out of step with `maestro.json` until `/maestro-update` re-renders it, which is the normal update path (the manager accepted this).
