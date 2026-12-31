// The secret scan's UI and uninstall surfaces (task 432). The install card renders secretScan.lines (rendered
// without a display, as the other card tests do); the /maestro route's uninstall dialogs and removal card have no
// export, so they are pinned at source level like worker-secrets-285; the uninstall plan and report are run for real
// in scratch repositories, and a symlinked hook file is never written through or removed.
import { describe, it, expect, afterAll } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import InstallReportCard from "../../src/renderer/src/components/install-report-card.js";
import { uninstallPlan, uninstallRuntime } from "../../src/core/uninstall.js";
import type { InstallReport, SecretScanReport } from "../../src/shared/ipc.js";
import { cleanupHomes, makeRepo, Repo, ROOT, runNode } from "../helpers/git-repo-424.js";
import { recordInstalledPlugin } from "../helpers/protected-copy.js";

afterAll(() => cleanupHomes());

const read = (rel: string) => fs.readFileSync(fileURLToPath(new URL(rel, import.meta.url)), "utf8");
const ROUTE = read("../../src/renderer/src/components/maestro-settings/remove-section.tsx");
const PLUGIN = path.join(ROOT, "plugins/maestro");
const INSTALL = path.join(PLUGIN, "scripts/maestro-install.js");
const SCAN_FILES = ["maestro-secret-scan.mjs", "maestro-secret-scan.sh", "pre-commit"];
const hooksOf = (root: string) => path.join(root, ".git", "hooks");
const bytes = (file: string) => (fs.existsSync(file) ? fs.readFileSync(file, "utf8") : null);

function baseReport(over: Partial<InstallReport> = {}): InstallReport {
  return {
    projectRoot: "/p",
    orchestratorSkill: { action: "unchanged", regions: [], backup: null },
    scriptsWritten: [],
    hooksAdded: [],
    hooksRemoved: [],
    retiredScriptsRemoved: [],
    gitignoreUpdated: false,
    runtimeVersion: "1.2.3",
    runtimeVersionUpdated: false,
    configSeeded: null,
    skillListsSeeded: null,
    unchanged: false,
    warnings: [],
    status: {} as InstallReport["status"],
    reportsSync: { materialized: [], refreshed: [], adopted: [], staleCustomized: [], unchanged: [] },
    handoffsSync: { materialized: [], refreshed: [], adopted: [], staleCustomized: [], unchanged: [] },
    configIssues: [],
    configRefusal: null,
    ...over,
  };
}

function scanReport(over: Partial<SecretScanReport>): SecretScanReport {
  return { setting: true, state: "installed", lines: [], findings: null, hooksDir: null, userHookLine: null, ...over };
}

const renderCard = (r: InstallReport) => renderToStaticMarkup(createElement(InstallReportCard, { report: r }));

describe("install report card: the secret scan's lines (no display)", () => {
  it("shows each line the installer printed, in order", () => {
    const html = renderCard(
      baseReport({
        secretScan: scanReport({
          state: "installed",
          lines: [
            "secret scan: installed Maestro's pre-commit secret scan in /r/.git/hooks (version 0.16.182), for the whole repository.",
            "secret scan: the first scan found nothing.",
          ],
        }),
      })
    );
    expect(html).toContain(
      "secret scan: installed Maestro&#x27;s pre-commit secret scan in /r/.git/hooks (version 0.16.182), for the whole repository."
    );
    expect(html).toContain("secret scan: the first scan found nothing.");
    expect(html.indexOf("installed Maestro")).toBeLessThan(html.indexOf("the first scan found nothing"));
  });

  it("a skipped scan shows its reason in the attention colour", () => {
    const html = renderCard(
      baseReport({
        secretScan: scanReport({ state: "skipped", lines: ["secret scan: skipped: /p is not in a git repository."] }),
      })
    );
    expect(html).toContain("secret scan: skipped: /p is not in a git repository.");
    expect(html).toContain("text-amber-500");
  });

  it("off but still installed shows the removal command in the attention colour", () => {
    const html = renderCard(
      baseReport({
        secretScan: scanReport({
          state: "off-installed",
          setting: false,
          lines: [
            "secret scan: off in .claude/maestro.json, but its hook is still installed. To remove it, run: rm -f '/r/.git/hooks/pre-commit'",
          ],
        }),
      })
    );
    expect(html).toContain("To remove it, run: rm -f");
    expect(html).toContain("text-amber-500");
  });

  it("first-scan findings are listed, never a value, in the attention colour", () => {
    const html = renderCard(
      baseReport({
        secretScan: scanReport({
          findings: ["old/config.txt:2: github-token"],
          lines: ["secret scan: the first scan found 1 possible secret(s): old/config.txt:2: github-token"],
        }),
      })
    );
    expect(html).toContain("old/config.txt:2: github-token");
    expect(html).toContain("text-amber-500");
  });

  it("nothing is shown when the scan printed no lines, or the report has no scan", () => {
    expect(renderCard(baseReport({ secretScan: scanReport({ state: "current", lines: [] }) }))).not.toContain(
      "secret scan:"
    );
    expect(renderCard(baseReport())).not.toContain("secret scan:");
  });
});

