// 260: the plugin's shipped scripts pass the approval guard when maestro-update runs them from a local-directory
// marketplace's source folder (the skill's base directory is then that folder, not the installed cache). The
// trust rule (see approval-guard.ts): byte-identical to the installed plugin's cache copy AND in a trusted place
// (the source folder the marketplace record names counts, with its lib folder also matching the cache). A
// refusal of a script judged as text names the script and the failed check. Nothing here runs the scripts.
//
// The refusal fixtures use the installer: it names the recording hook, so an untrusted copy is refused by its
// text. The sandbox script runs no manager command in its code (its entries name the protected path), so its
// text does not refuse it; its trust cases are the ones that pass.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import {
  approvalGuardHit,
  approvalGuardReason,
  lastScriptRefusal,
  type ApprovalGuardDirs,
} from "../../src/core/approval-guard.js";

const PLUGIN_SCRIPTS = path.resolve(__dirname, "../../../../plugins/maestro/scripts");
const SANDBOX = "maestro-sandbox-allow.cjs";
const INSTALLER = "maestro-install.js";
const read = (file: string) => fs.readFileSync(file, "utf8");
// Built from pieces so this file never holds the protected strings literally.
const EPIC_APPROVE = ["maestro-", "epic.cjs ", ["appr", "ove"].join("")].join("");

let tmp: string;
let dirs: ApprovalGuardDirs;
let cache: string;
let source: string;

function copyScripts(to: string) {
  fs.mkdirSync(path.join(to, "lib"), { recursive: true });
  for (const f of [SANDBOX, INSTALLER]) fs.copyFileSync(path.join(PLUGIN_SCRIPTS, f), path.join(to, f));
  for (const f of fs.readdirSync(path.join(PLUGIN_SCRIPTS, "lib")))
    fs.copyFileSync(path.join(PLUGIN_SCRIPTS, "lib", f), path.join(to, "lib", f));
}

function records(marketplaceSource: unknown) {
  const plugins = path.join(tmp, ".claude", "plugins");
  fs.mkdirSync(plugins, { recursive: true });
  fs.writeFileSync(
    path.join(plugins, "installed_plugins.json"),
    JSON.stringify({ version: 2, plugins: { "maestro@local": [{ scope: "user", installPath: path.dirname(cache) }] } })
  );
  fs.writeFileSync(
    path.join(plugins, "known_marketplaces.json"),
    JSON.stringify({ local: { source: marketplaceSource } })
  );
}

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "g260-")));
  dirs = {
    home: tmp,
    approvals: path.join(tmp, ".config", "maestro", "approvals"),
    keys: path.join(tmp, ".config", "maestro", "keys"),
  };
  cache = path.join(tmp, ".claude", "plugins", "cache", "local", "maestro", "1.0.0", "scripts");
  source = path.join(tmp, "marketplace", "plugins", "maestro", "scripts");
  copyScripts(cache);
  copyScripts(source);
  records({ source: "directory", path: path.join(tmp, "marketplace") });
});
afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

const bash = (command: string) => approvalGuardHit("Bash", { command }, tmp, dirs);
const put = (file: string, text: string) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
  return file;
};

