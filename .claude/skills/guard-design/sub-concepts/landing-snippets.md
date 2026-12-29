# Landing gate and Code Mode snippets (`427`)

The landing gate (`landingStops`, `approval-guard.ts`) judges a Code Mode `REPL` snippet only when it starts a process. Before `427` it also read a `git commit` or `git merge` anywhere in the text the snippet held, so a script that only wrote a test file containing such text stopped the worker (tasks 346 and 424). Text passed as file content is data (rule 2).

## The rule

- **A snippet that `confinedReplRefusal` admits reports no landing stop**, even when the text it writes names a commit or merge. An admitted snippet runs only plain code, writes through `tools.Write` or `tools.Edit`, and runs literal read-only shell commands. Each inner tool call reaches the hooks by itself, where a literal commit is still caught.
- **Any other snippet is judged as before** (`landingInText` over the folded text).
- **The two checks share one allow-list.** `TOOL_NAMES`, `HELPER_CALLS`, `NAMESPACES`, `NEW_OK` and the read-only Bash templates in `repl-code.ts` decide both the strict REPL check and when the landing gate stays quiet. Never admit a name there that starts a process or runs a commit: the landing gate would stop seeing it. `landing-write-only-427.test.ts` (criterion 7) pins this. Changing the allow-list changes the landing gate too.
- **Still reported:** a real commit or merge alone, beside a `tools.Write`, or inside a template substitution of the content (the strict check refuses that snippet, so the gate judges it).
- **Still refused:** a write with the `fs` module. No hook sees that write, so the strict check's refusal stands.
- **Refusal text:** a refused snippet's landing refusal adds one line (`landingRefusalNote`, exported through `plugin-entries/maestro-epic.ts`, appended by `maestro-approval-guard.js` for REPL only). It says to save a file whose text contains the command with `tools.Write` or `tools.Edit` in a script that starts no process, and to test real commits in a test file run with the test command. It never suggests rewording the text. A shell command's refusal is unchanged.

## Accepted limits

1. **One script can write a test file that commits, then run it with the test command.** No guard reads what a file does. Two separate calls already allowed this; the snippet form adds no new power.
2. **Where the container's protections do not hold (or on a host), `replCannotBeJudged` still refuses some write-only scripts** as built at run time. That check is not changed by `427`. Code mode runs only in Docker workers (`234`), where the protections normally hold and the check is skipped.

## Which shapes pass the whole hook

Shapes (each a `tools.Write` to a `.test.ts` path, with the commit text as content, each also run with a literal `pnpm exec vitest run` after it): `quoted` (a string literal), `template` (a template literal), `stringRaw` (`String.raw` template), `joinedLines` (`[…].join("\n")`), `variable` (a `const` holding the text). Pinned in `landing-write-only-hook-427.test.ts`, which runs the real hook as a process for a Docker worker whose approvals are settled by a record.

Protections hold: the approvals folder refuses writes and the signing key is unreadable.

| Shape | Whole hook |
| --- | --- |
| `quoted`, `template`, `stringRaw`, `joinedLines`, `variable` | passes, with and without the vitest run |

Protections do not hold: the approvals folder stays writable (a Docker worker or a host session).

| Shape | Whole hook |
| --- | --- |
| `quoted`, `template`, `variable` | passes, with and without the vitest run |
| `stringRaw`, `joinedLines` | refused as built at run time (approval guard), with and without the vitest run |

Real commands, in both modes unless marked:

| Snippet | Refused by |
| --- | --- |
| commit alone, commit beside a `tools.Write`, merge alone, `fs` write | landing gate |
| commit inside a template substitution of the content | landing gate (protections hold); approval guard as built at run time (protections do not hold) |
| Bash `git commit` | landing gate |
| inner `tools.Bash` commit in a snippet with no process word | passes the REPL hook (pinned with protections holding); the Bash hook refuses it when it runs |
