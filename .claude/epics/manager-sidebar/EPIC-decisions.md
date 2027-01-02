# Settled decisions: manager-sidebar

Moved from `EPIC.md` once every task they name had merged.

## Decisions

- **A picked option sends `<number>. <option text>`** (user decision, 2026-12-18, task 362).
- **Worker clean-up needed the user until task 271 landed** (containerized-workers epic). No longer
  true: after 362's merge on 2026-12-26 the manager closed the worker, removed its worktree and
  branch, and ran the prune itself.

- 362 and 363 were blocked by 361 (token-saving epic; user decision 2026-12-18: that refactor landed
  first). Neither changed a plugin file, so neither bumped the plugin version.
- **herdr event code lives in the app-only `core/herdr-events.ts`** (manager, 2026-12-26, task 363):
  the plugin bundles `core/herdr-client.ts` into `maestro-epic.cjs`, so event code there would change
  the plugin. The cost is about 20 duplicated lines that find the herdr binary.
- **The backstop poll is 15 s in both modes** (manager, 2026-12-26, task 363, q004): a new manager can
  take up to 15 s to appear in the rail, 5 s before.

## Merged rows of the merge plan

| Order | Task | Base | Shared surfaces with siblings |
| --- | --- | --- | --- |
| 1 | 266 plain-question setting + hook | main | marker constant (owner); plugin.json, generated libs, `.claude/scripts` mirrors (other epics: 212, 213, 217); IPC files |
| 2 | 267 managers rail | main after 266 merged | herdr module (owner); `agent-sdk.ts`; IPC files; `__root.tsx`; isolation test |
| 3 | 268 manager page | main after 267 merged | managers + herdr modules; IPC files; route tree |
| 4 | 269 approval/permission buttons | main after 268 merged | manager page; managers + herdr modules; IPC files — merges before 270 |
| 5 | 270 reply-box easy wins | main after 268 merged | reply box component; IPC files — merges after 269, rebases onto it |
| 6 | 362 arrow-key options for a plain question | main | `managers.ts`; manager page; page payload types — merged 2026-12-26 as `429458ec` |
| 7 | 363 herdr events instead of the 5 s poll | main after 362 merged | herdr module; `managers-rail.ts`; manager page; page payload types — merged 2026-12-26 as `4e4a263d` |
| 8 | 414 send while the manager works | main | none; `core/manager-page.ts` is guarded (cold review) — merged 2026-12-27 as `199b258d` |
| 9 | 434 question as a normal chat message, options above the reply box | main | manager page route, utils/manager-page.ts, managers-rail skill (with 435); renderer only, no plugin bump — merged 2026-12-29 |
| 10 | 435 managers with no epic: avatar and manager page | main, rebases after 434 merges | same three files as 434; guarded core/manager-page.ts (cold review); no plugin bump — merged 2026-12-29 as `4f031322` |
| 11 | 436 open question stays correct; never type into an open menu | main, after 435 (merged 4f031322) | guarded core/manager-page.ts and core/manager-menu.ts (cold review); no plugin bump; samples: .claude/maestro-tasks/notes/436-samples.json — merged 2026-12-29 as `5dd00d0e` |

## Sending while the manager works (task 414)

- **A reply can be sent while the manager works** (user decision, 2026-12-27). It reverses 268's rule.
  Blocked and not-live managers still refuse; a numbered option pick still needs a waiting manager.
- **A message read mid-turn keeps its own row until the page closes** (manager, m008): the SDK reader
  never returns it, so the label says sent, with no confirmation it was read. The app does not read the
  raw transcript file for it.
- Hand check still open: one message sent from the app during a live turn reaches the manager once.

## Manager questions in the app (tasks 434 to 436)

436 decision (user, 2026-12-29): free text typed into a menu closes an open question; a listed option never does.
Also (user, 2026-12-29, after the captured replay): the app remembers the newest question per session, because
`getSessionMessages` briefly returns an older view after a channel event; an older view never closes or reopens one.

434 decisions (user, 2026-12-29): info style, not amber; options leave the chat message only while the
question is open, and return once it is answered.

- Hand checks of 435 and 436 passed in the app (user, 2026-12-29: "The tests worked").
- 436 untested or assumed (r048): `managers-rail.ts` wiring of the early re-read; idle, approval and permission screens; herdr status
  while a menu is open. Not updated: `workers-and-landing` sub-concepts/manager-page.md (menu check).

## Merged rows 448 to 452 (moved 2026-12-30)

