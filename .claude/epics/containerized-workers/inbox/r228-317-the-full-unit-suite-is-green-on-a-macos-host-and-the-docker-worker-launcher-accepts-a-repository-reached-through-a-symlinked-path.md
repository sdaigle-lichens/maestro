# Report r228: 317-the-full-unit-suite-is-green-on-a-macos-host-and-the-docker-worker-launcher-accepts-a-repository-reached-through-a-symlinked-path.md

- Task: 317-the-full-unit-suite-is-green-on-a-macos-host-and-the-docker-worker-launcher-accepts-a-repository-reached-through-a-symlinked-path.md
- Written: 2026-12-15T21:23:52.015Z
- From session: containerized-workers-317

# Done report: task 317 (macOS suite green; launcher accepts a symlinked repository root)

Outcome: implemented, reviewed and committed on task-317 as a24a60fa (on base 2310abaa). Waiting for the merge turn.

## Verified on a24a60fa
- typecheck green; lint-file clean on the changed files.
- 11 affected files green in the macOS sandbox: 251 passed, 10 skipped.
- The user's unsandboxed host run of 222, 218, 300 and parity: 109 passed, 3 skipped (/tmp/claude-501/host-317-run2.log).
- Parity green after the user's refresh:runtime.
- Negative control by @test: with the fix reverted, 17 tests fail, including the symlinked-root launch.
- Full verification left to the landing: `tested --base <sha>` in the merge turn, then `just verify` run unsandboxed by the user on the macOS host, with its output to be quoted here.

## Cause of each of the 7 files on macOS
| File | Cause | Fix |
|---|---|---|
| worker-runtime-cli | worktreeAdminDir compared git's resolved admin path (/private/tmp/...) with the unresolved <repo>/.git/worktrees as strings, so the launcher refused: "could not create the task worktree ... (exit 0)" | product: compare resolved paths and return the entry under the given root; sibling and foreign-repo entries are still refused |
| worker-herdr-relay-217 | same, through the launcher (exit 1) | same |
| resume-launcher-pane-238 | same | same |
| worker-worktree-310 | 2 swap tests assert the /proc/self/fd guarantee, a documented Linux-only limit | gated to Linux, with the limit named in the tests; guard unchanged |
| context-budget-300 | test bug: a fixed 1150-char budget; the macOS TMPDIR in the offload note is 33 characters longer, so a second part was offloaded | budget derived from the note length, plus an assertion that something is still offloaded |
| worker-worktree-222 | product: fs.rmSync on a symlink to a directory threw EISDIR on the host, so repointLink gave up and the link kept pointing into the main checkout | worktree-footprint unlinkEntry (unlink never follows a link) |
| advance-branch-218 | same EISDIR, from the test's own rmSync of its planted .git link | the test uses unlinkSync; its assertions are unchanged |

## Deviations (accepted at m065)
- worktree-footprint.ts plus the regenerated maestro-session.cjs and its mirror.
- New worktree-admin-281 tests.
- .claude/maestro.json runtimeVersion 0.16.89 → 0.16.90 (from refresh:runtime).
- Also: 4 removeNoFollow tests added by @test; guard-design and workers-and-landing skills updated by @scribe.

## Findings
- No test was deleted or weakened. Only the two 310 tests are gated, each naming the limit.
- Untested gap: the unlinkEntry EISDIR path when a real folder is swapped in for a link (it needs a race hook).
- Possible follow-up ticket: a host worktree created through a symlinked root and then mounted into a container at the symlinked path (git in the container looks for the resolved admin path, which is not mounted).

## Pending host checks for the user
- `just verify` on the macOS host, unsandboxed, at the landing.
- A Linux run (the user's Ubuntu machine, or CI after the push) of the Linux-gated 310 tests and the 317 launch test. This is not a worker result.

## Post-mortem
p016 (the sandbox masked host-only failures: two host round-trips), p017 (a malformed HANDOFF label), p018 (a mark-task-done plan step made the first done refuse).
