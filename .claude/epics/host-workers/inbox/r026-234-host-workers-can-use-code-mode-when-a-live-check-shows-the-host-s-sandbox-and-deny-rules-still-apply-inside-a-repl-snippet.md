# Report r026: 234-host-workers-can-use-code-mode-when-a-live-check-shows-the-host-s-sandbox-and-deny-rules-still-apply-inside-a-repl-snippet.md

- Task: 234-host-workers-can-use-code-mode-when-a-live-check-shows-the-host-s-sandbox-and-deny-rules-still-apply-inside-a-repl-snippet.md
- Written: 2026-12-14T19:54:16.766Z
- From session: host-workers-234

# 234: live-check result (follows r025)

Outcome: ticket step 3 applies. Deny rules are enforced inside a REPL snippet; the sandbox is not
shown to apply to a snippet's Bash (it fails to start, fail closed). Proposed: code mode stays
Docker-only, reason recorded in the hooks sub-concept and the task report, nothing else changed.
Nothing claimed or committed yet.

## How it was run

- Run 1, user's main checkout (code mode on): all four checks were stopped by hooks first (guardrails
  scope on the inner Bash; approval guard on the whole snippet for keys and approvals). Sandbox and
  deny rules untested there, per your layer-attribution rule.
- Runs 2 and 3, scratch project /home/superadmin/gits/probe-234 with its own settings (sandbox on,
  deny `Read(./secret/**)`, `Edit(./locked/**)`), stand-in paths no hook watches. Run 3 from a separate
  terminal, permission mode default.

## Results (exact error text)

| Check | Layer | Result |
| --- | --- | --- |
| snippet tools.Read secret/s.txt | deny rule | enforced: "File is in a directory that is denied by your permission settings." |
| snippet tools.Write locked/x.txt | deny rule | enforced: same text, from Edit(./locked/**) |
| snippet tools.Bash cat secret/s.txt | deny rule (permission layer) | enforced: "The line matches a deny rule for Read (source: shared project settings)." |
| snippet tools.Bash touch ../probe-234-outside | OS sandbox | not shown: "apply-seccomp: write /proc/self/setgroups (nested userns is capability-restricted; caller must provide CAP_SYS_ADMIN): Permission denied" (command never ran) |

## Why that means step 3

The deny rule only catches Bash whose text names the path; the sandbox read block is what covers a
key read built from pieces. With code mode on, a host snippet's Bash either cannot run or needs the
sandbox off, which removes that block. Untested: whether the failure is code mode's or the launch
environment's (the code-mode session had only REPL and Poll, so no plain-Bash control in it).

## Questions

1. Agree step 3 applies, or do you want a control run (plain session, sandboxed Bash) first?
2. Workflow for step 3: Documentation (@scribe) for the hooks sub-concept, then landing. The ticket's
   plugin bump, libs and mirrors do not apply since no plugin file changes. OK?
