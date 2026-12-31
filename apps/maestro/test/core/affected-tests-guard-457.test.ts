// `457` part 3: a confined agent (reviewer, refactor) may run the project's affected-tests recipe from a Code Mode
// snippet, in three forms only: no argument, --list, or --base with one plain revision. Everything near it stays
// refused. The rule itself, then the REAL installed channel-write guard hook for both agents. Nothing mocked.
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { confinedReplRefusal } from "../../src/core/repl-code.js";
import { installRuntime, findUpPluginRoot } from "../../src/core/install.js";
import { writeConfig } from "../../src/core/config.js";
import { defaultish } from "./fixtures/configs.js";
import { runScript } from "../helpers/run-script.js";
import { pinnedEnv } from "../helpers/env.js";

const PLUGIN_ROOT = findUpPluginRoot(path.dirname(fileURLToPath(import.meta.url)))!;
const snippet = (command: string) => `const r = await tools.Bash({ command: ${JSON.stringify(command)} }); log(r);`;

const ADMITTED = [
  "just affected-tests",
  "just affected-tests --list",
  "just affected-tests --base main",
  "just affected-tests --base origin/main",
  "just affected-tests --base 04f89028",
  "just affected-tests --base HEAD~2",
  "just affected-tests --base HEAD^",
  "just affected-tests --base v0.16.193",
];

const REFUSED: Record<string, string[]> = {
  "another recipe": ["just affected-tests-all", "just build", "just install-git-hooks", "just plugin-libs"],
  "another option or argument": [
    "just affected-tests --range main..HEAD",
    "just affected-tests --update",
    "just affected-tests --list --update",
    "just affected-tests --list --base main",
    "just affected-tests --base main --list",
    "just affected-tests --base=main",
    "just affected-tests --base",
    "just affected-tests --base main topic",
    "just affected-tests apps/maestro/test/core/parity.test.ts",
    "just affected-tests -- --list",
  ],
  "a justfile, a folder or a variable first": [
    "just --justfile /abs/justfile affected-tests",
    "just -f .claude/channels/task-457/reviewer/justfile affected-tests",
    "just --working-directory /abs affected-tests",
    "just -d /abs affected-tests",
    "just sub/affected-tests",
    "just FULL_OUTPUT=1 affected-tests",
    "just --set x y affected-tests",
  ],
  "a second recipe": [
    "just affected-tests test",
    "just test affected-tests",
    "just affected-tests affected-tests",
    "just affected-tests --list verify",
  ],
  "a revision range or an odd revision": [
    "just affected-tests --base main..HEAD",
    "just affected-tests --base main...HEAD",
    "just affected-tests --base HEAD^!",
    "just affected-tests --base HEAD^@",
    "just affected-tests --base HEAD^-1",
    "just affected-tests --base HEAD@{1}",
    "just affected-tests --base main:justfile",
    "just affected-tests --base ^main",
    "just affected-tests --base --list",
    "just affected-tests --base -x",
    "just affected-tests --base ''",
    "just affected-tests --base 'main HEAD'",
    "just affected-tests --base $REV",
    "just affected-tests --base $(git rev-parse HEAD)",
    "just affected-tests --base `git rev-parse HEAD`",
  ],
  "a chained command": [
    "just affected-tests && touch x",
    "just affected-tests; rm x",
    "just affected-tests || touch x",
    "just affected-tests | tee x",
    "just affected-tests & touch x",
    "just affected-tests\ntouch x",
  ],
  "a chain with a command admitted on its own": [
    "just affected-tests && just test",
    "just test && just affected-tests",
    "just affected-tests; just affected-tests",
    "just affected-tests || just lint",
    "just affected-tests & just test",
    "just affected-tests && git status",
    "git status; just affected-tests --list",
    "just affected-tests | tail -5",
    "just affected-tests --base main | cat",
    "just affected-tests\ngit status",
    "just 'affected-tests' | tail -5",
    "just affected-tests &",
    "just affected-tests;",
  ],
  "a redirection that writes no file": [
    "just affected-tests 2>&1",
    "just affected-tests --list 2>/dev/null",
    "just affected-tests > /dev/null",
    "just affected-tests &> /dev/null",
    "2>&1 just affected-tests",
  ],
  "a redirection": [
    "just affected-tests > out.txt",
    "just affected-tests >> out.txt",
    "just affected-tests 2> out.txt",
  ],
  "the same name through another runner": [
    "pnpm affected-tests",
    "pnpm run affected-tests",
    "pnpm --filter maestro affected-tests",
    "npm run affected-tests",
    "yarn affected-tests",
    "turbo run affected-tests",
    "pnpm exec turbo run affected-tests",
    "make affected-tests",
    "npx just affected-tests",
    "node_modules/.bin/just affected-tests",
    "bash -c 'just affected-tests'",
    "node scripts/affected-tests.mjs",
  ],
};
const REFUSED_ROWS = Object.entries(REFUSED).flatMap(([why, commands]) => commands.map((c) => [why, c] as const));

describe("the snippet rule (457)", () => {
  it.each(ADMITTED)("admits: %s", (command) => {
    expect(confinedReplRefusal(snippet(command))).toBeNull();
  });

  it.each(REFUSED_ROWS)("refuses %s: %s", (_why, command) => {
    expect(confinedReplRefusal(snippet(command))).not.toBeNull();
  });

  it("the recipes admitted before stay admitted, chained, piped and redirected as before", () => {
    for (const c of [
      "just test",
      "just verify",
      "just typecheck",
      "just test && just lint",
      "just test | tail -5",
      "just test 2>&1",
      "git status; just check",
      "grep -n affected-tests justfile | head -3",
    ])
      expect(confinedReplRefusal(snippet(c)), c).toBeNull();
  });
});

describe("the real channel-write guard hook (457)", () => {
  let tmp: string;
  let root: string;
  beforeAll(async () => {
    tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "affected-guard-457-")));
    root = path.join(tmp, "p");
    fs.mkdirSync(path.join(tmp, "home"), { recursive: true });
    fs.mkdirSync(root);
    writeConfig(root, defaultish);
    const db = (name: string) => path.join(tmp, name);
    await installRuntime(root, PLUGIN_ROOT, db("r.sqlite"), db("p.sqlite"), db("h.sqlite"));
  }, 60_000);
  afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

  function decision(agent: string, command: string): string {
    const r = runScript([path.join(root, ".claude", "scripts", "maestro-channel-write-guard.cjs")], {
      encoding: "utf8",
      env: pinnedEnv(path.join(tmp, "home"), { CLAUDE_PROJECT_DIR: root }),
      input: JSON.stringify({
        cwd: root,
        session_id: "sess-457-guard",
        hook_event_name: "PreToolUse",
        agent_type: agent,
        tool_name: "REPL",
        tool_input: { code: snippet(command) },
      }),
    });
    expect(r.status, r.stderr).toBe(0);
    return r.stdout.trim() ? JSON.parse(r.stdout).hookSpecificOutput.permissionDecision : "allow";
  }

  it.each(["reviewer", "refactor"])("%s: the three forms pass, a refused spelling of each kind is denied", (agent) => {
    for (const c of ["just affected-tests", "just affected-tests --list", "just affected-tests --base main"])
      expect(decision(agent, c), c).toBe("allow");
    for (const commands of Object.values(REFUSED)) expect(decision(agent, commands[0]!), commands[0]).toBe("deny");
  });
});
