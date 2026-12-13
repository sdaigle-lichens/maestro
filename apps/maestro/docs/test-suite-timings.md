# Unit suite and `just verify` timings (task 277)

All figures come from one machine, the 8-core development host, with the temp directory on tmpfs.
The container figure in `apps/maestro/CLAUDE.md` (75 s wall) was taken on a faster machine: the same
post-214 tree (`git archive` of the 214 merge) runs here in **242 s wall**, about 3.2× slower. That
242 s is the target this task compares against.

Suite command: `pnpm --filter maestro exec vitest run --project unit --reporter=json --outputFile=<file>`.
Wall time is the last file's `endTime` minus the run's `startTime`. Summed time is the sum of the
per-file durations.

## Result

| | Before | After | Post-214 tree on this host |
| --- | --- | --- | --- |
| Unit suite wall | 294.5 s | **198.4 s** | 242 s |
| Unit suite summed | 1,784 s | **1,202 s** | — |
| Tests / files | 6,402 / 329 | 6,398 / 329 | 5,007 |

The wall time is 18 % under the target, so nothing is left to report against it.

## `just verify` per step (uncached, `--force`)

| Step | Before | After |
| --- | --- | --- |
| `turbo run lint` | 6 s | 3.6 s |
| `eslint plugins/maestro/scripts` | 2 s | 1.1 s |
| `turbo run check` | 6 s | 4.9 s |
| `prettier --check plugins` | 3 s | 1.4 s |
| `turbo run typecheck` | 23 s | 6.0 s |
| `turbo run test` | ≈ 300 s | 216 s |

