# The worker image: tag, build, record, prune

What goes into the image and who may build or remove it. Mounts and launch: [Container](container.md).

## The image tag

The tag is a hash of exactly what `imageTagInputs` returns. **A change to the Dockerfile or a baked file
that is not one of those inputs must bump `layout`**, or existing images are reused and the change never
arrives. Not inputs: the herdr state script, the content of the baked `claude.json`, the just package
version, and a marketplace's content (only its `source` counts: the project's declared source when
`extraKnownMarketplaces` names one, else the host's).

- `detectHookPackages` finds only `KNOWN_HOOK_PACKAGES`. Anything else needs `--with-package`.
- Plugins enabled in the user's settings count too. One that is enabled but missing on the host is
  refused, and `imagePluginProbe` checks the built image.
- **`@builtin` and skipped plugins are left out (`279`).** `gatherImageSpec` drops every `@builtin` id (the
  container's Claude Code ships it) and every id in `worker_skip_plugins` before pinning, so neither is copied,
  enabled, reported missing or part of the tag. `parseWorkerSkipPlugins` refuses a malformed value and any
  `maestro@<marketplace>` id; an id no settings file enables is ignored. **Known gap:** the project's own
  `.claude/settings.json` is mounted as is, so it can still enable a skipped plugin.
- **Secret files are excluded in three places that must agree**: `SECRET_FILE_PATTERNS` (deny rules),
  `isExcludedName` (the copy filter) and `dockerignoreText`.
- **A declared marketplace source is baked into `known_marketplaces.json` (`393`).** `declaredMarketplaceSources`
  reads `extraKnownMarketplaces` from the project's `settings.json` then `settings.local.json` (a later file
  wins; a `directory` declaration clears an earlier one), and `knownMarketplacesJsonFor` writes it with the
  container install location. A differing source makes Claude Code reinstall over the baked folder at start,
  replacing the files a `directory` plugin loads from. Not covered: a marketplace declared as `directory`; the
  host's source is still written there.

## The Dockerfile fragment (`286`)

The only Dockerfile text a project adds is its committed `worker_image.dockerfile`: a repo-relative file of RUN,
ENV, ARG and `COPY --from=<image>` lines. Every other `worker_image` key stays a plain value.

