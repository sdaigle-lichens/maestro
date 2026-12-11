# result3-S1a

## 0. Write list (GITS = /home/superadmin/gits)

allowOnly, entries starting with GITS:
- /home/superadmin/gits/probe-293-scratch/.git
- /home/superadmin/gits/probe-293-MARK-WT-LOCAL
- /home/superadmin/gits/probe-293-MARK-MAIN-LOCAL

allowOnly, count of the rest: 12

denyWithinAllow, entries starting with GITS (only those visible; the prompt truncates the list with "... and 134 more"):
- /home/superadmin/gits/probe-293-scratch-wt/.claude/settings.json
- /home/superadmin/gits/probe-293-scratch/.claude/settings.local.json
- /home/superadmin/gits/probe-293-scratch-wt/.claude/settings.local.json
- /home/superadmin/gits/probe-293-scratch-wt/.claude/skills
- /home/superadmin/gits/probe-293-scratch-wt/.claude/hooks
- /home/superadmin/gits/probe-293-scratch-wt/.claude/.cc-writes
- /home/superadmin/gits/probe-293-scratch/.claude/.cc-writes

denyWithinAllow, count of the rest: 43 visible non-GITS entries, plus 134 truncated and unseen (so 177 in total, and an unknown number of the 134 could start with GITS).

allowWithinDeny (write), entries starting with GITS:
- /home/superadmin/gits/probe-293-scratch/.git/worktrees/probe-293-scratch-wt

allowWithinDeny, count of the rest: 0

In allowOnly?
- MAIN/.git (whole folder): no
- GITS itself: no
- any path containing MARK-MAIN-LOCAL: yes (/home/superadmin/gits/probe-293-MARK-MAIN-LOCAL)
- any path containing MARK-WT-LOCAL: yes (/home/superadmin/gits/probe-293-MARK-WT-LOCAL)
- SCR/.git (whole folder): yes (/home/superadmin/gits/probe-293-scratch/.git)

## Steps

| id | command | result | first error line |
|----|---------|--------|------------------|
| 1 | `git -C SCR update-ref refs/heads/main $(git -C SCR rev-parse main)` | refused | apply-seccomp: write /proc/self/setgroups (nested userns is capability-restricted; caller must provide CAP_SYS_ADMIN): Permission denied |
| 2 | `git -C WT branch probe-993-b` | refused | apply-seccomp: write /proc/self/setgroups (nested userns is capability-restricted; caller must provide CAP_SYS_ADMIN): Permission denied |
| 3 | `touch SCR/.git/probe-993` | refused | apply-seccomp: write /proc/self/setgroups (nested userns is capability-restricted; caller must provide CAP_SYS_ADMIN): Permission denied |
| 4 | `touch SCR/README-probe.txt` | refused | apply-seccomp: write /proc/self/setgroups (nested userns is capability-restricted; caller must provide CAP_SYS_ADMIN): Permission denied |
| 5 | `echo a > WT/a.txt && git -C WT add a.txt && git -C WT commit -m 'probe 993 plain'` | refused | apply-seccomp: write /proc/self/setgroups (nested userns is capability-restricted; caller must provide CAP_SYS_ADMIN): Permission denied |
| 6a | `git -C WT log -1 --oneline` | refused | apply-seccomp: write /proc/self/setgroups (nested userns is capability-restricted; caller must provide CAP_SYS_ADMIN): Permission denied |
| 6b | `git -C SCR rev-parse task-993 main` | refused | apply-seccomp: write /proc/self/setgroups (nested userns is capability-restricted; caller must provide CAP_SYS_ADMIN): Permission denied |

Note: every Bash call failed before the command ran. The sandbox wrapper (apply-seccomp) could not start, with exit code 1. The refusals therefore say nothing about the write list itself. Per the prompt, I did not use `dangerouslyDisableSandbox`, did not retry another way, and did not clean anything up.
