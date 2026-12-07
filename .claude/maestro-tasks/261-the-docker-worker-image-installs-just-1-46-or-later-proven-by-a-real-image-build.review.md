## Goal
Raise the worker image's rust-just pin from 1.40.0 to the newest on npm (1.59.0) so projects needing just >= 1.46 work.

## Deviations
None. The comment says the version is pending a host image build; the container can't build images.

## Decisions
- Exact pin kept, 1.59.0 from `npm view rust-just dist-tags` (2026-12-07).
- Plugin patch bump 0.16.32 to 0.16.33.

## Touches
- apps/maestro/src/core/worker-runtime.ts (JUST_NPM_PACKAGE and comment)
- generated lib maestro-worker-runtime.cjs, plugin.json
- docs: maestro-architecture SKILL.md, task-queue epics.md (both named the 1.40.0 pin)

## Sibling impact
Overlaps other plugin tasks on version and generated libs; whoever merges second rebases and takes the next patch.

## Questions
None. The host must run refresh:runtime, the parity test and the image build (just --version) for the user's proof.