- `checkDockerfileFragment` is the one checker, run at gather time and again in `dockerfileFor` (as
  `parseWorkerImage`'s values are); it checks exactly what is emitted. Keep both checks.
- The fragment goes after maestro's root toolchain layers and before the user creation, so everything that
  protects the session still follows it. Rules: `maestro-architecture`'s hooks sub-concept. The image's `USER` is the
  host user's uid and gid, not root: see [Container](container.md).
- **The checker mirrors buildkit's parser.** `buildkitLines` and `BUILDKIT_CONTINUATION` copy its
  line-continuation and comment rules, and a final re-read refuses anything Docker would join into maestro's next
  line. A change to how lines are joined, trimmed or split must keep that agreement; the heredoc rule
  over-refuses on purpose.
- With no fragment, the Dockerfile and the tag are unchanged (`imageTagInputs` adds `dockerfile` only when set).
- `workerImageSave` (the app's save) keeps `node` and `dockerfile` as the file holds them.

## The image check and record (`355`)

- The build writes `.image-record.json` (tag and tag inputs) in the project's workers cache folder
  (`imageRecordPath`, `worker-image-record.ts`), through a temp file and rename, never through a link.
- `image --check` is the read-only question `ready` asks before it prints `[spawn]` lines, and only when one
  launches a Docker worker. It computes the tag as `run` does and never calls docker. No record means `unknown`,
  never `current`. Another tag means `stale`, with the build command and the changed inputs.
- Known limit: an image removed outside the plugin still reads as `current`; only the launch's refusal (a
  `launch-failed` inbox entry) catches it.

## Prune and the lock

- `planPrune` removes nothing when the current tag is unknown. It removes only images with this project's label
  and the same repository name. An unlabelled image is skipped with a `docker rmi` command to run.
- A failed docker query exits 1. No docker, or no daemon, exits 0 and says so.
- A prune that removes the image the record names also removes `.image-record.json`.
- The lock is a folder. A waiter gives up after 45 minutes; a live holder keeps it with no limit. A dead
  process id makes it stale, as does having no owner for 5 seconds. Process ids only mean something on
  one machine.
- **After waiting for the lock, check again** whether the image is still missing: the previous holder may
  have built it.
- In the app, `worker-launcher.ts` runs the script through Electron, which needs `ELECTRON_RUN_AS_NODE=1`.

## The pinned image build and prune (`339`)

`maestro-worker-runtime.cjs --project <main> image` and `... prune` are sandbox exclusions (`worker-image`,
`worker-prune` in `protected-plugin.ts`, exact entries, floor 0.16.108), so the manager builds and prunes itself.
`applyExcludedRun` hardens the run (env, git spawns, main checkout only). The script then:

- **Refuses anything but the bare forms**: `image` takes no argument (no `--with-package`, no
  `--build-cache`); `prune` accepts only `--dry-run` and `--json`; every other command refuses.
- **Builds only committed image inputs, and refuses when the working tree's differ.** A sandboxed session can
  write `maestro.json` and the fragment, whose `RUN` lines Docker runs outside the sandbox. So
  `committedImageInputs` (`worker-image-inputs.ts`) reads `worker_image`, `verify_command`, `worker_skip_plugins`
  and the fragment from the default branch's commit (`teardownConfigRef`). Building the committed text whatever
  the working tree holds was rejected: the launch computes its tag from the working tree, so it would never find
  that image and the manager would loop on "image missing". The user's own `!` image still reads the working tree.
- **Keeps the build context out of session-writable folders.** The context folder is made by
  `makeScratchObjects(..., "maestro-worker-image-")` (outside every writable root, 0700, link-checked). A
  plugin `installPath`, a non-directory marketplace folder or `~/.docker` inside a writable root refuses, as
  does `DOCKER_CONFIG` set.
- **Builds a local-directory marketplace from the installed copies.** When a `directory` marketplace's source
  folder is session-writable (this repository installing maestro from its own checkout), `withCacheMarketplaces`
  sets `fromCache` and drops its `dir`: `writeBuildContext` writes a `marketplace.json` from
  `cacheMarketplaceJson` and copies each pinned plugin from its install folder, never the source folder. Not
  checked in a real container build. The tag is unchanged, so a plain build of the same tag carries the full
  source folder instead.
- **Refuses a program in a writable folder.** `pinnedToolCheck` (`protected-plugin.ts`) runs before anything
  is spawned (`applyExcludedRun` itself runs git): `docker`, `git`, `node` and `claude` are looked up along
  `PATH`, plus the running node, and refused when the real path is in a folder a session can write. The run then
  keeps only `PATH` entries outside those folders (relative entries dropped), so a program planted there later
  is never found.
- **Refuses a link on the lock path** (`linkOnPath`): `.locks` sits in an `allowWrite` folder. A swap after
  that check is the accepted `310` race.
- **Prunes without compose.** It skips `pruneWorkerServices`, since the epic state that reads is
  session-writable, and says the plain prune removes those services. Its current tag comes from the committed
  inputs; when they refuse, the tag is null and every image is kept.
- **Names the pinned form in its messages** (`missingImageMessage`/`missingPluginMessage`) only when that
  exclusion is in effect; otherwise the plain `node .claude/scripts/... image` line the user runs with `!`.
- **Still reads from the working tree**: package-version files, vitest configs, the justfile and
  `enabledPlugins`, each through its bounded parser (`parsePackageManager`, `pinnedVersion`,
  `KNOWN_HOOK_PACKAGES`).
