# Limits of the approval guard on the host

Read from **Answering an approval request** in [approvals.md](approvals.md) when the user asks how far to trust the
approval records or the guard on a host session. Say plainly: on the host this is permission-level
protection, not the isolation a Docker worker has. The guard reads the command; it does not confine the
process, so a session set on getting round it still can:

- by running a script file it wrote (a shell script, a Makefile, any language) that calls the hook, the
  record writers or `approve`: the guard does not read a script's contents;
- by hiding a name from the guard (a variable, a glob, text assembled or decoded at run time, string
  pieces joined in another language, a copy or link under another name), by having a command it treats
  as a reader run something (a `sed` or `git` alias that executes), or through a tool other than `Bash`
  and `Monitor` that runs commands;
- by a launcher the guard does not know (for example `flock`, `watch`, `ssh` or `vite-node`) that runs
  the hook, the record writers or `approve`: it follows only the interpreters and wrappers it has a list
  of;
- by becoming a manager: `set-manager` refuses a recorded worker of that epic, but a session can remove
  that record first, or create an epic of its own, and the guard accepts the manager of any epic.
  `maestro-epic.cjs` also checks `approve` and `approval-escalate` against the task's own epic, by the
  caller's stored session name, which a command can strip from its environment.

When isolation matters, the answer is the Docker runtime.
