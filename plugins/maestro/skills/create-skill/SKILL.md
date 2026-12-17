---
name: create-skill
description: "Authors a Claude Code skill: finishes one the Maestro app scaffolded, or creates one in a marketplace plugin or the project's .claude/skills/. Use when the user asks to add or create a skill, write a SKILL.md, or scaffold a skill in a marketplace."
---

# Create Skill

Author a skill: the `SKILL.md` a session loads when its `description` matches what the user is
doing. The file may already exist with only its body missing, or not exist at all — work out which
before writing anything.

## Which entry you are on

| Signal | Entry | What it means |
| --- | --- | --- |
| A `Context from the Maestro app` block naming the `create-skill` form, with an artifact path and a writable directory | **App — session pane** | The file exists with approved frontmatter. The user is present and can answer a question or allow a write. |
| Instructions saying the scaffold has already written a path, and no way to ask anything (no `AskUserQuestion`, no `Skill` follow-up from a person) | **App — headless run** | The file exists. Nobody is there. Whatever you cannot decide, say in your reply instead of asking. |
| Neither — a user asked for a skill in conversation | **Terminal** | Nothing exists. Gather what is missing, then create it. |

The cheap test: **were you handed a path to a file already on disk?** Then you are on an app entry —
read it first. If not, you are in a conversation and the directory, name and frontmatter are all
still to be decided.

Anything passed with the invocation is the user's intention, and is the only thing here that speaks
for them: $ARGUMENTS
(If that reads as an empty or literal placeholder, nothing was passed — do not treat it as content.)

## The app entries — finish what the scaffold wrote

The deterministic scaffold ran on form submit, before any model. It wrote the directory and the
frontmatter; its `description:` is the exact string the form's live preview showed and the user
approved.

1. **Read the file first.** The seed quotes its frontmatter, but the path is the ground truth.
2. **Do not re-ask for the name, the description or the triggers.** The form captured them and
   the user approved them on screen.
3. **Do not rewrite the frontmatter, and do not move or recreate the file.** A "better"
   `description:` is a string the user never saw, and since it decides when the skill loads, a
   silent edit changes when it fires.
4. **Write the body in place** — replace the placeholder comment, leave no placeholder text behind.
   How: §Writing a body worth loading.
5. **No filesystem settings are loaded, so no `CLAUDE.md` reached you automatically.** If the
   project's conventions matter to this skill, `Read` them yourself rather than assuming them.
6. **You have no shell and no subagents.** `Bash` is not offered on either app entry: write any
   needed command down for the user instead of running it.

### What you may write, and what happens if you reach further

- **Session pane.** The artifact's own directory is writable without interrupting anyone — a
  `references/` file or `scripts/` helper beside the `SKILL.md` needs no permission. A write
  anywhere else is **not forbidden**: it pauses and asks the user, who can allow it. If the work
  genuinely needs a file elsewhere, attempt the write and let them answer; do not talk yourself out
  of the tool call or route around a boundary that is really a question.
- **Session pane, reads.** Reading outside the project and the local marketplaces prompts the same
  way, and the user can open the file or its directory for the session — so for *"write it like the
  one in my global skills folder"*, name the path and attempt the read. Never **assume** it
  succeeded: if refused, say so and work from what you were given, not a file you never saw.
- **Headless run.** You may write only the paths the confirmation listed — not even elsewhere under
  your own working directory. A write outside them is refused, with no one to appeal to. Finish the
  file you were asked to finish and put anything else in your reply.

## The terminal entry — create one from nothing

No form ran: everything the app would have captured is missing, and must be gathered, not guessed.

1. **Decide where it lives** — a marketplace plugin (`<marketplace>/plugins/<plugin>/skills/<name>/SKILL.md`)
   or the project itself (`<project>/.claude/skills/<name>/SKILL.md`). A project skill is picked up by
   any session in that project; a marketplace skill is distributed. Never write into a repository's
   root `skills/` folder if CI generates one — check first.
