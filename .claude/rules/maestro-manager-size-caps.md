---
paths:
  - "plugins/maestro/skills/maestro-manager/SKILL.md"
---

# maestro-manager SKILL.md size caps

`plugins/maestro/skills/maestro-manager/SKILL.md` may not grow. Two tests cap it against fixed base commits:

| Cap                      | Test                                                                                                | Base                             |
| ------------------------ | --------------------------------------------------------------------------------------------------- | -------------------------------- |
| characters (JS `length`) | `apps/maestro/test/core/launch-failed-355.test.ts`, "SKILL.md is no longer than at the base commit" | `BASE_SKILL_COMMIT` in that file |
| words (`split(/\s+/)`)   | `apps/maestro/test/core/containerized-merge-wording-189.test.ts`, "word count does not go up"       | `8bd30a42`                       |

Check the headroom before you edit. From the repository root, this prints both (characters, then words):

```
node -e 'const fs=require("fs"),f="plugins/maestro/skills/maestro-manager/SKILL.md",t=fs.readFileSync("apps/maestro/test/core/launch-failed-355.test.ts","utf8"),b=t.match(/BASE_SKILL_COMMIT = "(\w+)"/)[1],g=c=>require("child_process").execSync("git show "+c+":"+f).toString(),w=s=>s.split(/\s+/).filter(Boolean).length,n=fs.readFileSync(f,"utf8");console.log("chars headroom",g(b).length-n.length,"words headroom",w(g("8bd30a42"))-w(n))'
```

After the edit, run both tests by name (cheap: the filter skips the other tests' setup):

```
pnpm --filter maestro exec vitest run --project unit test/core/launch-failed-355.test.ts test/core/containerized-merge-wording-189.test.ts -t "no longer than at the base commit|word count does not go up"
```

A failure names the cap, the current size and the headroom. An addition with too little headroom moves an edge case, or a host-only or Docker-only passage, to the skill's `references/` with a pointer left behind (as `374` did), keeping every rule. Never move a base commit without the user's agreement. More: `.claude/skills/updating-maestro/`, "The maestro-manager SKILL.md size caps".
