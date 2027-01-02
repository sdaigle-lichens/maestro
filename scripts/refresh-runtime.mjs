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
//
// Before any step, a .claude/maestro.json left with merge conflict markers is refused (`437`): the install
// refuses a maestro.json it cannot parse, and the fix is to resolve it and run this again.
//
// In a Docker worker (`437`, MAESTRO_WORKER_RUNTIME=docker) the same steps run, with two differences:
//   - it runs only on the worker's own linked task worktree (MAESTRO_WORKER_WORKTREE), never the main checkout
//     or another worktree, and refuses before the first step otherwise;
//   - the install gets --skip-settings (the installer's explicit option, never a caught write error: the
//     settings merge sits in the middle of the install, so a caught error would skip later steps silently), so
//     neither settings file, the git exclude file nor the git hooks folder is written, and the hook strip does
//     not run. The run ends by saying so, then computes in memory what the install plus the hook strip would
//     leave in the tracked .claude/settings.json (`plannedSharedSettings`). Only when that differs from the file
//     on disk does it print the host command and exit 2 (`HOST_NEEDED_EXIT`). The gitignored settings.local.json,
//     whose sandbox entries depend on each worktree's own path, is never judged: it is only listed as skipped.

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const REFRESH_COMMAND = "pnpm refresh:runtime";

/** `437`: the exit code of a container run that did everything it may and needs the host for settings.json. */
export const HOST_NEEDED_EXIT = 2;

/**
 * `437`: true inside a Docker worker. Repository tooling outside the plugin, so it reads the marker itself (the same
 * reading as docker-worker.ts's `isContainerWorker`: trimmed, any case): it must answer before the libs it
 * would otherwise load are rebuilt, and a merge turn can leave them conflicted.
 */
export function containerMode(env = process.env) {
  return (env.MAESTRO_WORKER_RUNTIME ?? "").trim().toLowerCase() === "docker";
}

/** The ordered steps, as `{ label, command, args }` run from `root`. `container`: the Docker worker form. */
export function refreshSteps(root, container = false) {
  if (container)
    return [
      refreshSteps(root)[0],
      {
        label: "install runtime mirrors and orchestrator STEPS (settings skipped in this container)",
        command: process.execPath,
        args: [
          path.join(root, "plugins/maestro/scripts/maestro-install.js"),
          root,
          "--checkout-seeds",
          "--skip-settings",
        ],
      },
      refreshSteps(root)[2],
    ];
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

/** `437`: a merge conflict marker line (`<<<<<<< `, `|||||||`, `=======` alone, `>>>>>>> `). */
const CONFLICT_MARKER = /^(?:<{7}|\|{7}|>{7})(?: |$)|^={7}$/m;

/** `437`: the refusal for a maestro.json left with conflict markers, or null. */
export function conflictedConfigRefusal(root) {
  const file = path.join(root, ".claude", "maestro.json");
  let text;
  try {
    text = fs.readFileSync(file, "utf8");
  } catch {
    return null;
  }
  if (!CONFLICT_MARKER.test(text)) return null;
  return `refresh: .claude/maestro.json has merge conflict markers, and the install refuses a maestro.json it cannot parse. Resolve it (keep both sides' entries where both added some), then run ${REFRESH_COMMAND} again.`;
}

const git = (root, args) => {
  const r = spawnSync("git", ["-C", root, ...args], { encoding: "utf8" });
  return r.status === 0 ? r.stdout.trim() : null;
};
const real = (p) => {
  try {
    return fs.realpathSync(p);
  } catch {
    return path.resolve(p);
  }
};

/**
 * `437`: in a Docker worker, the refusal for any checkout other than the worker's own linked task worktree
 * (`MAESTRO_WORKER_WORKTREE`, set by the launcher), or null. The main checkout, another worktree, a checkout
 * git cannot read and an unset worktree variable are all refused.
 */
export function containerCheckoutRefusal(root, env = process.env, gitOut = git) {
  const own = env.MAESTRO_WORKER_WORKTREE?.trim();
  const head = `refresh: in a Docker worker this runs only in the worker's own task worktree`;
  if (!own)
    return `${head}, and MAESTRO_WORKER_WORKTREE is not set, so it cannot tell which that is. Nothing was changed.`;
  const top = gitOut(root, ["rev-parse", "--show-toplevel"]);
  const gitDir = gitOut(root, ["rev-parse", "--path-format=absolute", "--git-dir"]);
  const commonDir = gitOut(root, ["rev-parse", "--path-format=absolute", "--git-common-dir"]);
  if (!top || !gitDir || !commonDir) return `${head}; git cannot read ${root}. Nothing was changed.`;
  if (real(top) !== real(own) || real(root) !== real(own))
    return `${head} (${own}), not ${root}. Nothing was changed. Run it as pnpm --dir ${own} refresh:runtime.`;
  if (real(gitDir) === real(commonDir))
    return `${head}; ${root} is a main checkout, not a linked worktree. Nothing was changed.`;
  return null;
}

/**
 * `437`: what the install plus the hook strip would leave in the tracked `.claude/settings.json`, compared with
 * the file on disk. Returns `{ differs, keys }`, `keys` the top-level keys that would change. Throws on an
 * unparsable file. Requires the freshly built libs and installer, so it runs after the steps.
 */
export function sharedSettingsDrift(root, env = process.env) {
  const req = createRequire(import.meta.url);
  const install = req(path.join(root, "plugins/maestro/scripts/maestro-install.js"));
  const lib = req(path.join(root, "plugins/maestro/scripts/lib/maestro-skill-availability.cjs"));
  const file = path.join(root, ".claude", "settings.json");
  const before = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : {};
  const after = install.plannedSharedSettings(root, { env });
  lib.removeMaestroHooks(after);
  const keys = [...new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})])].filter(
    (k) => JSON.stringify(before?.[k]) !== JSON.stringify(after?.[k])
  );
  return { differs: JSON.stringify(before) !== JSON.stringify(after), keys };
}