2. **Gather the name, the idea and the triggers** — see §Asking rather than guessing.
3. **Build the `description`** — one line: what the skill is, then when to load it.
   `<first sentence of the idea> Use when <triggers, joined with commas and "or" before the last>.` Keep it under about 140 characters; a description that never says *when* is a skill that
   never fires.
4. **Write the file** — frontmatter, then the body from §Writing a body worth loading.
5. **Say what to do next**, including the marketplace refresh below, and offer any commands rather
   than running them if the user has not asked you to.

```markdown
---
name: <kebab-case-name>
description: "<what it does.> Use when <trigger>, <trigger>, or <trigger>."
---

# <Title Case Name>

<body>
```

## Asking rather than guessing

When a real decision is open, put it to the user with `AskUserQuestion` rather than picking quietly
and mentioning it afterwards.

- Give every option a `label`, a `description` that says what choosing it means, and — where the
  choice is about **shape** — a `preview` holding a few lines of the thing itself. Two skeletons
  side by side settle at a glance what a paragraph does not.
- Set `multiSelect` to what you actually mean. "Which of these does it need" is multi; "how should
  it be structured" is not.
- **A question needs at least two labelled options.** A yes/no becomes two options, or just
  ask in prose. A malformed question is refused, not guessed at.
- **Do not ask what the form already answered** (app entries) and do not ask what one `Read` would
  tell you. Ask about intent, never about facts.

Worth asking, for a skill: how much structure the body should carry (a step-by-step workflow, a
reference table, a decision tree, or a short set of rules); whether it needs `references/` or
`scripts/` beside it; and — on the terminal entry — where it should live and what should make it
fire. Everything else is usually yours to decide and say.

## Writing a body worth loading

A skill loads into a busy session and earns its place by holding what the model would otherwise
have to work out: write as the expert who has already made the mistakes, not a summary of the
guessable.

- **Open with what this is and when it applies.** One or two sentences, no background first.
- **Then the workflow, in the order it is done.** Numbered steps, each with the concrete command,
  path or snippet it needs. "Configure the environment" is not a step; the two lines that configure
  it are.
- **Put the traps where they bite, not in a section at the end.** Each goes beside the step
  that causes it, said plainly: what happens, and what to do instead.
- **Use a table when there are more than about three parallel cases** — options, flags, file kinds,
  decision branches. Prose loses detail there.
- **Show, then explain.** A minimal, runnable snippet beats a description of one; keep examples to
  the smallest thing that actually works.
- **State what the skill will not do**, if that boundary is not obvious. It keeps the model out of
  work the user did not ask for.
- **Leave nothing to fill in.** No `TODO`, no `<describe here>`, no placeholder headings. If a
  section cannot be written without a fact you do not have, ask for the fact (§Asking rather than
  guessing) or drop the section.

Optional subdirectories, and only if they earn it: `scripts/` for executable helpers, `references/`
for long-form docs or templates the body links to, `assets/` for static files. One file beats four.

If a hook belongs with it — something that must run before or after a tool call — put it in the
**plugin**, never in the user's settings, so it is distributed with everything else.

## Reference docs, if you can reach them

`docs/skills.md`, `docs/plugins.md` and `docs/hooks.md` in this repository (relative to this skill:
`${CLAUDE_SKILL_DIR}/../../../../docs/`) cover the skill format, the plugin layout and the hook
lifecycle. On an app entry they may be unreadable — attempt the read if
needed, and carry on from this file if refused; nothing here depends on them.

## Report

Say what is now on disk and what is left for the user:

- The path of the `SKILL.md`, and anything else you wrote beside it.
- For a marketplace skill: it becomes visible to other projects after `claude plugin marketplace
  update` — and, if the marketplace was already installed, only once the plugin's `version` in
  `plugin.json` changes, since the cache is keyed by it. Offer those; do not run them unasked.
- For a project skill: nothing to do — sessions in that project pick it up.
- Anything you could not do, and anything a refused write or read stopped you from checking.