Only the test step was changed. The other steps were faster because the machine was quieter (and,
for typecheck, tsc's incremental build info survived `--force`), not because of this task.

## The 10 slowest files (s, tests)

| Before | | | After | | |
| --- | --- | --- | --- | --- | --- |
| epics-cli | 72.6 | 64 | epics-cli | 57.8 | 64 |
| epic-boundary-cli | 60.3 | 51 | landing-192-qa | 36.9 | 37 |
| landing-192-qa | 56.7 | 37 | install | 33.7 | 102 |
| landing-guards-170 | 44.4 | 36 | epic-boundary-cli | 33.6 | 51 |
| install | 42.4 | 102 | landing-192-r3 | 29.1 | 22 |
| team-meeting-hooks | 42.0 | 44 | session-name-hook | 27.2 | 54 |
| worktree-isolation | 41.2 | 49 | manager-review-protocol | 23.6 | 44 |
| runtime-version-and-payload | 37.1 | 79 | runtime-version-and-payload | 23.1 | 79 |
| manager-review-protocol | 35.4 | 44 | scribe-gap-retention | 23.0 | 18 |
| landing-guards-173 | 35.4 | 21 | landing-192 | 22.9 | 36 |

Files added since 214 that cost the most: worker-worktree-244 (28.9 s), worktree-include-265-gaps
(14.8 s), secret-guard-233 (10.6 s), open-closed-managers-245 (8.7 s) and epic-doorbell-246
(7.8 s). worker-code-mode-cli-187 grew 11 s (10 → 24 tests).

## Why the suite had slowed down (+52 s, +21 % over the post-214 tree)

- About 1,400 more tests, most of them spawning the installed scripts or git.
- The bundled `scripts/lib/*.cjs` grew 15–45 % since 214, about +6 ms per script spawn (85–105 ms
  each under load).
- Each test built its own fixture: a fresh `installRuntime` (~175 ms), a `status sync` spawn (~90 ms)
  and a first commit (~80 ms), about three times longer under the suite's parallel load.

## What changed

- **`test/helpers/template.ts`**: `fromTemplate` / `fromTemplateSync` build an expensive fixture
  once per file and `cpSync` it per test (~10 ms). Absolute paths and the `<name>-<hash8>` worker
  segment the build left in files are rewritten to the copy's path. A template that commits such a
  file is refused, because its copy would carry an uncommitted change. Converted:
  epic-boundary-cli, interim-stop-160-qa, interim-stop-160-gaps, landing-192-qa,
  landing-guards-170, landing-guards-173, manager-review-protocol, orchestrator-robustness,
  pr-record-193, runtime-version-and-payload, team-meeting-hooks, worker-worktree-204,
  worker-worktree-244, worktree-isolation.
- **interim-stop-160-qa**: three `sleep(1400)` waits for the 1 s mtime slack became `rewind()`,
  which moves the log, pending-stop and payload timestamps back 2 s (24 s → 7.7 s).
- **install-formatter-ignore**: the real-prettier test formats only `.claude/reports` and
  `.claude/handoffs`, the paths it checks, rather than the whole project. It dropped its own 60 s
  timeout (18 s → 1.3 s).

## Removed tests

| Removed | Reason |
| --- | --- |
| interim-stop-160-qa, describe "negative control: the pre-160 hook reproduces both false modes (task 075)" (2 tests) | Ran the plugin as it was at `ea0a2b0`, before task 160, to show the old bug. That is not live code; the live behaviour keeps its assertions in the same file's other describes. |
| interim-stop-160-gaps, describe "negative control: the pre-160 plugin (ea0a2b0) on the two defect sequences" (2 tests) | Same reason: old plugin code, not live behaviour; the live fix is asserted by the rest of the file. |

No other file or describe block was removed, and no live behaviour lost its only assertion.

## Left as is, and why

- **landing-192-r3**: its fixture commits `.claude/settings.local.json`, which names the project's
  own path, so the template refuses it. It still builds per test.
- **epics-cli** already installs once in `beforeAll`. Its two remaining waits are the behaviour under
  test: a report that arrives after the watcher's first scan (300 ms), and stdin written late in two
  chunks (200 / 400 ms).
- **runtime-version-and-payload**: the 600 ms and 1.5 s delayed writers are the late transcript
  flush the hook must wait for, raced against the hook's own polling. Shorter delays would make the
  "reads once and misses it" cases flaky under load.

## Suggestion, not ticketed: cache repeated git calls inside one CLI run

Within one command (a `merge`, say), the CLI asks git the same question many times, like
`git rev-parse --show-toplevel`, though the answer cannot change during the command. Asking once
and reusing the answer would remove most of those calls. In landing-192-qa, 1,758 git processes ran
for 37 tests and about 1,470 came from the CLI under test: `git rev-parse` about 480 times and
`git ls-files --others` 202 times.

The saving is small, so it is not ticketed. On an idle machine, `rev-parse` takes 1.4 ms and
`ls-files --others` 2.4 ms, about three times that under the suite's load. That comes to about 3 s
of landing-192-qa's 37 s, and roughly 5–10 s summed (1–2 s wall) across the suite. Most of the
remaining time is node process start-up, 85–105 ms per script spawn. Fewer spawns per test (task
214's rule: test the logic in-process, spawn each script once) is the larger lever.

## Follow-up: 53 more files use the template

Same host, 6,753 tests in 344 files. The full suite is too noisy here to show the change: 382 s wall
before, then 337 s and 399 s after, and the files that were not touched moved by -7 % and +10 % between
those runs. So the 53 changed files (811 tests) were timed alone, old tree against new, alternating:

| | Old | New |
| --- | --- | --- |
| Wall | 110.1 s, 108.5 s | **88.5 s, 84.5 s** |
| CPU (user + sys) | 699 s, 702 s | **571 s, 542 s** |
| Summed over files | 725 s, 714 s | **579 s, 550 s** |

No test was removed and no `expect` line changed. `merge-trust-288`, the slowest file, went from 136 s to
82–94 s in the full suite. Its committed config names the folder its traces go to, so that folder is now one fixed
path per file, emptied before every test.

Still built per test: landing-192-r3 and worktree-footprint, whose fixtures commit
`.claude/settings.local.json`, which names the project's own path.

Tried on the same host and not kept:

- Git maintenance off, an empty git template folder, `NODE_COMPILE_CACHE`: no gain.
- 10 workers instead of 7, and `--pool=threads`: no gain on the 189 smallest files.
- `--no-isolate` on those 189 files: 23–27 s becomes 12 s, but files then share module state and mocks.

## Follow-up: plugin scripts run in-process

`test/helpers/run-script.ts` evaluates a synchronous plugin script inside the test worker instead of
starting Node for it. Each start cost 80–100 ms on an idle machine, nearly all of it loading Node and
compiling the script's bundles.

Same host, the 156 files that use the runner (3,318 tests), three alternating pairs on the same tree;
"Spawned" is `MAESTRO_TEST_SPAWN=1`, which makes every call a real process:

| | Spawned | In-process |
| --- | --- | --- |
| Wall | 257.8 s, 242.2 s, 255.3 s | **177.2 s, 166.3 s, 146.9 s** |
| CPU (user + sys) | 1,543 s, 1,528 s, 1,510 s | **985 s, 1,018 s, 976 s** |
| Summed over files | 1,690 s, 1,585 s, 1,691 s | **1,134 s, 1,056 s, 935 s** |

The full suite (6,839 tests, 349 files) took 190 s wall in-process on a fairly quiet machine, and 327 s in
another run while the machine was overloaded. In that second run one time limit in `verify-slot` tripped (7.0 s
against 6 s); the file passes alone.

No test was removed and no `it`, `describe` or `expect` line was lost. `run-script.test.ts` compares each
listed script's exit code, output and files with a real process.

What is left is mostly git: landing-192-qa still starts about 2,000 git processes for its 37 tests. The next
candidates are the hooks that read stdin asynchronously and the worker launcher, which are still spawned.