describe("the /maestro route's uninstall surfaces (source pins, like worker-secrets-285)", () => {
  const at = (needle: string, len = 2500) => ROUTE.slice(ROUTE.indexOf(needle), ROUTE.indexOf(needle) + len);

  it("the plain Uninstall opens the scan confirmation only when a scan file would go", () => {
    const body = at("const startUninstall = async", 600);
    expect(body).toContain("uninstallPlan(viewedRoot ?? undefined)");
    expect(body).toContain("res.value.secretScanFiles.length > 0");
    expect(body).toContain("setScanPlan(res.value)");
    expect(body).toContain("await runUninstall(false)");
    expect(ROUTE).toContain("onClick={() => void startUninstall()}");
  });

  it("the scan confirmation names the files and says the removal covers the whole repository", () => {
    const dialog = at("function ScanUninstallDialog(", 3000);
    expect(dialog).toContain("files.map((file) =>");
    expect(dialog).toContain("for the whole repository, every worktree included");
    expect(dialog).toMatch(/A\s+hook of your own and the scan/);
    expect(dialog).toContain("onClick={onCancel}");
    expect(dialog).toContain("onClick={onConfirm}");
  });

  it("confirming closes the dialog and runs the plain uninstall; Escape and the backdrop cancel it when not busy", () => {
    const wiring = at("{scanPlan && (", 600);
    expect(wiring).toContain("files={scanPlan.secretScanFiles}");
    expect(wiring).toContain("onCancel={() => setScanPlan(null)}");
    expect(wiring).toContain("setScanPlan(null);");
    expect(wiring).toContain("void runUninstall(false);");
    const dialog = at("function ScanUninstallDialog(", 1200);
    expect(dialog).toContain('e.key === "Escape" && !busy && onCancel()');
    expect(dialog).toContain("onClick={() => !busy && onCancel()}");
  });

  it("the purge dialog names the scan files, and the purge opens when only the scan has files to remove", () => {
    const purge = at("function PurgeDialog(", 9000);
    expect(purge).toContain("plan.secretScanFiles.length > 0");
    expect(purge).toContain("plan.secretScanFiles.map((file) =>");
    expect(purge).toContain("removed for the whole repository");
    const open = at("const openPurge = async", 900);
    expect(open).toContain("res.value.secretScanFiles.length === 0");
  });

  it("the removal card lists the scan's removal lines from the report", () => {
    const card = at("function RemovalCard(", 3000);
    expect(card).toContain("(report.secretScanLines ?? []).map((line, i) =>");
  });
});

