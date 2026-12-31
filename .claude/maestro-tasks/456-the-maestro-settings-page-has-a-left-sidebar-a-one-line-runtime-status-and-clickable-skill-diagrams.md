# The Maestro settings page has a left sidebar, a one-line runtime status and clickable skill diagrams

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Rework the desktop app's Maestro page (the `/maestro` route, the project's landing page), today one long column of cards. Every setting keeps its data source, its saved format and its way of saving. This is a renderer change with its tests and the matching skill text, plus the removal of one unused read-only channel from the app's main process, preload and shared contract.

Layout. A left sidebar for navigation inside the page, like GitHub's repository settings, shows one section at a time. The top bar and the managers rail on the right stay. Sections, in order:
- Runtime (the default): status, update, reinstall, re-check, and the report of the last install.
- Project tags: the tags card, and the new-categories offer after a first install, which must be seen without the user having to look for it.
- Skills: the diagrams below, task routing, and the existing notice about missing skills.
- Managers: closed managers, worker spawning, manager channels, manager plain questions.
- Workers: worker model, runtime, image tools, secrets, services, skipped plugins.
- Remove: uninstall and delete everything, with their two confirmations and the removal report. The two removal levels stay visibly apart.
The open section is kept in the route, so a reload or the back button returns to it. Text typed but not saved in a card survives switching sections; it is still reset when the project changes. Before Maestro is installed, only Runtime and Remove show; with no project open, the existing note shows.

Runtime. The four-row status card and the long introduction become one line: up to date, update available, or not installed. The Update or Install button, Reinstall and Re-check move here from above the Remove section. When an update is available, the line comes with the Update button and the command `/maestro:maestro-update`, which can be copied for use in a Claude Code session. Details (which part is missing or out of date) show only when something is wrong. The warnings for an unreadable settings file, for a failed status read and for an app older than the project's runtime stay, and that last case still disables the install button. Every value comes from the existing install status; nothing new is computed in the renderer beyond choosing the wording.

Removed sections. The Forked agents card goes: the Agents page already lists the forks that differ from their template. The Channels card (the list of payloads waiting for an agent) goes, with its component and its `channels:pending` call when nothing else uses them; core functions that hooks or plugin scripts use stay. The Manager channels on/off setting is a different thing and stays.

Project tags. The explanation becomes one short sentence that keeps the useful fact: adding a tag may add a matching agent, and removing one never removes an agent.

Skill diagrams. The five skill lists, the landing skill and the pull request skill are shown as small diagrams in the visual style of the workflows page. Clicking a skill step selects it and opens its existing picker next to or below the diagram. The shape is fixed: the user edits the skills of a step, never the steps. Steps with nothing to choose are greyed out and not clickable. Three diagrams, skill steps in capitals:
- `/maestro`: START SKILLS, match the workflow, run the workflow, mark the task done, END SKILLS, LANDING SKILL, PULL REQUEST SKILL. The pull request step is used only by the landing skill that lands by pull request; shown as not in use with any other landing skill, but still editable.
- `maestro-manager`: EPIC START SKILLS, spawn the workers, review and merge, EPIC END SKILLS.
- `/to-maestro-tasks`: START SKILLS, size the work, write the tasks.
Each skill step shows the skills it holds now, in order, or that there are none, from the saved skill lists the pickers use, and carries the existing missing-skill mark. The explanation of a list moves to its opened picker, shortened. Steps are reachable and selectable by keyboard, and the selected step is exposed to assistive technology. Reuse the workflows page's look; whether to reuse its canvas library or draw plain elements is the builder's choice, but a diagram must not pan or zoom away and must fit a narrow window.

Code. The route file is about 2,300 lines: move each section into its own module, and keep the route to the layout and the state sections share. Many renderer tests read the route's source text by path: point them at the new modules and keep what they assert, except for what this task removes or rewords.

## Acceptance criteria

