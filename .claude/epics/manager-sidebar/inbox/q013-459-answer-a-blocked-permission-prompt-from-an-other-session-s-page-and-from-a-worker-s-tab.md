# Question q013: 459-answer-a-blocked-permission-prompt-from-an-other-session-s-page-and-from-a-worker-s-tab.md

- Task: 459-answer-a-blocked-permission-prompt-from-an-other-session-s-page-and-from-a-worker-s-tab.md
- Question file: .claude/maestro-tasks/notes/459-docker-send-keys-check.question.md
- Written: 2026-12-31T15:46:05.571Z
- From session: manager-sidebar-459

# 459: does `herdr pane send-keys` answer a Docker worker's permission prompt? (host check)

Task 459 gives a blocked worker's tab Allow once / Deny buttons. A host worker's keys go through `herdr agent send-keys`
(recorded in 450). A Docker worker's pane runs `docker exec`, so herdr may not see it as an agent; the app would press
its keys with `herdr pane send-keys <pane> <keys>` instead. That call is unverified, so Docker workers get a text-only
card: `DOCKER_PANE_KEYS_CHECKED = false` in `apps/maestro/src/core/manager-menu.ts`.

## Run on the host (herdr 0.9.5 or the version in use)

1. `herdr pane send-keys --help`: confirm the form `herdr pane send-keys <pane-id> <key>...` and that `esc` and `1`
   are accepted key names. Note the exact syntax if it differs.
2. Start a throwaway Docker worker (a scratch task) and make it ask a harmless permission prompt, e.g. a Bash `echo hi`
   outside its allow-list. Wait until `herdr pane list` shows its pane `blocked`.
3. `herdr pane send-keys <its pane id> 1`, then `echo $?`.
4. Make it ask a second harmless prompt; `herdr pane send-keys <its pane id> esc`, then `echo $?`.

## Pass

- Both calls exit 0 and print no herdr `error` JSON.
- Step 3: the prompt closes and the command runs, exactly as typing `1` in the pane would.
- Step 4: the prompt closes as denied, exactly as pressing Esc would.
- Nothing else is typed into the pane (no stray characters on the input line after).

## On a pass

Record the herdr and Claude Code versions and the date in `.claude/maestro-tasks/notes/permission-prompt-screen.md`,
then set `DOCKER_PANE_KEYS_CHECKED` to `true` (and the argv in `herdr-client.ts` `paneSendKeys` if step 1 showed
another syntax). Until then a Docker worker's card shows the text and "answer it in herdr".
