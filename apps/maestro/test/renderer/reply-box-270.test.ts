// `270`: the reply box's pure state (renderer/src/utils/reply-box.ts): the per-manager draft store and the
// completion options built from `managers.completions(key)`. Drafts are module memory, so each test uses its own keys.

import { describe, expect, it } from "vitest";

import {
  clearDraft,
  COMPLETION_LIMIT,
  completionOptions,
  readDraft,
  saveDraft,
} from "../../src/renderer/src/utils/reply-box";
import { activeTrigger } from "../../src/renderer/src/utils/reply-tokens";
import type { ManagerCompletions } from "../../src/shared/ipc";

const completions: ManagerCompletions = {
  slash: [
    { name: "maestro", description: "run a workflow", source: "project", kind: "skill" },
    { name: "plan", description: "plan it", source: "user", kind: "command" },
  ],
  agents: [
    { name: "reviewer", description: "reviews", source: "project", kind: "agent" },
    { name: "backend", description: "builds", source: "project", kind: "agent" },
  ],
  files: ["src/a.ts", "my notes.md", "src/reviewer.ts"],
  filesTruncated: false,
};

const slash = (query: string) => activeTrigger(`/${query}`, query.length + 1);
const at = (query: string) => activeTrigger(`@${query}`, query.length + 1);

describe("draft store", () => {
  it("answers an empty string for a manager with no draft", () => {
    expect(readDraft("draft-unknown#epic")).toBe("");
  });

  it("keeps a draft per manager key, independent of the other key", () => {
    saveDraft("draft-a#epic", "first reply");
    saveDraft("draft-b#epic", "second reply");
    expect(readDraft("draft-a#epic")).toBe("first reply");
    expect(readDraft("draft-b#epic")).toBe("second reply");
    clearDraft("draft-b#epic");
    expect(readDraft("draft-b#epic")).toBe("");
    expect(readDraft("draft-a#epic")).toBe("first reply");
  });

  it("forgets the draft when the text is blank or only whitespace", () => {
    saveDraft("draft-c#epic", "keep me");
    saveDraft("draft-c#epic", "   \n\t ");
    expect(readDraft("draft-c#epic")).toBe("");
  });

  it("clears a draft after a send, and clearing an empty key is harmless", () => {
    saveDraft("draft-d#epic", "sent");
    clearDraft("draft-d#epic");
    expect(readDraft("draft-d#epic")).toBe("");
    expect(() => clearDraft("draft-never#epic")).not.toThrow();
  });
});

describe("completionOptions", () => {
  it("answers [] without a trigger or without completions", () => {
    expect(completionOptions(null, completions)).toEqual([]);
    expect(completionOptions(slash(""), null)).toEqual([]);
    expect(completionOptions(at("rev"), null)).toEqual([]);
  });

  it("lists skills and commands for /, as /name tokens with their kind and source", () => {
    const options = completionOptions(slash(""), completions);
    expect(options.map((o) => [o.token, o.kind, o.source, o.description])).toEqual([
      ["/maestro", "skill", "project", "run a workflow"],
      ["/plan", "command", "user", "plan it"],
    ]);
    expect(options[0].label).toBe("maestro");
  });

  it("filters / by the typed name and answers [] when nothing matches", () => {
    expect(completionOptions(slash("pl"), completions).map((o) => o.token)).toEqual(["/plan"]);
    expect(completionOptions(slash("zzz"), completions)).toEqual([]);
  });

  it("lists agents before files for @, and files as plain or quoted file tokens", () => {
    const options = completionOptions(at(""), completions);
    expect(options.map((o) => o.token)).toEqual([
      "@agent-reviewer",
      "@agent-backend",
      "@src/a.ts",
      '@"my notes.md"',
      "@src/reviewer.ts",
    ]);
    expect(options.slice(0, 2).every((o) => o.kind === "agent" && o.source === "project")).toBe(true);
    expect(options.slice(2).every((o) => o.kind === "file" && o.source === "" && o.description === "")).toBe(true);
  });

  it("matches @ by prefix for agents and by path segment for files", () => {
    expect(completionOptions(at("rev"), completions).map((o) => o.token)).toEqual([
      "@agent-reviewer",
      "@src/reviewer.ts",
    ]);
  });

  it("still matches an agent when the agent- prefix is typed", () => {
    expect(completionOptions(at("agent-rev"), completions).map((o) => o.token)).toEqual(["@agent-reviewer"]);
    expect(completionOptions(at("agent-rev"), completions)[0].label).toBe("reviewer");
  });

  it("gives agents the limit first, so a full agent list leaves no files", () => {
    expect(completionOptions(at(""), completions, 2).map((o) => o.token)).toEqual([
      "@agent-reviewer",
      "@agent-backend",
    ]);
    expect(completionOptions(at(""), completions, 3).map((o) => o.token)).toEqual([
      "@agent-reviewer",
      "@agent-backend",
      "@src/a.ts",
    ]);
  });

  it("caps the list at COMPLETION_LIMIT by default", () => {
    const many: ManagerCompletions = {
      ...completions,
      files: Array.from({ length: COMPLETION_LIMIT + 10 }, (_, i) => `f${i}.ts`),
    };
    expect(completionOptions(at(""), many)).toHaveLength(COMPLETION_LIMIT);
  });

  it("lists a name once when the completion list repeats it", () => {
    const dup: ManagerCompletions = {
      ...completions,
      slash: [completions.slash[0], { ...completions.slash[0], source: "user" }],
    };
    expect(completionOptions(slash(""), dup).map((o) => o.token)).toEqual(["/maestro"]);
  });
});

describe("agent- token form, matching (270 round 3)", () => {
  const withFile: ManagerCompletions = {
    ...completions,
    agents: [...completions.agents, { name: "agent-x", description: "odd", source: "user", kind: "agent" }],
    files: ["agent-notes.md", "src/a.ts"],
  };

  it("lists every agent for the bare agent- prefix, and a file starting with agent- after them", () => {
    expect(completionOptions(at("agent-"), withFile).map((o) => o.token)).toEqual([
      "@agent-reviewer",
      "@agent-backend",
      "@agent-agent-x",
      "@agent-notes.md",
    ]);
  });

  it("matches an agent whose own name starts with agent- by the full typed token", () => {
    const hit = completionOptions(at("agent-agent-x"), withFile);
    expect(hit.map((o) => o.token)).toEqual(["@agent-agent-x"]);
    expect(hit[0].label).toBe("agent-x");
  });

  it("inserts the agent token and keeps the list order for a picked agent", () => {
    const option = completionOptions(at("rev"), completions)[0];
    expect(option.token).toBe("@agent-reviewer");
    expect(option.kind).toBe("agent");
  });
});
