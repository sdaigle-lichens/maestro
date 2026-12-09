# Direction brief, task 274

## Goal
Secret-file guard refuses a secret name as a brace-list item, glued to a short option, or after an at-sign prefix.

## Deviations
None from the ticket. One reading: the guard only acts when MAESTRO_WORKER_RUNTIME=docker (unchanged by design), so "on the host" is tested as the guard standing down.

## Decisions
- One regex (MENTION) now built from LEAD/TRAIL character sets; adds "{", "@", a dash-plus-letters prefix, and "}" trailing.
- Trailing set not widened with = : /.
- Plugin patch 0.16.43 -> 0.16.44.

## Touches
plugins/maestro/scripts/maestro-secret-guard.js; apps/maestro/test/core/secret-guard-274.test.ts; maestro-architecture sub-concepts/hooks.md; plugin.json. Mirror refresh pending.

## Sibling impact
None known: the 233 and 240 test files pass unchanged.

## Questions
None.