- [ ] A left sidebar lists Runtime, Project tags, Skills, Managers, Workers and Remove, and the page shows one section at a time
- [ ] The open section survives a reload and the back button, and unsaved text in a card survives switching sections but not a project change
- [ ] Runtime shows one line (up to date, update available, or not installed), with Reinstall and Re-check beside it; details show only when something is wrong
- [ ] When an update is available, the Update button and the copyable command /maestro:maestro-update show
- [ ] The warnings for an unreadable settings file, a failed status read and an app older than the project's runtime still show, and the last one still disables installing
- [ ] The Forked agents and Channels cards are gone, with the component and the channel nothing else uses; the Agents page still lists diverged forks and the Manager channels setting still works
- [ ] The project tags explanation is one short sentence
- [ ] Three diagrams (/maestro, maestro-manager, /to-maestro-tasks) show their steps in run order; each skill step shows its current skills or none and marks a missing skill
- [ ] Clicking a skill step, or selecting it by keyboard, opens its picker, and a change saves to the same setting as today and shows in the diagram
- [ ] Every other setting saves exactly as before; the existing tests of these cards pass against the new modules
- [ ] Before Maestro is installed only Runtime and Remove show, and the new-categories offer after a first install is visible without searching for it
- [ ] Tests cover section switching with an unsaved draft, each runtime state, and each diagram step opening the right picker and saving to the right list
- [ ] The skills that name the route file, the removed cards or the settings card pattern are updated
- [ ] The done report includes screenshots or, if they can't be taken, a short list of what the user should look at, in light and dark themes

## Touched surfaces

- apps/maestro/src/renderer/src/routes/maestro.tsx, and new per-section modules under src/renderer/src/components
- apps/maestro/src/renderer/src/components: channel-lanes.tsx (removed), landing-skill-picker.tsx, pr-skill-picker.tsx, settings-card.tsx, a new skill diagram component (owner: this task)
- apps/maestro/src/main/ipc.ts, src/preload/index.ts, src/shared/ipc.ts (removal of channels:pending only)
- apps/maestro/test/renderer: the tests that read routes/maestro.tsx by path (194, 249, 251, 262, 266, 279, 285, 287, 245, 432 UI, skill-ref-recheck, skill-list-ids), and any test of the channels card
- apps/maestro/.claude/skills: maestro-config-model, workflow-view, agents-view; .claude/skills/installing-maestro
- plugins/maestro/docs/app/tools-tasks-runtime.md and session-and-log.md (they describe the old page), with the maestro plugin's patch version bump: added by the user at the direction review, done by the documentation step
- no generated library change expected
- parallel OK with 437, 453 and 455 (no shared file listed)

## Blocked by

None — can start immediately

## Post-Mortem

- **Problem:** The builder left React's duplicate-key warning in the first round, because the old page used the same keys and existing tests pinned those lines. It was a real bug: old cards stayed on screen after a project change. The test step found it, which cost one extra round.
  **Fix:** a check in `.claude/handoffs/frontend/test.md`: no duplicate-key warning is left, even if the old code had it or a test pins the line.
- **Problem:** The builder moved the user to Project tags after an install finished, without checking that they were still on the page or in the same project. The review found it, which cost a second extra round.
  **Fix:** a check in `.claude/handoffs/frontend/test.md`: after every await, the page is still open on the same project before it navigates or sets state.
- **Problem:** The first test round covered only part of the acceptance criteria. The sidebar, unsaved text, diagram pickers and the page before installation had no test until the second round.
  **Fix:** none needed. The test agent stopped early on a real bug, said what was untested, and covered it in the round that bug required anyway.
- **Problem:** No agent took screenshots. The sandbox exception for Electron in `.claude/settings.local.json` only opens the main checkout's app, not a task worktree's. The page's sample-data mode in a browser was only tried just before the commit.
  **Fix:** `just preview` (`scripts/preview.mjs`) serves a worktree's page to a browser, and a `preview:` line in `.claude/reports/frontend.md` asks for its link at the direction review. Agents still can't take screenshots of a worktree.