describe("a shipped script run from a local-directory marketplace's source folder (260)", () => {
  it("is allowed when it is byte-identical to the installed cache copy and its lib folder matches", () => {
    expect(bash(`node ${path.join(source, SANDBOX)} .`)).toBeNull();
    expect(bash(`node ${path.join(source, INSTALLER)} .`)).toBeNull();
    expect(bash(`node ${path.join(source, SANDBOX)} . --apply`)).toBeNull();
  });

  it("is refused when the source copy was edited after the install", () => {
    put(path.join(source, INSTALLER), read(path.join(cache, INSTALLER)) + "\n// edited\n");
    expect(bash(`node ${path.join(source, INSTALLER)} .`)).toBe("recorder");
  });

  it("is refused when the source is ahead of the installed version (the cache copy differs)", () => {
    put(path.join(cache, INSTALLER), read(path.join(cache, INSTALLER)) + "\n// older\n");
    expect(bash(`node ${path.join(source, INSTALLER)} .`)).toBe("recorder");
  });

  it("is refused when a file in the source lib folder differs from the installed plugin's", () => {
    const lib = path.join(source, "lib", fs.readdirSync(path.join(source, "lib"))[0] as string);
    fs.appendFileSync(lib, "\n// edited\n");
    expect(bash(`node ${path.join(source, INSTALLER)} .`)).toBe("recorder");
    expect(lastScriptRefusal()?.check).toContain("lib folder differs");
  });

  it("is refused when the marketplace record does not name that folder (a github source, or another path)", () => {
    records({ source: "github", repo: "o/r" });
    expect(bash(`node ${path.join(source, INSTALLER)} .`)).toBe("recorder");
    records({ source: "directory", path: path.join(tmp, "elsewhere") });
    expect(bash(`node ${path.join(source, INSTALLER)} .`)).toBe("recorder");
  });

  it("is refused through a symlink whose target is outside the source folder", () => {
    const real = put(path.join(tmp, "other", INSTALLER), read(path.join(cache, INSTALLER)));
    fs.rmSync(path.join(source, INSTALLER));
    fs.symlinkSync(real, path.join(source, INSTALLER));
    expect(bash(`node ${path.join(source, INSTALLER)} .`)).toBe("recorder");
  });
});

// A directory marketplace's update builds `<cache>/<new version>/` but leaves installed_plugins.json naming the
// older folder, so the record alone compares the source with a stale copy. The source's own version's cache
// copy is then a reference too; the version only picks among the cache folders, and trust is still byte equality.
describe("a stale installed-plugins record for a directory marketplace", () => {
  let fresh: string;
  const version = (v: string) =>
    put(
      path.join(tmp, "marketplace", "plugins", "maestro", ".claude-plugin", "plugin.json"),
      JSON.stringify({ name: "maestro", version: v })
    );

  beforeEach(() => {
    // The recorded 1.0.0 copy is older than the source; 1.0.1 is the source's own version's copy.
    put(path.join(cache, SANDBOX), read(path.join(cache, SANDBOX)) + "\n// older\n");
    put(path.join(cache, INSTALLER), read(path.join(cache, INSTALLER)) + "\n// older\n");
    fresh = path.join(tmp, ".claude", "plugins", "cache", "local", "maestro", "1.0.1", "scripts");
    copyScripts(fresh);
    version("1.0.1");
  });

  it("trusts a source byte-identical to its own version's cache copy", () => {
    expect(bash(`node ${path.join(source, INSTALLER)} .`)).toBeNull();
    expect(bash(`node ${path.join(source, SANDBOX)} .`)).toBeNull();
  });

  it("still refuses a source edited after its version's cache was built", () => {
    put(path.join(source, INSTALLER), read(path.join(fresh, INSTALLER)) + "\n// edited\n");
    expect(bash(`node ${path.join(source, INSTALLER)} .`)).toBe("recorder");
    expect(lastScriptRefusal()?.check).toContain("not byte-identical");
  });

  it("refuses when the source's version has no cache copy", () => {
    version("1.0.2");
    expect(bash(`node ${path.join(source, INSTALLER)} .`)).toBe("recorder");
  });

  it("refuses a version that names a folder outside the cache", () => {
    const outside = path.join(tmp, "planted", "scripts");
    copyScripts(outside);
    for (const v of ["../../../../../planted", "..", `${tmp}/planted`, "1.0.1/../../../../../planted"]) {
      version(v);
      expect(bash(`node ${path.join(source, INSTALLER)} .`), v).toBe("recorder");
    }
  });

  it("refuses a lib that matches only the other cache copy (never a mix of two copies)", () => {
    const name = fs.readdirSync(path.join(fresh, "lib"))[0] as string;
    put(path.join(fresh, "lib", name), read(path.join(fresh, "lib", name)) + "\n// built later\n");
    expect(bash(`node ${path.join(source, INSTALLER)} .`)).toBe("recorder");
    expect(lastScriptRefusal()?.check).toContain("lib folder differs");
  });
});

