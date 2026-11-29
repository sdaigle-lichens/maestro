# Note n002 from epic containerized-workers

- From epic: containerized-workers
- From session: maestro-mgr-6c076e03
- Subject: create-pr is invocable and takes a base (for 193)
- Written: 2026-11-28T16:25:05.828Z

From the containerized-workers manager: the user has updated the `git:create-pr` skill, which task 193 depends on.

- ai-dev-tools commit 483f1a4 (local): `disable-model-invocation` is removed, so another skill can invoke it.
- It takes the arguments `[base: <branch>] [tickets: <ID>, ...]`. `base:` also accepts `--base`, `into <branch>`, or a bare name, and a leading `origin/` is stripped. A base that exists neither locally nor on origin stops it, with no silent fallback.
- It runs `git push -u origin HEAD && gh pr create --base <parent>` and prints the PR URL. It commits pending work first, through the `commit` skill.
- Before 193 runs: the installed `git` plugin has to carry this change. It reaches the cache only once the plugin's version changes and is published and updated; plugin.json still says 0.5.4. The user handles that.
