// `364`: the four-tool list and the write-tool path-key map each have ONE definition, in a module with no imports.
// A source scan keeps any second copy from coming back under core/. Real files; the scan reads the src/core tree.

import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

import { WRITE_TOOLS, WRITE_TOOL_PATH_KEYS } from "../../src/core/write-tools.js";
import { WRITE_TOOLS as WRITE_TOOLS_FROM_SCOPE } from "../../src/core/write-scope.js";

const CORE = path.resolve(__dirname, "../../src/core");
const SELF = "write-tools.ts";

function coreFiles(): string[] {
  return fs
    .readdirSync(CORE)
    .filter((f) => f.endsWith(".ts"))
    .map((f) => path.join(CORE, f));
}

/** Every array literal's string items, from one file's text. */
function arrayLiterals(text: string): string[][] {
  const out: string[][] = [];
  for (const m of text.matchAll(/\[([^[\]]*)\]/g)) {
    const items = [...m[1].matchAll(/"([^"\n]*)"|'([^'\n]*)'/g)].map((s) => s[1] ?? s[2] ?? "");
    if (items.length) out.push(items);
  }
  return out;
}

describe("364: write-tools.ts is the one source", () => {
  it("write-tools.ts has no import statement, so every hook bundle that reaches it gains no import", () => {
    const text = fs.readFileSync(path.join(CORE, SELF), "utf8");
    expect(/^\s*import\b/m.test(text)).toBe(false);
    expect(/\brequire\(/.test(text)).toBe(false);
  });

  it("the four-tool list is exactly Write, Edit, MultiEdit, NotebookEdit", () => {
    expect([...WRITE_TOOLS]).toEqual(["Write", "Edit", "MultiEdit", "NotebookEdit"]);
  });

  it("the path-key map names file_path for the three file tools and notebook_path for NotebookEdit", () => {
    expect({ ...WRITE_TOOL_PATH_KEYS }).toEqual({
      Write: "file_path",
      Edit: "file_path",
      MultiEdit: "file_path",
      NotebookEdit: "notebook_path",
    });
  });

  it("write-scope re-exports the same list object, not a copy", () => {
    expect(WRITE_TOOLS_FROM_SCOPE).toBe(WRITE_TOOLS);
  });

  it("exactly one export of each name under core/", () => {
    const count = (name: string) =>
      coreFiles().filter((f) => new RegExp(`export\\s+const\\s+${name}\\b`).test(fs.readFileSync(f, "utf8"))).length;
    expect(count("WRITE_TOOLS")).toBe(1);
    expect(count("WRITE_TOOL_PATH_KEYS")).toBe(1);
  });

  it("no other core file holds a copy of the four-tool list as an array literal", () => {
    const four = ["Write", "Edit", "MultiEdit", "NotebookEdit"].sort().join(",");
    const copies = coreFiles()
      .filter((f) => path.basename(f) !== SELF)
      .filter((f) =>
        arrayLiterals(fs.readFileSync(f, "utf8")).some(
          (items) => items.length === 4 && [...items].sort().join(",") === four
        )
      )
      .map((f) => path.basename(f));
    expect(copies).toEqual([]);
  });

  it("no other core file holds the per-tool path-key map entry (NotebookEdit -> notebook_path) outside write-tools.ts", () => {
    const holders = coreFiles()
      .filter((f) => path.basename(f) !== SELF)
      .filter((f) => /NotebookEdit["']?\s*:\s*["']notebook_path["']/.test(fs.readFileSync(f, "utf8")))
      .map((f) => path.basename(f));
    expect(holders).toEqual([]);
  });
});
