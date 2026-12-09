# 273 notes

## git source (checked 2026-12-08 against the Debian indexes over the network)

| Source | git package version |
| --- | --- |
| bookworm | 1:2.39.5-0+deb12u3 |
| bookworm-backports | no `git` package in the index |
| trixie | 1:2.47.3-0+deb13u1 |

`node:22-trixie-slim` and `node:22-bookworm-slim` both exist on Docker Hub. Choice: move the base to
`node:22-trixie-slim` (git 2.47.3). Backports cannot work: it does not carry git. Everything else in the image
comes from apt (python3, curl, gcc, libc6-dev), npm (claude CLI, just) or rustup, none tied to the Debian release.
Risk to check on the host build: `playwright install --with-deps` for a project's pinned playwright version on Debian 13
(older playwright versions may not know trixie).

## Why code-graph's tests need a second node: NOT verified

/home/superadmin/gits/code-graph is not mounted in this Docker worker (no such path on this machine), so its tests could not
be read. The layout (extra majors at /opt/node/<major>/bin/node, default first on PATH) serves any test that spawns a
specific node by absolute path or via PATH; whether code-graph needs that form is for the manager to confirm from its repo.
Not recorded as confirmed.

## Layout

`worker_image.node: ["20"]`: each major is copied from `node:<major>-trixie-slim` (/usr/local) to /opt/node/<major>/,
so `/opt/node/20/bin/node`, `npm`, `npx`. PATH unchanged. Majors are strings of digits, 10..999, not 22.

## Follow-up for code-graph

A fresh worktree has no graph.db; code-graph's own tests should create it, not rely on one existing.

## Host checks still to run (no Docker in the worker)

1. Build the image with a project whose `worker_image` sets `"node": ["20"]`, then in a container from it:
   `git --version` (2.42 or later), `git worktree add --orphan` in a scratch repo, `/opt/node/20/bin/node -v`,
   `node -v` (default 22 first on PATH), `python3 --version`, `just --version`, `claude --version`, and `cargo --version` when rust is set.
2. Playwright on Debian 13: for a project that pins playwright and a browser in its vitest config, confirm
   `playwright install --with-deps` succeeds during the build on trixie (older pinned playwright versions may not support it).
