import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { brandedElectron } from "../scripts/branded-electron.js";

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});

/** An app folder holding a minimal Electron.app: just what the script reads and rewrites. */
function fakeApp(): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "branded-electron-"));
  roots.push(root);
  const contents = path.join(root, "node_modules/electron/dist/Electron.app/Contents");
  fs.mkdirSync(path.join(contents, "MacOS"), { recursive: true });
  fs.mkdirSync(path.join(contents, "Resources"));
  fs.mkdirSync(path.join(root, "resources"));
  fs.writeFileSync(path.join(contents, "MacOS/Electron"), "binary");
  fs.symlinkSync("MacOS/Electron", path.join(contents, "link"));
  fs.writeFileSync(
    path.join(contents, "Info.plist"),
    '<?xml version="1.0"?><plist version="1.0"><dict><key>CFBundleName</key><string>Electron</string></dict></plist>'
  );
  fs.writeFileSync(path.join(root, "resources/icon.icns"), "icon");
  return root;
}

describe("brandedElectron", () => {
  it("leaves other platforms and a missing Electron on the stock binary", () => {
    expect(brandedElectron(fakeApp(), "linux")).toBeNull();
    expect(brandedElectron(path.join(fakeApp(), "resources"), "darwin")).toBeNull();
  });

  it.runIf(process.platform === "darwin")("renames a copy, reuses it, and never touches the original", () => {
    const root = fakeApp();
    const executable = brandedElectron(root, "darwin") as string;
    const contents = path.resolve(executable, "../..");
    const name = (dir: string) =>
      execFileSync("plutil", ["-extract", "CFBundleName", "raw", path.join(dir, "Info.plist")], {
        encoding: "utf8",
      }).trim();

    expect(name(contents)).toBe("Maestro");
    expect(fs.readFileSync(path.join(contents, "Resources/maestro.icns"), "utf8")).toBe("icon");
    expect(fs.readlinkSync(path.join(contents, "link"))).toBe("MacOS/Electron");
    expect(name(path.join(root, "node_modules/electron/dist/Electron.app/Contents"))).toBe("Electron");

    expect(brandedElectron(root, "darwin")).toBe(executable);
    fs.writeFileSync(path.join(root, "resources/icon.icns"), "new icon");
    expect(brandedElectron(root, "darwin")).not.toBe(executable);
  });
});
