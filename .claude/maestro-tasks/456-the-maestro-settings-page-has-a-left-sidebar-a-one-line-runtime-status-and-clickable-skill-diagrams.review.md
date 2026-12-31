# Direction review, task 456, round 1

## Goal

The Maestro page gets a left sidebar with six sections, a one-line runtime status and three clickable skill diagrams. Settings keep their data and their way of saving.

## Changed

- The route `apps/maestro/src/renderer/src/routes/maestro.tsx` keeps the layout and shared state. Sections are now in `components/maestro-settings/`.
- The Forked agents and Channels cards are gone, with `channel-lanes.tsx` and the `channels:pending` call (main, preload, shared contract).
- Also changed, though not listed in the ticket: `core/contracts.ts`, `routes/agents.tsx`, `utils/install-context.tsx`, `skill-ref-mark.tsx` and the browser stubs in `dev-stub/`.
- Existing renderer tests point at the new modules. `channel-lanes.test.ts` is deleted with its component.

## Did

- @frontend: built all of the above. New tests come next, from @test.

## Deviations from the ticket

- When the app is older than the project's runtime, the line reads "Newer than this app". The ticket names only three wordings.
- The import check in `skill-ref-recheck.test.ts` is looser, because the module no longer needs the default import.
- Two small existing bugs were fixed: a browser stub crash on a missing session colour, and a literal `&rsquo;` in a tags message.

## Decisions

- After a first install that finds new categories, Project tags opens by itself so the offer is seen. The install report stays in Runtime.
- The runtime id line is gone from the page.

## Verified

- Uncommitted work on top of commit 2ac479e4, tree 7a984b99220452abe31363b51701c39713ecda46, as reported by the builder.
- Type check, lint and format check passed. Affected tests: 11553 passed, 0 failed, 49 skipped.
- 21 of the skips come from the sandbox and need a run outside it.
- No screenshots: no browser is installed and the sandbox stops Electron. Nobody has seen the page rendered.
- full verification left to the landing

## Known issues

- React warns about duplicate keys among the Managers and Workers cards. The old page used the same keys.
- Two public docs still describe the old page: `plugins/maestro/docs/app/tools-tasks-runtime.md:40` and `session-and-log.md:52`. Changing them needs a plugin version bump, which the ticket did not expect.

## Touches

The Electron app only. No plugin file or generated library changed.

## Sibling impact

The ticket lists 437, 453 and 455 as safe in parallel. No epic.

## Questions

- Is the direction right, including the fourth wording and Project tags opening by itself?
- Should the two public docs be updated in this task, with the plugin version bump?

## Fallback to human review

Task 456 is in no epic: the epic lookup printed nothing and exited 0. There is no manager to ask, so the user decides.
