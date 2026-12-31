# Switching project during a tag accept, an install or an uninstall never touches or shows the wrong project

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Follow-up of 456. Two faults on the desktop app's Maestro page, both older than 456, and one setup gap that 456 left. This is a change to the app's renderer, main process, preload and shared contract with its tests, plus two repository config files. Start only once 456 is merged into the default branch: it moved the code named here into per-section modules.

1. Wrong data saved. After a first install that finds new categories, the user can accept several at once. They are written one after the other, and each write goes to whichever project is open at that moment (the main process resolves the current project on every call; read in the code on 2026-12-31). If the user switches project in between, the remaining categories are recorded in the new project, and may add matching agents to it. Every accepted category must be written to the project the offer was made for, whatever is open by then. Install, uninstall and status already receive the project they run for: follow that pattern, with the same validation of the received path that those calls have. Writes stay one at a time, because each reads the recorded tags and adds to them. When the user has switched away, the new project's page must not show the old offer, its result or its busy state as its own; the result message, if shown, must not claim that the open project was tagged.

2. Wrong status shown. When an install or an uninstall finishes after the user switched project, the page stores the returned status and report without checking which project they belong to, so the new project's page shows the old project's status and report until the next status read. Status also decides which sections and cards show. The result must be applied only if the page still shows the project the call ran for. 456 added that check for the new-categories offer alone: extend it to the status, the report and the run in progress (the installing or uninstalling state). The app-wide install status behind the top bar's badge has the same shape of code: check it, and fix it if it has the same fault. A slow status read for the old project that arrives after the switch must not replace the new project's status either. A finished install or uninstall still tells the user about its result or its failure; when another project is open, the message names the project it is about.

3. Setup. The list of source files per concept skill (scribe.config.json, the installing-maestro entry and any other entry that covers the Maestro page) and the design manifest (the Maestro Settings screen) name only the route file, not the per-section modules 456 created, so changes there are not linked to a skill or a mockup. Add them. In the design manifest entry, also check that every listed source still exists (the browser stub is now a folder; assumed stale, unverified). Do not hand-write the computed hashes in the manifest: if they need updating and no tool in the repository does it, leave them and say so in the done report.

Out of scope: the small case 456 accepted, where the Remove confirmation stays hidden until the user returns to that section; any change to how the page looks.

## Acceptance criteria

- [ ] Accepting several new categories and switching project before the last one is written records all of them in the project the offer was made for, and changes nothing in the newly opened project
- [ ] The path received by the accept call is validated the same way as for install and uninstall
- [ ] After a project switch during an install or an uninstall, the new project's page never shows the old project's status, report, offer or busy state, and the same holds for the top bar's badge
- [ ] A status read that finishes after a project switch does not replace the new project's status
- [ ] The user still learns the result or failure of an install or uninstall that finishes after a switch, with the project named
- [ ] Without a project switch, accepting categories, installing and uninstalling behave as before
- [ ] Tests cover each switch case above and fail on the code before the fix
- [ ] scribe.config.json and design.manifest.json list the per-section modules of the Maestro page, and every source listed for that screen exists

## Touched surfaces

- apps/maestro/src/renderer/src/routes/maestro.tsx
- apps/maestro/src/renderer/src/components/maestro-settings/tags-section.tsx, and remove-section.tsx or runtime-section.tsx if they show the run in progress
- apps/maestro/src/renderer/src/utils/install-context.tsx
- apps/maestro/src/main/ipc.ts, src/preload/index.ts, src/shared/ipc.ts (the accept call receives its project)
- apps/maestro/src/renderer/src/dev-stub/maestro-install.ts, if the call's shape changes there
- apps/maestro/test: renderer tests of the Maestro page, and a test of the accept call
- scribe.config.json, design.manifest.json
- no plugin version or generated library change expected
- parallel OK with 437 and 457 (no shared file listed)

## Blocked by

- `456-the-maestro-settings-page-has-a-left-sidebar-a-one-line-runtime-status-and-clickable-skill-diagrams.md`