describe("the other maestro-update steps, run from the marketplace source folder (260)", () => {
  // None holds a protected string, so they pass by text alone: the exemption is not what lets them run.
  const steps = [
    "maestro-render-orchestrator.cjs",
    "maestro-agent-forks.cjs list",
    "maestro-agent-forks.cjs diff test",
    "maestro-agent-forks.cjs update test",
    "maestro-stale-refs.cjs .",
    "maestro-workflow-drift.cjs .",
  ];
  it.each(steps)("%s", (step) => {
    const [script = "", ...args] = step.split(" ");
    const file = path.join(source, script);
    fs.copyFileSync(path.join(PLUGIN_SCRIPTS, script), file);
    expect(bash(`node ${file} ${args.join(" ")}`)).toBeNull();
  });
});

describe("a same-named copy elsewhere is still judged by its text (260)", () => {
  it("a byte-identical installer copy outside the trusted places is refused, with or without a source record", () => {
    const installer = put(path.join(tmp, "copy", INSTALLER), read(path.join(cache, INSTALLER)));
    expect(bash(`node ${installer} .`)).toBe("recorder");
    fs.rmSync(path.join(tmp, ".claude", "plugins", "known_marketplaces.json"));
    expect(bash(`node ${installer} .`)).toBe("recorder");
  });

  it("an edited copy elsewhere is refused", () => {
    expect(bash(`node ${put(path.join(tmp, "x", INSTALLER), read(path.join(cache, INSTALLER)) + "\n//x\n")} .`)).toBe(
      "recorder"
    );
  });

  it("a copy of the sandbox script elsewhere that runs no manager command is not refused by text", () => {
    const sandbox = put(path.join(tmp, "copy", SANDBOX), read(path.join(cache, SANDBOX)));
    expect(bash(`node ${sandbox} .`)).toBeNull();
  });

  it("the installed cache copy itself stays allowed", () => {
    expect(bash(`node ${path.join(cache, SANDBOX)} .`)).toBeNull();
    expect(bash(`node ${path.join(cache, INSTALLER)} .`)).toBeNull();
  });
});

describe("a refusal of a script judged as text names the script and the failed check (260)", () => {
  const reason = (command: string) => {
    const hit = approvalGuardHit("Bash", { command }, tmp, dirs);
    expect(hit).not.toBeNull();
    return approvalGuardReason(hit!, "", lastScriptRefusal());
  };

  it("a byte-identical copy outside the trusted places says so and lists the places", () => {
    const file = put(path.join(tmp, "copy", INSTALLER), read(path.join(cache, INSTALLER)));
    const text = reason(`node ${file} .`);
    expect(text).toContain(file);
    expect(text).toContain("byte-identical to the shipped");
    expect(text).toContain("outside the trusted places");
    expect(text).toContain(cache);
    expect(text).not.toContain("only the epic's manager session runs");
  });

  it("an edited copy says it is not byte-identical", () => {
    const file = put(path.join(tmp, "x", INSTALLER), read(path.join(cache, INSTALLER)) + "\n//x\n");
    const text = reason(`node ${file} .`);
    expect(text).toContain(file);
    expect(text).toContain("is not byte-identical to the shipped");
  });

  it("an edited source copy names the source folder", () => {
    put(path.join(source, INSTALLER), read(path.join(cache, INSTALLER)) + "\n//x\n");
    expect(reason(`node ${path.join(source, INSTALLER)} .`)).toContain(
      "source folder but is not byte-identical to the installed plugin's"
    );
  });

  it("any other script that runs the manager-only command names the script and its text", () => {
    const file = put(path.join(tmp, "s.cjs"), `run("node ${EPIC_APPROVE} x");\n`);
    const text = reason(`node ${file}`);
    expect(text).toContain(file);
    expect(text).toContain("manager-only");
  });

  it("a refusal that is not a script keeps the generic line", () => {
    const hit = approvalGuardHit("Bash", { command: `node ${EPIC_APPROVE} x` }, tmp, dirs);
    expect(hit).toBe("command");
    expect(lastScriptRefusal()).toBeNull();
    expect(approvalGuardReason(hit!, "", lastScriptRefusal())).toContain("only the epic's manager session runs");
  });
});
