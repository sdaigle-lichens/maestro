# Epic: worker-services

## Goal

Docker workers run a full ticket, tests and infra included, with temporary credentials, extra tools and project services provided by the host, without host control

## Scope

Depends on epics: none (merge order against open containerized-workers tasks 279, 283, 256 and 284 is recorded in each task's touched surfaces).
Covers: (1) credentials for Docker workers: an env file and a read-only credentials folder outside the repo; (2) a project Dockerfile fragment on maestro's fixed worker image; (3) project compose services started by maestro as per-worker sidecars.
Out of scope: a host-exec channel and the docker socket in the worker (both escape the container); a custom base image (see Decisions); project-side changes in the motivating projects (acces-portail-email, bxl-racinette), which are hand-offs named in the done reports.
Expansion: now. Three tasks, no blockers between them; merge order 1, 2, 3.

## Decisions

- 2026-12-11 (user): image extension is a Dockerfile fragment on maestro's fixed base, not a custom base image. Reasons (plan review F2): every layer assumes Debian trixie, node 22 at /usr/local and a root build user; the tag input for the base is only the image string, so a republished team image would go stale; the one real candidate (bxl-racinette's devops image, python:3.13-slim-trixie, no node) would fail at maestro's first RUN. A base override stays possible later if a real case appears (ImageSpec.baseImage already exists).
- 2026-12-11 (user, F4): credential expiry is handled by a read-only mounted credentials folder in addition to the env file, so a host refresh reaches a running worker.
- 2026-12-11 (user, F8): project services run as maestro-owned per-worker sidecars, not through a host setup command plus host.docker.internal. User's words: "i know it results in more overhead, but I prefer option B because it makes maestro more autonomous and self aware and self contained of the whole project's setup".
- Plan review (2026-12-11): findings F1–F14 all agreed or withdrawn; their resolutions are folded into the three tasks.
