# Report r012: 287-a-docker-worker-reaches-the-project-s-compose-services-which-maestro-starts-for-it-as-per-worker-sidecars-set-in-worker-services.md

- Task: 287-a-docker-worker-reaches-the-project-s-compose-services-which-maestro-starts-for-it-as-per-worker-sidecars-set-in-worker-services.md
- Written: 2026-12-14T18:51:13.143Z
- From session: worker-services-287

# 287 done: per-worker compose sidecars (worker_services)

Commit: 55a18892d66d on task-287, based on main e4e9a8a5. It holds two commits:
- 64cea0d0: the feature
- 55a18892: plugin 0.16.79, runtimeVersion and re-extracted scribe-output

Full verification: `pnpm verify` (`tested --base e4e9a8a5`) on 55a18892, full verification green on it (log `.claude/logs/verify-20261214T185059.log`).

Before it, on the rebased tree:
- `just typecheck`: pass
- parity, the four task-287 test files and the three task-300 files: 331/331

## What it does

- The `worker_services` setting in `.claude/maestro.json` lists compose services. They are started on the host as a per-worker compose project (`maestro-svc-<project>-<worker>-<hash>`), always from the main checkout's compose file.
- A generated override:
  - resets published ports (`ports: !reset []`);
  - adds a maestro-owned network with each service aliased by its name;
  - un-pins fixed network and volume names.
- The worker joins that network and gets `MAESTRO_WORKER_SERVICES=a,b`.
- Lifecycle:
  - start, or restart, on launch and on resume, waiting for health;
  - stop on a normal exit, keeping the data, and on any launch failure after the services start;
  - `finish-worker` removes the project with its volumes, even when it keeps the worktree;
  - `prune` removes the services of unrecorded workers.
- Refused with a `maestro worker:` message, and anything already started is stopped:
  - a malformed value or an unknown service;
  - `container_name` on a listed service or one of its dependencies;
  - `network_mode`;
  - no compose file;
  - compose missing or older than 2.24;
  - a service that never becomes healthy.
- The /maestro page edits the setting (WorkerServicesCard).
- Docs:
  - herdr.md, with an illustrative justfile `test` recipe;
  - the maestro-architecture, workers-and-landing, task-queue and maestro-config-model skills.

## Findings

- Compose version: `!reset` was confirmed with local Docker Compose v5.7.1. The 2.24 minimum is enforced.
- Landing:
  - rebased twice, onto 286 and then onto 300, which landed during the rebase;
  - the conflicts were import and stamp lines plus generated files, resolved with the user's approval;
  - 300 took 0.16.78, so 287 is 0.16.79.

## Reviewer warnings, not blocking

- The `MAESTRO_TEST_FAIL_STEP` test hook stays in the launcher.
- An invalid stored value cannot be cleared from the page.
- Prune and finish-worker run quiet docker queries even without the setting. Output is unchanged, compared byte for byte with the base.

## Post-mortem

p009, p010, p011 recorded. p011 (high): the approval guard refuses maestro-epic.cjs in a task that changes it, so the user ran the approval checks.

## Owed to the user

Live check in acces-portail-email:
- `worker_services: ["postgres"]`
- `just test` against the sidecar
- two workers at once
