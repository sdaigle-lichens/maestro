# 393 — manager review, round 1 (direction brief)

## Goal
Make the code-graph plugin's scripts load in a Docker worker. Find which build made the failing image and which file the missing path came from, then fix only that cause.

## Deviations
- The ticket's guesses were wrong. The failing image came from the **sandbox-exempt build (339)**, which wrote a correct `./plugins/code-graph` layout. Neither the manifest, CLAUDE_PLUGIN_ROOT nor the skill text caused it.
- The cause is in **known_marketplaces.json**. The image recorded code-graph as a local `directory` marketplace, but the project's `.claude/settings.json` `extraKnownMarketplaces` declares it as `github`. At container start, Claude Code saw the two disagree and re-cloned the marketplace from GitHub. The clone uses the `./plugin` layout and replaced the folder after the session had loaded skills from `marketplaces/code-graph/plugins/code-graph`, so the loaded skills point to a path that no longer exists.
- Evidence comes from the live container: clone timestamps at session start, `.git/shallow`, the github entry in known_marketplaces.json with `lastUpdated` at start, and the intact cache copy.
- So the ticket's second acceptance criterion ("script path resolves for a local marketplace whose source is ./plugin") is reframed. The test will show that the image's known_marketplaces.json carries the project-declared source, so nothing gets reinstalled.

## Decisions
- New `declaredMarketplaceSources()` reads `extraKnownMarketplaces` from the project's `settings.json` and `settings.local.json`. A `directory` declaration is ignored because it is a host path.
- `MarketplacePin.declaredSource` holds that source, and `knownMarketplacesJsonFor` writes it with the container `installLocation`.
- The credentials-in-URL check and the image tag inputs cover the declared source too.
- 339's rule is unchanged: `withCacheMarketplaces` still decides on the host source and reads nothing from the source folder.
- No file split: the marketplace functions are called from the same file, and the split rule forbids the old file importing the new one.

## Touches
- apps/maestro/src/core/worker-runtime.ts (gatherImageSpec, knownMarketplacesJsonFor, imageTagInputs, new declaredMarketplaceSources)
- plugins/maestro/scripts/lib/maestro-worker-runtime.cjs (rebuilt); .claude/scripts mirror still needs `pnpm refresh:runtime`
- Tests to come from @test: worker-runtime and 339 build-context tests

## Sibling impact
- The image tag changes only for a marketplace whose declared source differs from the host's. Those images rebuild once.
- Not covered: a project that declares a marketplace as `directory`.

## Questions
- Is reframing the ./plugin acceptance criterion as "the declared source is preserved so no re-clone happens" acceptable?