| Order | Task | Base | Shared surfaces with siblings |
| --- | --- | --- | --- |
| 16 | 448 sidebar rectangles, tooltips, blocked worker badge, notifications | main | 449: contracts.ts, managers-rail skill, manager-page sub-concept, generated libs and plugin.json if they change; parallel OK, either merge order, the later one merges main. 447 (no epic): generated libs, plugin.json only. Skill edits: commit and merge stops go to the user |
| 16 | 449 message times, collapsed terminal screen (guarded: cold review) | main | 448: same surfaces, either merge order. Skill edits: commit and merge stops go to the user |
| 17 | 450 Allow and Deny below a numbered list (guarded: cold review) | main | 448, 449: manager-page sub-concept, generated libs; blocked by both. 452: workers-and-landing skill, generated files. Skill edits: commit and merge stops go to the user |
| 16 | 451 safe writes of the session file (guarded: cold review) | main | 448, 449: generated libs, plugin.json only. 447 (no epic): epics.ts only if its lock moves, generated libs. 452: maestro-task-status.cjs (different parts), maestro-architecture skill, generated files, version. Later one merges main and rebuilds. Skill edits: commit and merge stops go to the user |
| 18 | 452 one instruction path for refresh, reviews, version bump, Docker merges (guarded: cold review) | main | Blocked by 447 (no epic). 451: see its row. 448, 449, 450: workers-and-landing skill, generated files, version; parallel OK, later one merges main. Edits the manager skill: stops go to the user |
| 18 | 454 replies to other sessions and worker tabs (guarded: cold review) | main | 452: workers-and-landing skill; 453: none listed. Parallel OK, the later one merges main. No plugin bump expected. Skill edits: commit and merge stops go to the user |
| 19 | 453 finished-reply labels, no wasted steps (guarded: cold review) | main | Blocked by 451 and 452. Edits agents, skills, maestro.json: stops go to the user |
| 20 | 455 picked answer leaves the chat at once, no double send | main | After 453 merged (user, 2026-12-31). Renderer only, no version bump expected |
| 21 | 462 a container only confirms a review verdict | main | After 437 and 464 merged. Version and generated files with any other plugin task |

- 452 (3e70e29a, r081): one instruction path for refresh, reviews, version bump and Docker merges; text only, no gate changed; suite green at d6116ce1 (13,528 passed, 22 skipped).
- 452 limits: land-the-task SKILL.md is at 11,998 of 12,000 characters; no test covers the three-case refresh wording, DOCKER_RUNTIME_LINE, the launch-failed row, the size caps and the acknowledgement wording.
- 453 started 2026-12-30 (worker manager-sidebar-453, pane w1:p2S).
- 453 review m024 on-track 2026-12-30: Refactor re-review edges after the final review and `step-names.ts` (`broken_tests` path) go beyond the ticket, to be named in its commit request. Needs a host install and refresh before its final review.
- 453 q010 answered 2026-12-31 (user's choice, after a plan review): keep the general `advanceOffPlan` change in plan.ts (off-plan success edge to an off-plan agent is followed, every workflow); Refactor only: success edge from each builder to the cold review, and the two "re-review" edges to @reviewer removed (replaces their acceptance in m024). Known limits, follow-up not written: repeated off-plan rounds reuse the same handoff file; the two-cold-round limit is not enforced in code.
- 453 q011: host install and refresh done, script copies compared equal.
- 453 merged 2026-12-31 as 00f4a7af (local, not pushed; plugin 0.16.193), cleaned up; suite green at 23af50e1 (13,718 passed, 22 skipped).
- 455 added by the user 2026-12-31; user: start it once 453 is merged and commit its task file (local, no push). 453 merged, task file committed 2026-12-31.
- 455 review m025 on-track 2026-12-31: the "Sending…" row hides on a matching user row timed at or after the click (renderer clock); same-clock assumption accepted, local herdr only. Reopen if managers on other machines are ever shown.
- 455 merged 2026-12-31 as 2451ac20 (local, not pushed), cleaned up; suite recorded green at 27c002f9 (counts not seen by the manager: the log was gone).
- Small fix a8756226 (user's choice, local, not pushed): page header drops the state, `replyHint` and `pickHint` say "herdr isn't running." when herdr is down; `managerStateLabel` and `APPROVAL_STATE_LABEL` removed. No state line under the input (rejected: takes height). managers-rail SKILL.md corrected to match (user's yes, 2026-12-31).
- Header without the state (a8756226): checked by the user in the restarted app, 2026-12-31.
- 459 q013 2026-12-31: Docker key-press host check PASSED (user ran it, herdr 0.9.5): Docker workers get the Allow once and Deny buttons. Not proven: status `blocked` on a real worker's prompt (hand check owed).
- 459 review m026 on-track 2026-12-31: after a click the card unlocks only on a changed screen (ticket said any fresh read; prevents a double press); a Docker worker under Other sessions gets no card (its pane can't be matched, 454).
- 459 merged 2026-12-31 as ce1d68fe (local, not pushed), cleaned up; suite green at ad2d22bb on the second run (13,906 passed, 22 skipped). First run red: 37 timeouts in 456's maestro-settings-page test, which passes alone (p062, no task).
- 463 merged 2027-01-01 as 7357b869 (local, not pushed), cleaned up; suite green at db06e406. Cascade cause was an open act() scope left by a timed-out mount (q014), not the late render the ticket assumed. First merge refused: 464 landed during its turn (p063).
- 437 (lone task) merged 2027-01-01 as da44ca3f (local, not pushed; plugin 0.16.198), cleaned up; suite green at 6c72b418. Replaces "a Docker worker's refresh is always a host step": the worker runs `refresh:runtime` in its own worktree, settings skipped; host line only when its run says `needs the host`. Host workers unchanged.
- 462 merged 2027-01-01 as e6a9f158 (local, not pushed; plugin 0.16.199), cleaned up; suite green at 77e00014. A container's `review-verdict` only confirms the host's recorded verdict and note; none recorded: exits non-zero, writes nothing. Host workers may still record one first. 466 (other epic) shares generated libs and version: it merges main and bumps again.
- 437 leftover, no ticket: `maestro-check-runtime.cjs:242,253` still says the refresh is "on the host, never in this container".
