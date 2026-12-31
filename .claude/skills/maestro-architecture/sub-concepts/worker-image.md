# Docker worker image: secrets, guardrails, the project's own tools

Docker workers only; host sessions are unchanged. Mounts, plugins, services and prune: `workers-and-landing`'s `sub-concepts/container.md`.

## Secret files (`233`)

The host's protections do not reach the image (user-level guardrails hook, sandbox read deny), and the repository, a project's `.env` included, is mounted. Two layers:

- **Managed-settings deny rules** (`managedSettingsJson()`, `secretFileDenyRules()` in `core/worker-runtime.ts`): `Read(...)` and `Edit(...)` for `SECRET_FILE_PATTERNS` (`.env`, the common `.env.<name>` names, `.credentials.json`, `*.pem`, `id_rsa*`, `.npmrc`). Per Claude Code's docs a `Read` deny covers Grep and Glob on a best-effort basis, and blocks Edit and Write on the path. Not verified against a live worker.
- **`maestro-secret-guard.js`**, for file tools and for shell commands that name a secret file, which the rules do not judge. `.env*.example`, `.sample`, `.template`, `.dist` are allowed. The name check (`274`) also sees a name as a brace-list item (after `{` or `,`, before `,` or `}`), glued to a short option (`-F<name>`), and directly after `@` (`curl -d @<name>`). A command that only loads the file itself (a test runner, dotenv) is not refused.

**Stored text is skipped (`240`).** The hook blanks text that is only stored before it looks for names. The text must be unable to expand (no `$`, no backtick) and be the quoted value of a message flag, or a quoted heredoc on stdin of a covered command:

- `git commit|tag|merge|stash|notes` `-m`/`--message`; `gh`/`glab` `--title|--body|--notes|--description` and `-t|-b|-n|-d`; `maestro-epic.cjs note --subject`;
- a `<<'EOF'` heredoc alone on its line feeding `maestro-epic.cjs report|note --file -`, `git commit -F -`, or a `gh`/`glab` `--body-file -`/`-F -`.

Still checked: `echo` and `printf` (they redirect or pipe), text with `$` or a backtick, a piped or unquoted heredoc, every other command, and anything the parse is unsure of. Only the stored text is blanked: `git commit -m ok && cat <file>` is still refused. A word the shell could read as `--` (quoted, escaped or split) stops the blanking for the rest of that command.

**Limits, by design:**

- Refused though harmless (fail closed): a loader argument or env assignment naming the file (`node --env-file=.env`, `DOTENV_CONFIG_PATH=.env`), and a secret name in text that can run or be written (`echo`, `git grep`).
- Not caught: a name built at run time or by the shell's own parsing (`.e""nv`, a backslash or backslash-newline inside the word, brace expansion), a glob such as `cat .env*`, `.envrc`, Grep. Prompt injection stays a known risk.

## Worker secrets (`285`)

Host credentials reach a worker only through `worker_env_file` (`docker run --env-file`) or `worker_credentials` (a folder mounted read-only at `/run/maestro-credentials`, with `MAESTRO_CREDENTIALS_DIR` and optional NAME → file variables). `checkWorkerSecrets` reads both at every launch and resume. Only the agent's run container gets them, never prepare or install, and they are never image inputs.

Managed settings always deny `Read`/`Edit` on that folder, so the tag never depends on the setting. The secret guard also refuses a file tool aimed at it and any Bash/Monitor/REPL command naming the path or `MAESTRO_CREDENTIALS_DIR`; the worker is told to use the mapped variable.

Launch refusals (each ends "the worker was not started", never a value):

