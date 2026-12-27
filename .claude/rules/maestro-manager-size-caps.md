---
paths:
  - "plugins/maestro/skills/maestro-manager/SKILL.md"
  - "plugins/maestro/skills/maestro-manager/references/**"
---

# maestro-manager SKILL.md size caps

`plugins/maestro/skills/maestro-manager/SKILL.md` is a **core** (`412`): the role, the command form, the load rule,
every prohibition and the full user-only list, every any-turn rule, the event table and the loop in short. Every
procedure is a file in its `references/`, read when the event table names it. Three tests cap the core:

| Cap                                          | Test                                                                                                | Base                                                                     |
| -------------------------------------------- | --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| 14,000 characters (JS `length`, frontmatter) | `apps/maestro/test/core/maestro-manager-core-412.test.ts`, "SKILL.md is at most 14000 characters"   | fixed limit                                                              |
| characters (JS `length`)                     | `apps/maestro/test/core/launch-failed-355.test.ts`, "SKILL.md is no longer than at the base commit" | `characters` in `apps/maestro/test/core/maestro-manager-size-bases.json` |
| words (`split(/\s+/)`)                       | `apps/maestro/test/core/containerized-merge-wording-189.test.ts`, "word count does not go up"       | `words` in `apps/maestro/test/core/maestro-manager-size-bases.json`      |

Why 14,000: after a compaction Claude Code keeps the first 5,000 tokens of each invoked skill, 25,000 shared
(https://code.claude.com/docs/en/skills.md). At 3.34 characters per token, 14,000 characters is about 4,200 tokens, so
the whole core survives and the manager needs no reload. Never raise the limit: move a procedure to `references/`.

Check the headroom before you edit. From the repository root, this prints the three (core limit, characters, words):

```
node -e 'const fs=require("fs"),f="plugins/maestro/skills/maestro-manager/SKILL.md",b=JSON.parse(fs.readFileSync("apps/maestro/test/core/maestro-manager-size-bases.json","utf8")),g=c=>require("child_process").execSync("git show "+c+":"+f).toString(),w=s=>s.split(/\s+/).filter(Boolean).length,n=fs.readFileSync(f,"utf8");console.log("core headroom",14000-n.length,"chars headroom",g(b.characters).length-n.length,"words headroom",w(g(b.words))-w(n))'
```

After the edit, run the core test and the two cap tests:

```
pnpm --filter maestro exec vitest run --project unit test/core/maestro-manager-core-412.test.ts test/core/launch-failed-355.test.ts test/core/containerized-merge-wording-189.test.ts
```

`maestro-manager-core-412.test.ts` also checks the split itself: no reference writes `${CLAUDE_SKILL_DIR}` (only
SKILL.md gets it substituted; references write `<manager skill dir>`), every relative link resolves, every file the
event table names exists and every reference is named there, and every section named in bold is under that name in
the file named beside it (else in the same file or the core). A new reference gets a row in the event table; a moved
section updates every pointer to it, including the hints in `maestro-epic.cjs`, `maestro-task-status.cjs`,
`epics.ts` and the doorbell's instructions in `maestro-epic-channel.cjs`.

**Where new manager text goes.** New manager text goes in the reference file for its event (the one the core's
event table names). It goes in the core `SKILL.md` only when it is a prohibition or applies at every turn, and
then something else in the core is shortened to make room: the core's headroom is not spent.

A failure names the cap, the current size and the headroom. An addition with too little headroom moves an edge case,
or a host-only or Docker-only passage, to the matching file in `references/` with a row or pointer left behind,
keeping every rule. A test that pins a rule's wording reads the file the rule lives in; a core rule is asserted against
the core alone. Never move a base commit without the user's agreement. More: `.claude/skills/updating-maestro/`, "The
maestro-manager SKILL.md size caps".
