// `331`: the one reader of the installed-plugins record (installed-plugins.ts) for the maestro entries. In-process,
// a temp config folder per test; the record is written only there, never the developer's ~/.claude.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { installedPluginsFile, maestroInstallEntries } from "../../src/core/installed-plugins.js";

let tmp: string;
let configDir: string;

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "ip331-")));
  configDir = path.join(tmp, ".claude");
  fs.mkdirSync(path.join(configDir, "plugins"), { recursive: true });
});
afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

const writeRecord = (text: string) => fs.writeFileSync(installedPluginsFile(configDir), text);

describe("maestroInstallEntries (331)", () => {
  it("returns the maestro@<marketplace> entries in record order, with the fields as strings", () => {
    writeRecord(
      JSON.stringify({
        version: 2,
        plugins: {
          "maestro@lichens": [
            { installPath: "/opt/maestro", version: "0.16.107", scope: "user" },
            { installPath: "/opt/p", version: "0.1.0", scope: "project", projectPath: "/work/p" },
          ],
          "other@lichens": [{ installPath: "/opt/other" }],
        },
      })
    );
    expect(maestroInstallEntries(configDir)).toEqual([
      { marketplace: "lichens", installPath: "/opt/maestro", version: "0.16.107", scope: "user", projectPath: null },
      { marketplace: "lichens", installPath: "/opt/p", version: "0.1.0", scope: "project", projectPath: "/work/p" },
    ]);
  });

  it("a bare maestro key and a key with two @ signs are not trusted (fail closed)", () => {
    writeRecord(
      JSON.stringify({
        plugins: {
          maestro: [{ installPath: "/opt/a" }],
          "maestro@a@b": [{ installPath: "/opt/b" }],
          "maestro@": [{ installPath: "/opt/c" }],
        },
      })
    );
    expect(maestroInstallEntries(configDir)).toEqual([]);
  });

  it("a relative installPath is kept as null, never as a path to trust", () => {
    writeRecord(JSON.stringify({ plugins: { "maestro@m": [{ installPath: "relative/dir", version: 1 }] } }));
    expect(maestroInstallEntries(configDir)).toEqual([
      { marketplace: "m", installPath: null, version: null, scope: null, projectPath: null },
    ]);
  });

  it("a non-object entry is skipped; a list that is not an array is skipped", () => {
    writeRecord(JSON.stringify({ plugins: { "maestro@m": [null, "x", { installPath: "/opt/m" }], "maestro@n": {} } }));
    const out = maestroInstallEntries(configDir);
    expect(out.map((e) => e.installPath)).toEqual(["/opt/m"]);
  });

  it("an unreadable, unparsable or array-shaped record gives no entries", () => {
    expect(maestroInstallEntries(configDir)).toEqual([]);
    writeRecord("{not json");
    expect(maestroInstallEntries(configDir)).toEqual([]);
    writeRecord(JSON.stringify({ plugins: [{ "maestro@m": [{ installPath: "/opt/m" }] }] }));
    expect(maestroInstallEntries(configDir)).toEqual([]);
  });
});
