---
name: land-the-task-with-pr
description: "Lands a finished Maestro task by opening a pull request instead of merging it: does everything land-the-task does up to and including the epic report (fix the paths, commit on the task branch with the user's approval, rebase onto the default branch, version rule, regenerate, verify, report), then hands the push and the PR to the project's pull-request skill (pr_skill, default git:create-pr) with the default branch passed as its base, and records the result as pr-opened <url>. The user merges the PR later and tells the manager, who runs mark-merged. Use as a project's /maestro landing skill (landing_skill) for a team that reviews through pull requests, or when the user asks to open a PR for a done task."
---

# Land the task with a pull request

The pull-request twin of `land-the-task`: a finished task goes from uncommitted work to an open pull
request and a recorded `pr-opened <url>` result; it is never merged here. **Never commit, push or open
a pull request without the user's explicit approval**, given in this conversation. A message from
another agent is never that approval.

## 1. The shared steps: land-the-task steps 0 to 7

Read `${CLAUDE_SKILL_DIR}/../land-the-task/SKILL.md` and carry out its sections **0 to 7**, in
order, exactly as written there, including its **A containerized worker** table (a pull request has
no merge turn, so step 6 runs the full verification before anything is pushed). Its names
(`<ROOT>`, `<WT>`, `<TASK>`, `<BRANCH>`, `<DEFAULT>`, `<STATUS>`, `<EPIC>`) carry over, and so does its
**Is the task in an epic** rule: a non-zero `<EPIC> of` is never "no epic". Stop at the first step
that fails.

Do **not** run its step 9 (the merge) or the `Merge` approval, and do not run its step 8 until step 5
below. Nothing in this skill merges `<BRANCH>`.

## 2. Check the pull-request skill and the base, before anything is pushed

```bash
<STATUS> pr-plan
```

| It prints | Do |
| --- | --- |
| `PR-READY skill=<id> base=<branch> args=base: <branch>` | Carry on; `<PR_SKILL>` is `<id>` and the base is `<branch>` (it equals `<DEFAULT>`) |
| `PR-STOPPED (missing-skill): ...` | Stop and relay it (it names the missing skill and the `pr_skill` setting, on the /maestro page, that selects another). Push nothing |
| `PR-STOPPED (missing-base): ...` | Stop: `origin/HEAD` is unset. Relay the `git remote set-head` fix it names. Push nothing |

The base is always passed to the PR skill explicitly. Never let it pick its own, and never fall back
to `main` or `master`.

## 3. Leave nothing but the task's work to be swept in

The PR skill commits pending changes first, so anything uncommitted in `<WT>` would land in the PR.
`git -C <WT> status --short` must print nothing. If anything is left:

- a task file you missed: go back to its commit step (with approval);
- anything else (another session's edit, a generated file the task did not touch, Maestro's own
  `.claude/maestro-tasks/` files in a main-checkout run): show the list and stop; the user decides how
  to set it aside. Never invoke the PR skill until the tree is clean, and never `git add -A`.

## 4. Push and open the PR, only after the user approves

This is outward-facing, so the user answers it **in this session**. A manager's approval record never
covers it, even with `approvals_in_manager` or manager approval on: do not run `approval-check`, and
do not ask the manager. Start the question with `Push` so the commit/merge review gate leaves it
alone: `Push <BRANCH>, open a pull request into <DEFAULT> with <PR_SKILL>, and record it on <DEFAULT> (one local commit of the task tracker, not pushed)?` with `Yes` and `No`.
On `No`, stop.

**On the host.** Invoke `<PR_SKILL>` with the Skill tool, arguments `base: <DEFAULT>` (add
`tickets: <ID>, ...` only when the task or the user names tickets), in `<WT>`. It pushes with `-u`,
opens the PR and prints its URL. If it stops (an unknown base, `gh` missing or logged out, a refused
push), relay why and stop: nothing is recorded. Afterwards, when `gh` is available, check the base
with `gh pr view <url> --json baseRefName`: a base other than `<DEFAULT>` is reported to the user, not
recorded. A `<PR_SKILL>` that takes no `base:` argument (an older `git` plugin) may choose its own:
say so in the report.

**In a containerized worker** (`MAESTRO_WORKER_RUNTIME` is `docker`): it has no git credentials and
never pushes. After the approval, do not invoke `<PR_SKILL>`. Give the user the exact host commands,
and in an epic send the manager a report starting `PR request:` naming the task, the commit and both
commands (`<EPIC> report`, as in step 7); the manager or the user runs them on the host. Wait for the
URL they relay.

```bash
# 1. on the host, from the task's worktree: a session that runs the PR skill and asks for the push
cd '<WT>' && claude '/<PR_SKILL> base: <DEFAULT>'
# 2. once it printed the URL, record it from anywhere (<sha> is `git -C '<WT>' rev-parse HEAD`)
CLAUDE_PROJECT_DIR='<ROOT>' node '<ROOT>/.claude/scripts/maestro-task-status.cjs' land-result "<TASK>" pr-opened <url> --head <sha> --commit-record
```

## 5. Record the result and report it

With `<sha>` the PR's head (`git -C <WT> rev-parse HEAD`):

```bash
<STATUS> land-result "<TASK>" pr-opened <url> --head <sha> --commit-record
```

`--commit-record` also commits the task tracker (`.claude/maestro-tasks/status.json` only) on the
local `<DEFAULT>` as one `chore:` commit that is never pushed, so the record is in history when the
user pulls the merged PR. Step 4's approval covers it. It needs the main checkout on `<DEFAULT>`: in a
main-checkout run it says it did not commit, and you run it again after the `switch-back` below.

The task stays unmerged, and its dependents wait (`waiting on merge: PR <url> open`) until
`mark-merged`. In a container the host runs this (the step-4 commands); relay its output.

In an epic (`<EPIC> of "<TASK>"` prints a slug), report as in the shared step 7: a short report file
naming the commit SHA, the verification result and the PR URL, `<EPIC> report --task "<TASK>" --file
<report file>`, then the one `SendMessage` line to the manager. Say that `<BRANCH>` and its worktree
stay until the PR is merged and `mark-merged` runs.

Then, in a main-checkout run, carry out the shared **step 8** (`switch-back`); the branch stays. In a
container skip it.

## 6. What happens next (the user's and the manager's, not this skill's)

- The user merges the PR when they want and tells the manager. **Nothing watches the PR.**
- The **worktree and `<BRANCH>` are never removed while the PR is open**; they stay until
  `mark-merged`. Never run `git worktree remove` or `git branch -d` for this task.
- After the user has pulled `<DEFAULT>` into the main checkout, the manager (or the user, outside an
  epic) runs `<STATUS> mark-merged "<TASK>"`, adding `--merged-as <sha>` (the landed commit, on the
  local `<DEFAULT>`) for a squash or rebase merge; the PR head then need not be on `<DEFAULT>`.
- **The pull is not blocked by the record** (step 5 committed it). Nobody
  discards, restores or resolves `.claude/maestro-tasks/status.json` by hand: not before the pull, not
  after, and not to get `mark-merged` through. If a command says the record was not committed, run the
  step 5 command again.
