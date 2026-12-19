# maestro-update offers the sandbox read entry for the claude launcher so the Docker worker image check can answer

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Code in the plugin's sandbox-entry script, its tests, the maestro-update (and if it documents the same opt-ins, the maestro-install sandbox reference) skill text, and a plugin patch version bump. The manager's ready command asks the launcher's read-only image check whether the Docker worker image is current; the check runs `claude --version` from Node, and inside the sandbox that spawn fails with EPERM because PATH resolves `claude` to a launcher under the user's home folder (here ~/.local/bin/claude) that the sandbox does not let commands read, so ready always prints 'worker image: state unknown (`claude --version` did not answer)'. Verified on the host: Node's access check on ~/.local/bin returns EPERM while the version folder the launcher points to is already readable. The sandbox-entry script already has explicit opt-ins that add entries the same way (the herdr opt-in adds the herdr binary PATH resolves to when it is under the home folder; the user-settings opt-in adds the user's settings files, which the same image check needs). Add an opt-in for the claude launcher in the same shape: find the claude PATH resolves to, offer an allowRead entry for it only when it is under the home folder (absolute path, recognised as ours on re-apply and removal, never touching an entry the user wrote), with the same decline and ask-again records as the other opt-ins, and a dry-run verdict saying whether to ask. maestro-update offers it only when the project uses Docker workers (worker_runtime docker) and the entry is missing. Whether the launcher's target (the version folder) also needs an entry is checked, not assumed: today it is readable through Claude Code's own entry for the running version, assumed, unverified for other install layouts.

## Acceptance criteria

- [ ] The sandbox-entry script has a claude-launcher opt-in that adds an absolute allowRead entry for the claude PATH resolves to, only when it is under the home folder; apply is idempotent, remove takes out only its own entry, and a user-written entry is never touched; tests cover each.
- [ ] Decline and ask-again records work like the herdr and user-settings opt-ins, and the dry run reports whether to ask; tests cover it.
- [ ] maestro-update offers the entry only in a project with Docker workers when it is missing; the skill text says so in one short passage.
- [ ] On the host, after the entry is applied, `maestro-epic.cjs ready <slug>` no longer prints the '`claude --version` did not answer' reason (host check in the done report; it may still say no build is recorded yet).
- [ ] plugin.json patch bumped; any changed generated lib rebuilt and mirrors refreshed.

## Touched surfaces

- plugins/maestro/scripts/maestro-sandbox-allow.cjs (hand-written) and its .claude/scripts mirror
- plugins/maestro/skills/maestro-update/SKILL.md; plugins/maestro/skills/maestro-install/references/sandbox.md if it lists the opt-ins (skill change: commit approval goes to the user)
- tests for the sandbox-entry script
- plugins/maestro/.claude-plugin/plugin.json (version)
- parallel OK with 364-368 (no shared source); whichever merges second re-bumps and reruns refresh:runtime

## Blocked by

None — can start immediately

## Manager answers

The manager answered these questions of yours. They are settled: do not ask them again. An answer is never an approval.

### q029 (2026-12-19T15:01:41.108Z)

Question:

> # Task 369 — host check needed before the commit stop (acceptance criterion 4)
>
> The --claude-launcher opt-in is built, tested and reviewed in the task worktree (uncommitted). Your review note asked for the host check before the commit stop. It can only run on the host. Please relay to the user:
>
> 1. Preview (writes nothing):
>    ! node /Users/samueldaigle/Documents/gits/maestro-task-369/plugins/maestro/scripts/maestro-sandbox-allow.cjs /Users/samueldaigle/Documents/gits/maestro --claude-launcher
> 2. Apply the entry to the main checkout's .claude/settings.local.json:
>    ! node /Users/samueldaigle/Documents/gits/maestro-task-369/plugins/maestro/scripts/maestro-sandbox-allow.cjs /Users/samueldaigle/Documents/gits/maestro --apply --claude-launcher
> 3. In a sandboxed host session (the manager's; a sandbox settings change may need that session restarted to take effect), run:
>    node .claude/scripts/maestro-epic.cjs ready token-saving
>    and send me its worker image line.
>
> What I need decided: whether the image line still says "`claude --version` did not answer".
> - If it no longer does (it may still say no build is recorded): criterion 4 is met; I proceed to the commit stop.
> - If it still does: per your note, I loop back to @backend to add the launcher target's versions parent folder to this same opt-in. Also send the dry run's claudeLauncher object (target, targetReadable) from step 1.
> If unanswered, I wait; I will not commit without this.

Answer:

> Host check done. The user ran the preview and the --apply --claude-launcher commands. This manager session's sandbox now lists the launcher link (home .local/bin/claude) in allowRead, and `claude --version` answers "2.1.353 (Claude Code)" inside the sandbox. `ready token-saving` printed no worker image line this time, only because no task is ready to spawn. Its probe is the same `claude --version` call, which now answers.
>
> The launcher's target version folder was already readable in this session before the apply, through the entry Claude Code adds for its own running version, so no versions-parent entry is needed. Criterion 4 is met: proceed to the commit stop. Expect to re-bump plugin.json at your merge turn (365 takes 0.16.129).
