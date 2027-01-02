# The settings page test survives a slow first load, and one failed mount cannot fail the others

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

The renderer test of the Maestro settings page (`maestro-settings-page-456.test.ts`) failed all 37 of its tests in one full run and passes alone, where its first test takes about 20 seconds (post-mortem item p062 of the epic manager-sidebar). Each mount resets the module registry and imports the whole route tree again, and the first import happens inside the first test's own time limit. The mount helper reads a shared root after its awaits, so a mount whose test already timed out can finish late and render into the next test's root. That this cascade is the cause is assumed, unverified.

- First reproduce it: force one slow or failing first mount and show what the later tests do. If the reproduction shows another cause, stop and report it before changing the approach.
- Load the route tree outside any single test's time limit: with a top-level import, or in a hook that carries its own explicit limit inside this test file. A plain `beforeAll` is not enough: hooks get Vitest's default 10 seconds. A limit local to this file is allowed; the shared configuration stays unchanged. Keep whatever module reset the tests need for a clean dev stub.
- Each mount owns its own host and root, and a mount whose test has ended renders nothing.
- Same assertions and same 37 tests.

Kinds of change: test code only. No application code, no plugin file, no version bump.

## Acceptance criteria

- [ ] The report shows the reproduction: with a forced slow or failed first mount, how many tests fail before and after the change. After it, only the forced test fails.
- [ ] The file passes alone, and three times in a row while other renderer tests run beside it.
- [ ] All 37 tests keep their assertions; the shared test configuration is unchanged.
- [ ] The report gives the first test's time before and after, on the same machine.

## Touched surfaces

- apps/maestro/test/renderer/maestro-settings-page-456.test.ts
- possibly one new helper under apps/maestro/test/
- parallel OK with 458 (renderer tests of the Maestro page): whoever merges second rebases

## Blocked by

None — can start immediately

## Manager answers

The manager answered these questions of yours. They are settled: do not ask them again. An answer is never an approval.

### q014 (2027-01-01T23:05:16.057Z)

Question:

> # 463 question: the reproduction shows a different cascade cause
>
> Blocked: @test stopped at the task's reproduction gate ("if the reproduction shows another cause, stop and report it"). HANDOFF: blocked. No test edited; tree clean.
>
> Reproduction (this machine, the file run alone):
> - Baseline: 37/37 pass; first test takes 20.36 s.
> - Forced slow first mount (4 s delay, 2 s limit): 37/37 fail. The log says "You seem to have overlapping act() calls", and later tests see an empty root. The timed-out mount keeps an act() scope open, and that breaks every later mount. This is more than the assumed late render into the next test's shared root.
> - Forced failed mount (prepare throws): 1 fails, 36 pass. No cascade.
>
> Options:
> A. Extend the approach: keep the task's changes (load the route tree outside a test's time limit; one host and root per mount; an ended mount renders nothing), and also make each mount await its own act() scope inside this test file, with afterEach waiting for or cancelling that mount, so an abandoned mount can't hold act open. Still test code only, same 37 tests and assertions, shared config unchanged.
> B. Apply only the approach the task lists. The slow first load goes away, but a forced slow mount can still cascade through act overlap. The criterion "after it, only the forced test fails" would not be met for a slow mount.
> C. Stop and re-plan the task.
>
> Pick: A. Otherwise assumed: A. Resume the same @test agent with it.
> Side note, not in scope: a GlobalDocsIndex "reading 'sections'" message on stderr shows up in the baseline run (test "does not pull back..."). Left untouched.

Answer:

> Option A. The open act() scope is the confirmed cause of the cascade; it replaces the ticket's unverified assumption.
>
> - Scope unchanged: test code only, same 37 tests and assertions, shared test configuration untouched, no application code.
> - Keep the ticket's other changes too: route tree loaded outside a test's time limit, one host and root per mount, an ended mount renders nothing.
> - Proof for the first criterion: rerun both forced cases after the change (slow first mount, failed first mount). In each, only the forced test fails. Report the before and after counts (before: 37 of 37 and 1 of 37). Remove the forcing code before the commit.
> - If waiting for or cancelling an abandoned mount can itself hang or exceed the hook's limit, give that wait its own limit inside this file. If a slow mount still cascades after A, stop and file a question with the counts.
> - GlobalDocsIndex message: out of scope, leave it and name it in the done report.

### q015 (2027-01-02T00:46:34.941Z)

Question:

> # 463: need a new merge turn after the refused merge
>
> Blocked: the merge of task-463 at 2cd26750 was refused. The default branch changed after the tested base d4ac0810 outside bookkeeping (.claude/agent-forks.json, .claude/maestro.json, .claude/scripts/lib/*.cjs, ...).
> The fix is to merge the current default-branch commit into task-463, then run `tested --base <new sha>` again and file a new merge approval. This container may only merge a default-branch SHA the manager hands over in a merge turn. Its own view of the default branch may be stale, and the default-branch ref is read-only here.
>
> Options:
> A. Give a new merge turn (`approve --merge-turn 463 --base <current default-branch sha>`). I then: approval check for the commit at tip 2cd26750; `git -C /Users/samuel-d/Documents/gits/maestro-task-463 merge <sha>`; an install if the lockfile changed; `tested --base <sha>`; merge approval request; a new "Merge request:" report.
> B. Hold 463 until other merges settle, then A.
>
> Pick: A. Otherwise assumed: A. I wait, change nothing on task-463, and merge nothing until a SHA is handed over.
> Note: the new default-branch changes touch .claude/maestro.json and .claude/scripts/lib. Bringing them in with a merge commit changes no file of this task. The merge stop may need the user again (host-run paths appear in the branch diff only if the merge conflicts there).

Answer:

> A. The new merge turn is given: merge default-branch commit 7b0114fccf2225d66c816be37eddf989990b4ce0, following the steps of the merge turn message. Commit approval for 2cd26750 first: your request r106 is with the user; wait for its recorded answer.