describe("uninstall plan and report, the scan files (real repositories)", () => {
  function installedRepo(): Repo {
    const repo = makeRepo("main");
    recordInstalledPlugin(repo.home);
    repo.write("README.md", "hello\n");
    repo.commit("base");
    const r = runNode(INSTALL, [repo.root, "--secret-scan", "on"], os.tmpdir(), repo.env);
    expect(r.status).toBe(0);
    return repo;
  }

  it("uninstallPlan lists Maestro's three hook files and counts them as work", () => {
    const repo = installedRepo();
    const plan = uninstallPlan(repo.root, PLUGIN);
    for (const f of SCAN_FILES) expect(plan.secretScanFiles).toContain(path.join(hooksOf(repo.root), f));
    expect(plan.empty).toBe(false);
  });

  it("uninstallPlan lists nothing when no hook is installed, and a foreign pre-commit is not listed", () => {
    const repo = makeRepo("main");
    recordInstalledPlugin(repo.home);
    repo.write("README.md", "hello\n");
    repo.commit("base");
    expect(uninstallPlan(repo.root, PLUGIN).secretScanFiles).toEqual([]);
    fs.mkdirSync(hooksOf(repo.root), { recursive: true });
    fs.writeFileSync(path.join(hooksOf(repo.root), "pre-commit"), "#!/bin/sh\necho mine\n", { mode: 0o755 });
    expect(uninstallPlan(repo.root, PLUGIN).secretScanFiles).toEqual([]);
  });

  for (const purge of [false, true]) {
    it(
      (purge ? "purge" : "plain") +
        ": the report names the removed scan files and their line, and keeps a foreign pre-commit",
      async () => {
        const repo = installedRepo();
        fs.writeFileSync(path.join(hooksOf(repo.root), "pre-commit"), "#!/bin/sh\necho mine\n", { mode: 0o755 });
        const report = await uninstallRuntime(repo.root, { purge, pluginRoot: PLUGIN });
        expect(report.secretScanRemoved).toEqual(
          expect.arrayContaining([path.join(hooksOf(repo.root), "maestro-secret-scan.sh")])
        );
        expect(report.secretScanRemoved).not.toContain(path.join(hooksOf(repo.root), "pre-commit"));
        expect((report.secretScanLines ?? []).join("\n")).toContain(
          "removed Maestro's pre-commit secret scan for the whole repository"
        );
        expect(report.noop).toBe(false);
        expect(bytes(path.join(hooksOf(repo.root), "pre-commit"))).toBe("#!/bin/sh\necho mine\n");
      }
    );
  }

  it("with no scan installed, the report names no scan file and no scan line", async () => {
    const repo = makeRepo("main");
    recordInstalledPlugin(repo.home);
    repo.write("README.md", "hello\n");
    repo.commit("base");
    const report = await uninstallRuntime(repo.root, { purge: false, pluginRoot: PLUGIN });
    expect(report.secretScanRemoved).toEqual([]);
    expect(report.secretScanLines).toEqual([]);
  });

  it("a symlinked hook file is treated as foreign: never written through, never removed", async () => {
    const repo = makeRepo("main");
    recordInstalledPlugin(repo.home);
    repo.write("README.md", "hello\n");
    repo.commit("base");
    fs.mkdirSync(hooksOf(repo.root), { recursive: true });
    const target = path.join(repo.home, "outside-target.sh");
    fs.writeFileSync(target, "#!/bin/sh\necho target\n", { mode: 0o755 });
    fs.symlinkSync(target, path.join(hooksOf(repo.root), "maestro-secret-scan.sh"));
    const r = runNode(INSTALL, [repo.root, "--secret-scan", "on"], os.tmpdir(), repo.env);
    expect(r.status).toBe(0);
    expect(bytes(target)).toBe("#!/bin/sh\necho target\n");
    expect(fs.lstatSync(path.join(hooksOf(repo.root), "maestro-secret-scan.sh")).isSymbolicLink()).toBe(true);
    const report = await uninstallRuntime(repo.root, { purge: false, pluginRoot: PLUGIN });
    expect(report.secretScanRemoved ?? []).not.toContain(path.join(hooksOf(repo.root), "maestro-secret-scan.sh"));
    expect(fs.lstatSync(path.join(hooksOf(repo.root), "maestro-secret-scan.sh")).isSymbolicLink()).toBe(true);
    expect(bytes(target)).toBe("#!/bin/sh\necho target\n");
  });
});