/**
 * Runs the steps in order, stopping at the first failure. Returns the process exit code. `env` is the
 * environment every step and the hook strip run with (HOME and CLAUDE_CONFIG_DIR decide hook delivery), and
 * decides the Docker worker form (`containerMode`).
 */
export function refresh(root, run = spawnSync, env = process.env) {
  const fail = (label, status) => {
    process.stderr.write(`refresh: "${label}" failed; later steps skipped. Fix it and re-run ${REFRESH_COMMAND}.\n`);
    return status ?? 1;
  };
  const container = containerMode(env);
  const refusal = (container && containerCheckoutRefusal(root, env)) || conflictedConfigRefusal(root);
  if (refusal) {
    process.stderr.write(`${refusal}\n`);
    return 1;
  }
  for (const step of refreshSteps(root, container)) {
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
  return container ? containerSettingsCheck(root, env, fail) : 0;
}

/** `437`: the end of a container run: says what was skipped, then whether settings.json still needs the host. */
function containerSettingsCheck(root, env, fail) {
  process.stdout.write(
    "refresh: settings skipped in this container: .claude/settings.json and .claude/settings.local.json were not written, nor the git exclude file or the git hooks folder\n"
  );
  const label = "compare .claude/settings.json with what the install would leave in it";
  let drift;
  try {
    drift = sharedSettingsDrift(root, env);
  } catch (err) {
    process.stderr.write(`refresh: ${label}: ${err instanceof Error ? err.message : String(err)}\n`);
    return fail(label, 1);
  }
  if (!drift.differs) {
    process.stdout.write(
      "refresh: .claude/settings.json is already what the install would leave: no host run needed\n"
    );
    return 0;
  }
  process.stdout.write(
    `refresh: .claude/settings.json needs the host: the install would change ${drift.keys.join(", ") || "it"}, and this container does not write settings. ` +
      `Everything else is refreshed. Ask for exactly \`pnpm --dir ${root} refresh:runtime\`, run on the host with the \`!\` prefix (never plain \`${REFRESH_COMMAND}\`, which would refresh the main checkout). ` +
      "A worker whose questions go to its manager files it as a `question` to the manager; any other worker in an epic with a manager reports it to the manager first; with no epic or no reachable manager, ask the user.\n"
  );
  return HOST_NEEDED_EXIT;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  process.exit(refresh(root));
}
