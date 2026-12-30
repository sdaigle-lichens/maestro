# 450 direction brief (manager review, round 1)

## Goal
Allow / Deny on the manager page for a permission prompt that sits below a numbered list, such as the manager's own question. Same fix as 445 made for approval menus.

## Deviations
None from the ticket. The new acceptance tests are left for @test, after the cold review, as the ticket asks.

## Decisions
- New `permissionPromptBlock` in manager-menu.ts. When a recorded permission-prompt footer is on screen, `recogniseMenu` judges only the prompt block that ends the screen. If that block is unclear, no buttons are shown and the old rule is not tried.
- When no recorded footer is on screen (an MCP prompt, another version, a footer wrapped on a narrow pane, or a quoted prompt without its footer line), today's whole-screen rule applies unchanged.
- Stricter than before:
  - an unrecorded real prompt below a quoted recorded footer gets no buttons;
  - an option wrapped onto two lines gets no buttons.
- A closing rule with a session name after the footer is accepted by analogy with 445. It was not recorded for permission prompts, and the docs will say so.
- Plugin libs were rebuilt and did not change, so plugin.json is not bumped.

## Touches
apps/maestro/src/core/manager-menu.ts (guarded). No existing test changed. Still to come: tests in apps/maestro/test/core/, and docs in guard-design and workers-and-landing/sub-concepts/manager-page.md.

## Sibling impact
None expected. Parallel with 447 and 452 is OK; the later merge brings in main.

## Questions
Is it acceptable that a wrapped option, or an unrecorded prompt below a quoted footer, now gets no buttons (fail closed)?
