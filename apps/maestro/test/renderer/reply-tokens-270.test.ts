// `270`: the reply box's pure token helpers (renderer/src/utils/reply-tokens.ts): the trigger under the cursor,
// inserting a picked token, a dropped file's @path and the name filter.

import { describe, expect, it } from "vitest";

import {
  activeTrigger,
  agentToken,
  applyCompletion,
  dropToken,
  fileToken,
  insertToken,
  matchNames,
} from "../../src/renderer/src/utils/reply-tokens";

describe("cursor clamping", () => {
  it("clamps a cursor past the text end or before its start", () => {
    expect(activeTrigger("/ski", 99)).toEqual({ kind: "/", query: "ski", start: 0 });
    expect(activeTrigger("ask @rev", -3)).toBeNull();
    expect(insertToken("see", 99, "@a.ts")).toEqual({ text: "see @a.ts ", cursor: 10 });
    expect(insertToken("see", -5, "@a.ts")).toEqual({ text: "@a.ts see", cursor: 6 });
  });
});

describe("activeTrigger", () => {
  it("rejects a second @ inside one word", () => {
    expect(activeTrigger("@a@b", 4)).toBeNull();
    expect(activeTrigger("a@b@c", 5)).toBeNull();
  });

  it("finds a / word only at the start of the text", () => {
    expect(activeTrigger("/ski", 4)).toEqual({ kind: "/", query: "ski", start: 0 });
    expect(activeTrigger("/", 1)).toEqual({ kind: "/", query: "", start: 0 });
    expect(activeTrigger("see /usr", 8)).toBeNull();
  });

  it("finds an @ word at the start or after whitespace, not inside an e-mail", () => {
    expect(activeTrigger("ask @rev", 8)).toEqual({ kind: "@", query: "rev", start: 4 });
    expect(activeTrigger("line\n@src/a", 12)).toEqual({ kind: "@", query: "src/a", start: 5 });
    expect(activeTrigger("mail a@b", 8)).toBeNull();
    expect(activeTrigger("plain words", 5)).toBeNull();
    expect(activeTrigger("@x ", 3)).toBeNull();
  });
});

describe("agentToken", () => {
  it("prefixes the agent's name with agent-", () => {
    expect(agentToken("reviewer")).toBe("@agent-reviewer");
  });
});

describe("applyCompletion", () => {
  it("replaces the whole trigger word with the token and one space, cursor after it", () => {
    const t = activeTrigger("/ma", 3)!;
    expect(applyCompletion("/ma", 3, t, "/maestro")).toEqual({ text: "/maestro ", cursor: 9 });
  });

  it("replaces past the cursor and reuses an existing space", () => {
    const text = "ask @reXX now";
    const t = activeTrigger(text, 7)!;
    expect(applyCompletion(text, 7, t, "@reviewer")).toEqual({ text: "ask @reviewer now", cursor: 14 });
  });
});

describe("insertToken", () => {
  it("inserts as its own word", () => {
    expect(insertToken("", 0, "@a.ts")).toEqual({ text: "@a.ts ", cursor: 6 });
    expect(insertToken("see", 3, "@a.ts")).toEqual({ text: "see @a.ts ", cursor: 10 });
    expect(insertToken("see now", 4, "@a.ts")).toEqual({ text: "see @a.ts now", cursor: 10 });
  });
});

describe("dropToken", () => {
  it("is relative inside the manager's project and absolute outside it", () => {
    expect(dropToken("/p/proj/src/a.ts", "/p/proj")).toBe("@src/a.ts");
    expect(dropToken("/p/proj/src/a.ts", "/p/proj/")).toBe("@src/a.ts");
    expect(dropToken("/p/project2/a.ts", "/p/proj")).toBe("@/p/project2/a.ts");
    expect(dropToken("/tmp/x.log", "/p/proj")).toBe("@/tmp/x.log");
    expect(dropToken("/p/proj", "/p/proj")).toBe("@.");
  });

  it("uses / on Windows paths and quotes a path with whitespace", () => {
    expect(dropToken("C:\\w\\proj\\src\\a.ts", "C:\\w\\proj")).toBe("@src/a.ts");
    expect(dropToken("/p/proj/my notes.md", "/p/proj")).toBe('@"my notes.md"');
    expect(fileToken("a b")).toBe('@"a b"');
  });
});

describe("matchNames", () => {
  it("puts prefix matches first, then segment matches, then substrings", () => {
    const names = ["xrev", "code-graph:review", "review", "src/review.ts", "other"];
    expect(matchNames(names, "rev")).toEqual(["review", "code-graph:review", "src/review.ts", "xrev"]);
    expect(matchNames(names, "", 2)).toEqual(["xrev", "code-graph:review"]);
    expect(matchNames(names, "REV", 1)).toEqual(["review"]);
  });
});
