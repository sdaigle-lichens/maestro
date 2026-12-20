// `pnpm refresh:runtime` — bring this repo's own tracked Maestro runtime up to date after a plugin
// change. Dev-only; never shipped (it lives outside plugins/).
//
// Order matters and every step is idempotent, so a second run changes nothing:
//   1. build:plugin-libs      src/core/plugin-entries -> plugins/maestro/scripts/lib/*.cjs
//   2. maestro-install.js .   copies every runtimeAssets() file over its .claude/scripts mirror, syncs
//                             the STEPS and PRINCIPLES regions of .claude/skills/maestro/SKILL.md from
//                             the template, merges the hook registrations into .claude/settings.json,
//                             and syncs .claude/handoffs/ and .claude/reports/ with --checkout-seeds
//                             (`171`): from THIS checkout's own bundled seeds, never the machine-wide
//                             ~/.claude stores. Those are shared by every checkout and worktree on the
//                             machine, and any build that opens one moves its rows to ITS seed, so a
//                             refresh that read them wrote another branch's handoff body (and its
//                             maestro.json tracking entry) into this checkout.
//      Then (`353`) the Maestro hook registrations are stripped from .claude/settings.json again: this
//                             repo runs its hooks from the enabled maestro plugin, but the install's hook
//                             delivery is all or nothing, so an installed plugin older than the branch (one
//                             hook missing) makes it write all of them as project-local commands into the
//                             tracked file. (A task worktree matched to another path's install record was a
//                             second cause until `356`, which picks the record that applies to it.) Only
//                             those registrations go: the install's other edits (permission rules,
//                             retired-hook removal, migration to plugin hooks) stay. Accepted cost: a
//                             hook new on a branch does not run here until the installed plugin is updated.
//   3. maestro-render-orchestrator.cjs .   re-renders the HANDOFFS table from .claude/maestro.json
//                             (the install keeps whatever table was there; this alone does NOT refresh
//                             STEPS, which is why it runs last, not instead)

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const REFRESH_COMMAND = "pnpm refresh:runtime";

/** The ordered steps, as `{ label, command, args }` run from `root`. */
export function refreshSteps(root) {
  return [
    {
      label: "rebuild plugin libs",
      command: process.execPath,
      args: [path.join(root, "apps/maestro/scripts/build-plugin-libs.mjs")],
    },
    {
      label: "install runtime mirrors, orchestrator STEPS and settings hooks",
      command: process.execPath,
      args: [path.join(root, "plugins/maestro/scripts/maestro-install.js"), root, "--checkout-seeds"],
      stripMaestroHooks: true,
    },
    {
      label: "render orchestrator HANDOFFS",
      command: process.execPath,
      args: [path.join(root, "plugins/maestro/scripts/maestro-render-orchestrator.cjs"), root],
    },
  ];
}

/**
 * `353`: removes every Maestro hook registration (the project-local `.claude/scripts` form) from `root`'s
 * `.claude/settings.json` with the plugin's own `removeMaestroHooks`, and rewrites the file (in the
 * installer's format) only when something was removed. `settings.local.json` is left alone. Returns the
 * removed ids and `hookDelivery`'s reason the install chose the project form (null when it did not).
 * Throws on an unreadable or unparsable file, so a hook write is never left in silently.
 */
export function stripMaestroHooks(root, env = process.env) {
  const file = path.join(root, ".claude", "settings.json");
  if (!fs.existsSync(file)) return { removed: [], why: null };
  const settings = JSON.parse(fs.readFileSync(file, "utf8"));
  if (!settings || typeof settings !== "object" || Array.isArray(settings))
    throw new Error(`${file} is not a JSON object`);
  // Required here, after the libs build, so the freshly built bundle answers.
  const lib = createRequire(import.meta.url)(
    path.join(root, "plugins/maestro/scripts/lib/maestro-skill-availability.cjs")
  );
  const removed = lib.removeMaestroHooks(settings);
  if (removed.length === 0) return { removed, why: null };
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(settings, null, 2));
  fs.renameSync(tmp, file);
  return { removed, why: lib.hookDelivery(root, { env }).why };
}

/**
 * Runs the steps in order, stopping at the first failure. Returns the process exit code. `env` is the
 * environment every step and the hook strip run with (HOME and CLAUDE_CONFIG_DIR decide hook delivery).
 */
export function refresh(root, run = spawnSync, env = process.env) {
  const fail = (label, status) => {
    process.stderr.write(`refresh: "${label}" failed; later steps skipped. Fix it and re-run ${REFRESH_COMMAND}.\n`);
    return status ?? 1;
  };
  for (const step of refreshSteps(root)) {
    process.stdout.write(`refresh: ${step.label}\n`);
    const res = run(step.command, step.args, { cwd: root, stdio: "inherit", env });
    if (res.status !== 0) return fail(step.label, res.status);
    if (!step.stripMaestroHooks) continue;
    const label = "keep Maestro hook registrations out of .claude/settings.json";
    let strip;
    try {
      strip = stripMaestroHooks(root, env);
    } catch (err) {
      process.stderr.write(`refresh: ${label}: ${err instanceof Error ? err.message : String(err)}\n`);
      return fail(label, 1);
    }
    if (strip.removed.length > 0)
      process.stdout.write(
        `refresh: removed ${strip.removed.length} Maestro hook registrations from .claude/settings.json; this repo runs them from the enabled maestro plugin: ${strip.removed.join(", ")}\n` +
          `refresh: the install wrote them because ${strip.why ?? "its hook delivery chose the project form"}\n`
      );
  }
  return 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  process.exit(refresh(root));
}
