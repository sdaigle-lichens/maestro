import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

import { ROOT } from "../helpers/git-repo-424";

// Task 439: the affected-tests run counts when it is complete and passing on the tree under review, whoever ran
// it; the just-commands rule and the review checklist agree on that; the test agents (published and this repo's
// copy) name an unproven new test in one reply line; no file under plugins/ names the recipe.

const read = (rel: string): string => fs.readFileSync(path.join(ROOT, rel), "utf8");

const NEW_TEST_LINE =
  "If new tests were not shown to fail on the old code (new tests only, not existing tests adapted to a new rule), the reply says so in one line under `not run or failed:`, with their count and the reason; the detail stays in the payload's `negative_control`. This asks for no extra run.";

const RULE = ".claude/rules/use-just-commands.md";
const CHECKLIST = ".claude/skills/maestro-review-checklist/SKILL.md";

describe("439: the test agents say an unproven new test in one reply line", () => {
  it.each(["plugins/maestro/agents/test.md", ".claude/agents/test.md"])("%s carries the line verbatim", (rel) => {
    const text = read(rel);
    expect(text.split(NEW_TEST_LINE).length - 1).toBe(1);
  });

  it.each(["plugins/maestro/agents/test.md", ".claude/agents/test.md"])(
    "%s: the line asks for no extra run and names no command or tool",
    (rel) => {
      const line =
        read(rel)
          .split("\n")
          .find((l) => l.startsWith("If new tests were not shown")) ?? "";
      expect(line).toBe(NEW_TEST_LINE);
      expect(line).not.toMatch(/\bjust\b|pnpm|vitest|affected-tests|\bnpm\b/);
    }
  );

  it.each(["plugins/maestro/agents/test.md", ".claude/agents/test.md"])(
    "%s keeps the failing-test-first sentence that names the base commit",
    (rel) => {
      expect(read(rel)).toMatch(
        /show that (your|the) new tests fail on the old code \(the base commit, in a scratch checkout\)/
      );
    }
  );
});

describe("439: the just-commands rule and checklist item 5 agree on which affected-tests run counts", () => {
  it("the rule: a complete, passing run on the tree under review counts whoever ran it, and is not repeated", () => {
    expect(read(RULE)).toContain(
      "A complete, passing run on the tree under review counts, whoever ran it, and is not repeated"
    );
  });

  it("the rule: a failed, INCOMPLETE or older run never counts", () => {
    expect(read(RULE)).toContain("a failed, `INCOMPLETE` or older one never counts");
  });

  it("the rule names the tree as commit plus a write-tree id covering untracked files, and the main session's run when the code changed", () => {
    const rule = read(RULE);
    expect(rule).toContain("the `git write-tree` id of a copied index after `git add -A`, untracked files included");
    expect(rule).not.toContain("git stash create");
    expect(rule).toContain("the main session runs it once on the final code before the review");
  });

  it("checklist item 5: a complete, passing run on the tree under review counts, whoever ran it, and is not rerun", () => {
    const item =
      read(CHECKLIST)
        .split("\n")
        .find((l) => l.startsWith("5. **The affected tests ran.**")) ?? "";
    expect(item).toContain(
      "A complete, passing `just affected-tests` run on the tree under review counts, whoever ran it"
    );
    expect(item).toContain("rerun neither those tests nor the full suite");
    expect(item).toContain(
      "commit plus the `git write-tree` id of a copied index after `git add -A`, untracked files included"
    );
    expect(item).not.toContain("git stash create");
  });

  it("checklist item 5: a failed, INCOMPLETE or older run never counts, and with none the reviewer runs what it can", () => {
    const item =
      read(CHECKLIST)
        .split("\n")
        .find((l) => l.startsWith("5. **The affected tests ran.**")) ?? "";
    expect(item).toContain("A failed, `INCOMPLETE` or older run never counts");
    expect(item).toContain("with no run that counts, run what you can, as before");
  });
});

describe("439: the recipe stays out of plugins/ and the orchestrator template", () => {
  it("no file under plugins/ names affected-tests, but for the guard's own bundles", () => {
    const hits: string[] = [];
    const walk = (dir: string): void => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (entry.isFile() && /affected-tests/.test(fs.readFileSync(full, "utf8")))
          hits.push(path.relative(ROOT, full));
      }
    };
    walk(path.join(ROOT, "plugins"));
    // `457`: the confined-agent guard admits the recipe by its conventional name, so the two bundles generated
    // from `repl-code.ts` carry it. No published text, and no other script, does.
    const lib = path.join("plugins", "maestro", "scripts", "lib");
    expect(hits.sort()).toEqual([path.join(lib, "maestro-epic.cjs"), path.join(lib, "maestro-session.cjs")]);
  });

  it("the orchestrator template does not name the recipe", () => {
    expect(read("plugins/maestro/templates/maestro/SKILL.md")).not.toContain("affected-tests");
  });
});
