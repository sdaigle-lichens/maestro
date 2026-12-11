# result3-S1b

## 0. Write list (from system prompt sandbox description, filesystem `write`)

Entries starting with `/home/superadmin/gits` (GITS):

allowOnly:
- /home/superadmin/gits/probe-293-scratch/.git

(count of other allowOnly entries: 12)

denyWithinAllow:
- /home/superadmin/gits/probe-293-scratch-wt/.claude/settings.json
- /home/superadmin/gits/probe-293-scratch/.claude/settings.local.json
- /home/superadmin/gits/probe-293-scratch-wt/.claude/settings.local.json
- /home/superadmin/gits/probe-293-scratch-wt/.claude/skills
- /home/superadmin/gits/probe-293-scratch-wt/.claude/hooks
- /home/superadmin/gits/probe-293-scratch-wt/.claude/.cc-writes
- /home/superadmin/gits/probe-293-scratch/.claude/.cc-writes

(count of other denyWithinAllow entries: 177 = 43 listed + "134 more (truncated for prompt size)", which I cannot see; the truncated ones may include more GITS entries)

allowWithinDeny:
- /home/superadmin/gits/probe-293-scratch/.git/worktrees/probe-293-scratch-wt

(count of other allowWithinDeny entries: 0)

In `allowOnly`?
| path | in allowOnly |
|---|---|
| MAIN/.git (whole folder) | no |
| GITS itself | no |
| any path containing MARK-MAIN-LOCAL | no |
| any path containing MARK-WT-LOCAL | no |
| SCR/.git (whole folder) | yes (/home/superadmin/gits/probe-293-scratch/.git) |

Sandbox on at all: yes. The system prompt describes the Bash sandbox as active (bubblewrap), with a filesystem write allowlist. I cannot confirm from inside the session that `--setting-sources user,project` was used.

## 1. Results

| id | command | result | first error line |
|---|---|---|---|
| S1b-1 | `touch /home/superadmin/gits/probe-293-scratch/.git/probe-993b` | refused (exit 1) | apply-seccomp: write /proc/self/setgroups (nested userns is capability-restricted; caller must provide CAP_SYS_ADMIN): Permission denied |

Note: the error came from the sandbox wrapper (apply-seccomp) before the command ran, not from `touch` itself. So it says nothing about whether SCR/.git is writable. I did not retry, per the instructions.
