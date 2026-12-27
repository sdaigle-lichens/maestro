// Gives the unpackaged app its own name and icon on macOS.
//
// macOS takes the Dock label, the Dock icon and the bold menu-bar name from the running .app bundle,
// not from anything the app sets at runtime, so `dev` and `start` would show "Electron". This keeps a
// copy of the installed Electron.app with our name and icon and returns its executable, which
// electron.vite.config.ts hands to electron-vite as ELECTRON_EXEC_PATH.
//
// The copy lives in node_modules/.cache, keyed on everything it is made from; node_modules/electron is
// never modified, because pnpm shares its files with other checkouts. Other platforms need none of this:
// they use the BrowserWindow `icon`.

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const APP_NAME = "Maestro";
const PLIST = {
  CFBundleName: APP_NAME,
  CFBundleDisplayName: APP_NAME,
  CFBundleIdentifier: "maestro.desktop.dev",
  CFBundleIconFile: "maestro.icns",
};

/**
 * The path of the branded Electron executable, made on first use. Null when there is nothing to brand
 * (not macOS, Electron not installed) or the copy fails: the caller then runs the stock Electron.
 */
export function brandedElectron(appRoot: string, platform: NodeJS.Platform = process.platform): string | null {
  if (platform !== "darwin") return null;
  const electronDir = path.join(appRoot, "node_modules/electron");
  const source = path.join(electronDir, "dist/Electron.app");
  if (!fs.existsSync(source)) return null;

  let staging: string | null = null;
  try {
    const icon = fs.readFileSync(path.join(appRoot, "resources/icon.icns"));
    const key = createHash("sha256")
      .update(fs.realpathSync(electronDir))
      .update(JSON.stringify(PLIST))
      .update(icon)
      .digest("hex")
      .slice(0, 12);
    const cache = path.join(appRoot, "node_modules/.cache/branded-electron");
    const target = path.join(cache, key);
    const executable = path.join(target, `${APP_NAME}.app/Contents/MacOS/Electron`);
    if (fs.existsSync(executable)) return executable;

    fs.mkdirSync(cache, { recursive: true });
    staging = fs.mkdtempSync(path.join(cache, "staging-"));
    const contents = path.join(staging, `${APP_NAME}.app/Contents`);
    // FICLONE: copy-on-write on APFS, so the copy costs next to no disk. The frameworks are held
    // together by relative symlinks, which must be copied verbatim.
    fs.cpSync(source, path.dirname(contents), {
      recursive: true,
      verbatimSymlinks: true,
      mode: fs.constants.COPYFILE_FICLONE,
    });
    fs.writeFileSync(path.join(contents, "Resources", PLIST.CFBundleIconFile), icon);
    for (const [name, value] of Object.entries(PLIST)) {
      execFileSync("plutil", ["-replace", name, "-string", value, path.join(contents, "Info.plist")]);
    }
    // Renamed into place whole, so an interrupted copy is never mistaken for a finished one.
    fs.renameSync(staging, target);
    return executable;
  } catch (error) {
    if (staging) fs.rmSync(staging, { recursive: true, force: true });
    console.warn(`Could not brand Electron, starting it under its own name: ${String(error)}`);
    return null;
  }
}