- a relative path, or one inside the repository or a task worktree;
- an env file that is missing, non-regular, unreadable or over 1 MiB; a folder that is missing or not a directory;
- a bad variable or file name, a name set by both routes, or a reserved name (`ANTHROPIC_*`, `CLAUDE_*`, `HOME`, `PATH`, `NODE_PATH`, every name the launcher's argument builders set and their families `MAESTRO_*`, `GIT_*`, `npm_*`, `pnpm_*`, CI exact);
- an env-file line that is an `export ` line, a quoted value, has no `=`, or has a bad name (reported by line number).

## What a worker skips from claude-tools' guardrails (`272`)

`setup-claude-guardrails` installs a rule (`.claude/rules/guardrails.md`) and a PreToolUse hook (`.claude/hooks/guardrails.mjs`), both written for a sandboxed host session. In a container they only cost context, hand-offs and blocked calls.

- **The rules:** `managedSettingsJson()` adds `claudeMdExcludes` for `**/.claude/rules/guardrails.md` (`GUARDRAILS_RULE_EXCLUDE`) and `**/.claude/rules/guardrails-worktree-install.md` (`GUARDRAILS_WORKTREE_INSTALL_RULE_EXCLUDE`), in the managed settings and the launch's `--settings` override alike (`406`). Not verified in a live container. Every deny rule and the secret guard stay.
- **The hook:** `workerRunArgs()` passes `-e CLAUDE_GUARDRAILS=off`, honoured by `guardrails.mjs` from claude-tools 0.11.4. A project's hook is a COPY, so an older copy ignores the variable until `setup-claude-guardrails` refreshes it. A hook registered in `settings.local.json` is already dropped by the container copy (`186`); the switch matters for one in the shared `settings.json`.

## Image tag

`imageTagInputs()` hashes the plugin versions, layout, toolchain and `managedSettings` (a 16-character sha256 of `managedSettingsJson()`). A changed deny rule or a plugin bump makes a new image at the next build. An image whose tag is unchanged is reused and keeps the settings it was built with.

## The project's own tools: `worker_image`

`parseWorkerImage()` validates the setting and `gatherImageSpec` throws on a bad value; `dockerfileFor` re-checks. Each key joins `toolchain` in the tag inputs only when set, so a project with none keeps its image, and the launcher names a changed input.

- **`apt`, `rust` (`262`)**, e.g. `{ "apt": ["jq"], "rust": "1.80.0" }`: plain Debian names; an exact x.y.z version, installed system-wide with rustup (adds `curl`, `gcc`, `libc6-dev`).
- **`node` (`273`)**: extra majors as digit strings (`["20", "24"]`; the default 22 is refused as redundant), copied from `node:<major>-trixie-slim` to `/opt/node/<major>/`. PATH never changes: call `/opt/node/20/bin/node`. A major resolves to its newest release at build time.
- **Base image**: `node:22-trixie-slim`, for git 2.47 (`git worktree add --orphan` needs 2.42+; bookworm ships 2.39 with no backport).
- **The Docker socket is never mounted.** Host-only steps are handed over as exact host commands.
- **No setting for the base image (`286`).** Every layer assumes Debian trixie with apt, node 22 and npm at `/usr/local` and a root build user, and a republished base would not change the tag. Use the fragment.

### Dockerfile fragment (`286`, `worker_image.dockerfile`)

A committed, reviewed project file that runs only inside the image build, as root, before maestro creates the worker user. The path is repo-relative and read from the **host's main checkout** at build and launch (`readDockerfileFragment`). An absolute path, `~`, a `..` segment, an `isExcludedPath` name, and a missing or unreadable file are refused. It is emitted after the test-browser layer and before the user creation, so the user, managed settings, herdr and plugin copies and the final `USER` still follow. Tag input: `dockerfile: "<path> sha256:<16 hex>"`, only when set.

`checkDockerfileFragment(text, rel)` is the one checker (`fragmentLines` runs it again). It joins backslash-continued lines the way buildkit does (`buildkitLines`), drops comments and blanks, then applies these rules. Every refusal names the setting, file and line.

| Instruction | Rule |
| --- | --- |
| RUN, ENV, ARG, `COPY --from=<image>` | The only ones accepted. RUN and ARG must have arguments. |
| Any other word | Refused: FROM (a new stage discards maestro's image), USER, ENTRYPOINT, CMD, WORKDIR, SHELL, ONBUILD, unknown words. |
| ADD, COPY without `--from` | Refused. The build context holds only maestro's own files. |
| Heredoc | Refused: any word with two `<`. A run of exactly three (`<<<`) is set aside. |
| ENV | Plain identifier name. Reserved names refused: HOME, NODE_PATH, `CLAUDE_*`, `ANTHROPIC_*`, `npm_config_*` and `pnpm_config_*` (any case, `457`), `COREPACK_*`. PATH only as a plain prepend (`isPathPrepend`, optionally in double quotes). |
| Leftover `\` | A continuation open at end of file is refused: it would swallow maestro's next line. A whole-fragment re-read checks the emitted lines read back unchanged. |

**COPY rule (exact):** the leading words starting with `--` are the flags. Each must be plain (`--name` or `--name=value`, no quote, backslash or whitespace) and a bare `--` is refused. Exactly one of them is a `--from` flag, counted in any case, and it must be lowercase `--from=<non-empty value>`. Reason: buildkit flag names are case-sensitive, and an empty From reads the COPY from the build context. Sources and destination are unrestricted.

**Deliberate over-refusals**, because a per-line check cannot model buildkit's lexer: a quoted `$PATH`; whitespace other than space or tab (`ODD_SPACE`); a lone CR; any word with two `<`, even quoted or inside ENV or ARG; quoted or backslashed COPY flags. Do not "fix" these by porting the lexer: `guard-design`'s bypass table, row 8.

**Pin versions.** A fragment that downloads an unpinned "latest" does not change the tag, so workers keep the old binary.
