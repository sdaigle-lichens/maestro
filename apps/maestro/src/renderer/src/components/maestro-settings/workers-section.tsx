import { Fragment, useCallback, useEffect, useState } from "react";
import Button from "@repo/ui/button";
import { toast } from "@repo/ui/toast";
import { CheckIcon, ShieldCheckIcon, SparkleIcon, XIcon } from "@phosphor-icons/react";
import { callMain } from "../../utils/call-main";
import type { MaestroSectionProps } from "../../utils/maestro-sections";
import { useSettingsSlice } from "../../utils/settings-slice";
import SettingsCard from "../settings-card";
import { PruneConfirmDialog, PruneReportCard } from "../worker-prune-card";
import type {
  WorkerImageData,
  WorkerLauncherResult,
  WorkerPruneResult,
  WorkerReadinessData,
  WorkerRuntimeData,
  WorkerSecretsData,
  WorkerServicesData,
  WorkerSkipPluginsData,
} from "../../../../shared/ipc";

function Row({ ok, label, detail }: { ok: boolean; label: string; detail: React.ReactNode }) {
  return (
    <div className="flex items-start gap-2.5 py-2 border-b border-maestro last:border-b-0">
      {ok ? (
        <CheckIcon size={14} className="shrink-0 mt-0.5 text-maestro-success" />
      ) : (
        <XIcon size={14} className="shrink-0 mt-0.5 text-amber-500" />
      )}
      <div className="flex-1 min-w-0">
        <div className="text-[13px] text-maestro">{label}</div>
        <div className="text-[12px] text-maestro-muted">{detail}</div>
      </div>
    </div>
  );
}

/**
 * The post-install worker-model section (`134`): the optional `worker_model` in `maestro.json`, which
 * the epic tooling turns into `--model <value>` on every worker launch command it prints. Free text —
 * an alias (sonnet, opus, haiku) or a full model id — so there is no picker. Unlike a checkbox
 * card, a text field cannot save on every keystroke, so it has a Save button (and saves on Enter).
 * A blank value clears the setting, which restores the user's default model.
 */
function WorkerModelCard({ viewedRoot }: { viewedRoot: string }) {
  const slice = useSettingsSlice<string, string>({
    viewedRoot,
    load: async () => (await window.maestro.data.workerModel()).workerModel,
    save: (draft) => window.maestro.project.workerModel.set(draft),
    toDraft: (value) => value,
    isDirty: (draft, saved) => draft.trim() !== saved,
    what: "worker model",
  });

  if (!slice) return null;

  const { draft, setDraft, dirty, busy } = slice;
  const save = () => slice.save();

  return (
    <SettingsCard icon={<SparkleIcon size={12} />} title="Worker model">
      <p className="text-[12px] text-maestro-muted m-0">
        The model epic worker sessions launch with, added as <span className="font-mono">--model</span> to every worker
        command <span className="font-mono">maestro-manager</span> prints. An alias such as{" "}
        <span className="font-mono">sonnet</span>, <span className="font-mono">opus</span> or{" "}
        <span className="font-mono">haiku</span>, or a full model id. Leave it blank to use your default model. Saved to{" "}
        <span className="font-mono">.claude/maestro.json</span>.
      </p>
      <div className="flex items-center gap-2">
        <input
          type="text"
          aria-label="Worker model"
          value={draft}
          disabled={busy}
          placeholder="Default model"
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") void save();
          }}
          className="flex-1 px-2 py-1 rounded border border-maestro bg-maestro text-[12px] font-mono"
        />
        <Button variant="primary" loading={busy} disabled={busy || !dirty} onClick={() => void save()}>
          Save
        </Button>
      </div>
    </SettingsCard>
  );
}

/**
 * Worker runtime (`181`): `worker_runtime` (host default, or docker), `approvals_in_manager` (`194`, both
 * runtimes) and, with docker, `manager_approval` in `maestro.json`. Saving writes only these fields
 * through the `worker-runtime` slice. Readiness
 * (daemon reachable, token file exists) is computed in main and only displayed here; the token is never
 * read. The image rebuild and the prune dry-run run the project's launcher in main and show its output.
 */
function WorkerRuntimeCard({ viewedRoot }: { viewedRoot: string }) {
  // The slice part (runtime and its switches) is on the shared hook; readiness and the image buttons are
  // this card's own calls, outside the slice.
  const slice = useSettingsSlice<WorkerRuntimeData, WorkerRuntimeData>({
    viewedRoot,
    load: () => window.maestro.data.workerRuntime(),
    save: (draft) => window.maestro.project.workerRuntime.set(draft),
    toDraft: (value) => value,
    isDirty: (draft, saved) =>
      draft.workerRuntime !== saved.workerRuntime ||
      draft.managerApproval !== saved.managerApproval ||
      draft.approvalsInManager !== saved.approvalsInManager ||
      (draft.workerRuntime === "docker" && (draft.workerCodeMode ?? false) !== (saved.workerCodeMode ?? false)),
    what: "worker runtime",
  });
  const [readiness, setReadiness] = useState<WorkerReadinessData | null>(null);
  const [checking, setChecking] = useState(false);
  const [readinessError, setReadinessError] = useState<string | null>(null);
  const [imageBusy, setImageBusy] = useState<"rebuild" | "prune" | "prune-real" | null>(null);
  const [confirmPrune, setConfirmPrune] = useState(false);
  const [pruneResult, setPruneResult] = useState<WorkerPruneResult | null>(null);
  const [imageResult, setImageResult] = useState<{ label: string; result: WorkerLauncherResult } | null>(null);

  const refreshReadiness = useCallback(async () => {
    setChecking(true);
    setReadinessError(null);
    try {
      const res = await callMain(() => window.maestro.data.workerReadiness());
      if (res.ok) {
        setReadiness(res.value);
      } else {
        // Drop the previous result so a failed re-check never leaves old lines looking current.
        setReadiness(null);
        setReadinessError(res.error);
      }
    } finally {
      setChecking(false);
    }
  }, []);

  const docker = slice?.draft.workerRuntime === "docker";
  useEffect(() => {
    if (docker) void refreshReadiness();
  }, [docker, viewedRoot, refreshReadiness]);

  if (!slice) return null;

  const { draft, setDraft, dirty, busy } = slice;
  const save = () => slice.save();

  const runRealPrune = async () => {
    if (imageBusy) return;
    setImageBusy("prune-real");
    setImageResult(null);
    setPruneResult(null);
    try {
      const res = await callMain(() => window.maestro.project.workerImage.prune());
      setConfirmPrune(false);
      if (!res.ok) {
        toast(<>Prune failed: {res.error}</>, { variant: "error" });
        return;
      }
      setPruneResult(res.value);
    } finally {
      setImageBusy(null);
    }
  };

  const runImage = async (kind: "rebuild" | "prune") => {
    if (imageBusy) return;
    setImageBusy(kind);
    setImageResult(null);
    setPruneResult(null);
    try {
      const label = kind === "rebuild" ? "Rebuild worker image" : "Prune dry run";
      const res = await callMain(() =>
        kind === "rebuild"
          ? window.maestro.project.workerImage.rebuild()
          : window.maestro.project.workerImage.pruneDryRun()
      );
      if (!res.ok) {
        toast(
          <>
            {label} failed: {res.error}
          </>,
          { variant: "error" }
        );
        return;
      }
      setImageResult({ label, result: res.value });
    } finally {
      setImageBusy(null);
    }
  };

  return (
    <SettingsCard icon={<ShieldCheckIcon size={12} />} title="Worker runtime">
      <p className="text-[12px] text-maestro-muted m-0">
        Where epic workers run: on the host (default) or in a Docker container. Saved to{" "}
        <span className="font-mono">.claude/maestro.json</span>. Changing it affects only workers started afterwards.
      </p>
      <div className="flex items-center gap-2">
        <select
          aria-label="Worker runtime"
          value={draft.workerRuntime}
          disabled={busy}
          onChange={(e) => setDraft({ ...draft, workerRuntime: e.target.value === "docker" ? "docker" : "host" })}
          className="px-2 py-1 rounded border border-maestro bg-maestro text-[12px]"
        >
          <option value="host">Host (default)</option>
          <option value="docker">Docker</option>
        </select>
        <Button variant="primary" loading={busy} disabled={busy || !dirty} onClick={() => void save()}>
          Save
        </Button>
      </div>
      <label className="flex items-start gap-2 text-[12px] cursor-pointer">
        <input
          type="checkbox"
          role="switch"
          aria-label="Approvals in manager"
          aria-describedby="approvals-in-manager-description"
          checked={draft.approvalsInManager ?? false}
          disabled={busy}
          onChange={(e) => setDraft({ ...draft, approvalsInManager: e.target.checked })}
          className="mt-0.5 accent-maestro-primary cursor-pointer"
        />
        <span>
          Approvals in manager
          <span id="approvals-in-manager-description" className="block text-maestro-muted">
            A worker&apos;s human-review, commit and merge approvals are asked to you in its epic&apos;s manager
            session; the manager relays the question and never answers it. A host worker falls back to asking in its own
            session by itself when its manager is not live. A Docker worker cannot detect a dead manager and may wait at
            the stop, with no timeout: to unblock it, have it run{" "}
            <span className="font-mono">approval-request --unreachable</span> in its own pane. Where manager approval
            covers a worker, its rules apply instead and that command is refused. On the host this is permission-level
            protection (a deny rule and a hook), not the isolation a Docker worker has. Off by default; changing this
            affects only workers started afterwards.
          </span>
        </span>
      </label>
      {docker && (
        <>
          <label className="flex items-start gap-2 text-[12px] cursor-pointer">
            <input
              type="checkbox"
              role="switch"
              aria-label="Manager approval"
              checked={draft.managerApproval}
              disabled={busy}
              onChange={(e) => setDraft({ ...draft, managerApproval: e.target.checked })}
              className="mt-0.5 accent-maestro-primary cursor-pointer"
            />
            <span>
              Manager approval
              <span className="block text-maestro-muted">
                The epic manager approves a docker worker&apos;s stops instead of you; the escalation list still reaches
                you. Changing this affects only workers started afterwards.
              </span>
            </span>
          </label>
          <label className="flex items-start gap-2 text-[12px] cursor-pointer">
            <input
              type="checkbox"
              role="switch"
              aria-label="Code Mode"
              checked={draft.workerCodeMode ?? false}
              disabled={busy}
              onChange={(e) => setDraft({ ...draft, workerCodeMode: e.target.checked })}
              className="mt-0.5 accent-maestro-primary cursor-pointer"
            />
            <span>
              Code Mode
              <span className="block text-maestro-muted">
                Starts a docker worker with Claude Code&apos;s Code Mode on. Its guardrails and approval gates still
                apply to every command it runs. Code Mode needs a full model id: a model alias in the worker model is
                resolved for you, any other value refuses the launch. Off by default; changing this affects only workers
                started afterwards, and a resumed worker keeps the value it started with.
              </span>
            </span>
          </label>
          <div className="flex flex-col">
            {readiness ? (
              <>
                <Row ok={readiness.docker.reachable} label="Docker daemon" detail={readiness.docker.detail} />
                <Row
                  ok={readiness.token.exists}
                  label="Worker token file"
                  detail={readiness.token.exists ? "Found." : `Not found at ${readiness.token.path}`}
                />
              </>
            ) : readinessError ? (
              <div role="alert" className="text-[12px] text-maestro-danger">
                Could not check readiness: {readinessError}
              </div>
            ) : (
              <div className="text-[12px] text-maestro-muted">Checking readiness…</div>
            )}
            <div>
              <Button
                variant="secondary"
                loading={checking}
                disabled={checking}
                onClick={() => void refreshReadiness()}
              >
                Re-check
              </Button>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="secondary"
              loading={imageBusy === "rebuild"}
              disabled={imageBusy !== null}
              onClick={() => void runImage("rebuild")}
            >
              Rebuild worker image
            </Button>
            <Button
              variant="secondary"
              loading={imageBusy === "prune"}
              disabled={imageBusy !== null}
              onClick={() => void runImage("prune")}
            >
              Prune dry run
            </Button>
            <Button
              variant="secondary"
              loading={imageBusy === "prune-real"}
              disabled={imageBusy !== null}
              onClick={() => setConfirmPrune(true)}
            >
              Prune
            </Button>
          </div>
          {confirmPrune && (
            <PruneConfirmDialog
              busy={imageBusy === "prune-real"}
              onCancel={() => setConfirmPrune(false)}
              onConfirm={() => void runRealPrune()}
            />
          )}
          {pruneResult &&
            (pruneResult.report ? (
              <PruneReportCard report={pruneResult.report} />
            ) : (
              <div className="flex flex-col gap-1">
                <div className="text-[12px] text-amber-500">Prune: failed, no report</div>
                <pre className="m-0 p-2 max-h-60 overflow-auto rounded border border-maestro bg-maestro text-[11px] font-mono whitespace-pre-wrap">
                  {pruneResult.output || "(no output)"}
                </pre>
              </div>
            ))}
          {imageResult && (
            <div className="flex flex-col gap-1">
              <div className={`text-[12px] ${imageResult.result.ok ? "text-maestro-success" : "text-amber-500"}`}>
                {imageResult.label}: {imageResult.result.ok ? "succeeded" : "failed"}
              </div>
              <pre className="m-0 p-2 max-h-60 overflow-auto rounded border border-maestro bg-maestro text-[11px] font-mono whitespace-pre-wrap">
                {imageResult.result.output || "(no output)"}
              </pre>
            </div>
          )}
        </>
      )}
    </SettingsCard>
  );
}

/**
 * Worker image tools (`262`): `worker_image` in `maestro.json`, the extra apt packages and the pinned Rust
 * version this project's Docker worker image carries. Main re-validates with `parseWorkerImage` (the same
 * check the launcher uses), rejects with its message, and the card re-renders from the returned value.
 */
function WorkerImageCard({ viewedRoot }: { viewedRoot: string }) {
  const slice = useSettingsSlice<WorkerImageData, { aptText: string; rust: string }>({
    viewedRoot,
    load: () => window.maestro.data.workerImage(),
    save: ({ aptText, rust }) => {
      const apt = wordList(aptText);
      return window.maestro.project.workerImageSetting.set({ apt, rust });
    },
    toDraft: (value) => ({ aptText: value.apt.join(" "), rust: value.rust }),
    isDirty: ({ aptText, rust }, saved) =>
      wordList(aptText).join(" ") !== saved.apt.join(" ") || rust.trim() !== saved.rust,
    what: "worker image tools",
  });

  if (!slice) return null;

  const { saved, draft, setDraft, dirty, busy } = slice;
  const { aptText, rust } = draft;
  const save = () => slice.save();

  return (
    <SettingsCard icon={<ShieldCheckIcon size={12} />} title="Worker image tools">
      <p className="text-[12px] text-maestro-muted m-0">
        Extra tools this project&apos;s Docker worker image needs, saved as{" "}
        <span className="font-mono">worker_image</span> in <span className="font-mono">.claude/maestro.json</span>. Apt
        packages are plain Debian package names (lowercase letters, digits and + - . only), separated by spaces or
        commas. Rust is an exact version such as <span className="font-mono">1.80.0</span>. A change needs a worker
        image rebuild to take effect. Extra node versions (a <span className="font-mono">node</span> list such as{" "}
        <span className="font-mono">["20"]</span>) are set in the file and installed at{" "}
        <span className="font-mono">/opt/node/&lt;version&gt;/bin/node</span>; this card keeps them. A Dockerfile
        fragment (<span className="font-mono">dockerfile</span>: a committed file of RUN, ENV, ARG and{" "}
        <span className="font-mono">COPY --from=&lt;image&gt;</span> lines) is also set in the file; this card shows it
        and keeps it.
      </p>
      <div className="text-[12px]">
        Dockerfile fragment:{" "}
        {saved.dockerfile ? (
          <span className="font-mono" aria-label="Worker image Dockerfile fragment">
            {saved.dockerfile}
          </span>
        ) : (
          <span className="text-maestro-muted">none</span>
        )}
      </div>
      {saved.invalid && (
        <div role="alert" className="text-[12px] text-maestro-danger">
          The stored value is invalid and is not shown: {saved.invalid}
        </div>
      )}
      <div className="flex items-center gap-2">
        <label className="flex items-center gap-2 text-[12px]">
          Apt packages
          <input
            type="text"
            aria-label="Worker image apt packages"
            placeholder="jq g++"
            value={aptText}
            disabled={busy}
            onChange={(e) => setDraft({ ...draft, aptText: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === "Enter") void save();
            }}
            className="w-56 px-2 py-1 rounded border border-maestro bg-maestro text-[12px] font-mono"
          />
        </label>
        <label className="flex items-center gap-2 text-[12px]">
          Rust
          <input
            type="text"
            aria-label="Worker image Rust version"
            placeholder="1.80.0"
            value={rust}
            disabled={busy}
            onChange={(e) => setDraft({ ...draft, rust: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === "Enter") void save();
            }}
            className="w-24 px-2 py-1 rounded border border-maestro bg-maestro text-[12px] font-mono"
          />
        </label>
        <Button variant="primary" loading={busy} disabled={busy || !dirty} onClick={() => void save()}>
          Save
        </Button>
      </div>
    </SettingsCard>
  );
}

/** Names typed into one field, separated by spaces, commas or newlines (apt packages, compose services, plugin ids). */
function wordList(text: string): string[] {
  return text.split(/[\s,]+/).filter(Boolean);
}

/** `285`: `NAME=file` lines to the map the IPC takes; blank lines are skipped, a line with no `=` maps to "". */
function parseCredentialsEnv(text: string): Record<string, string> {
  const env: Record<string, string> = {};
  for (const line of text.split(/\r?\n/)) {
    const t = line.trim();
    if (!t) continue;
    const eq = t.indexOf("=");
    env[(eq < 0 ? t : t.slice(0, eq)).trim()] = eq < 0 ? "" : t.slice(eq + 1).trim();
  }
  return env;
}

function credentialsEnvText(env: Record<string, string>): string {
  return Object.entries(env)
    .map(([name, file]) => `${name}=${file}`)
    .join("\n");
}

/**
 * Worker secrets (`285`): `worker_env_file` and `worker_credentials` in `maestro.json`, temporary credentials
 * for a Docker worker. Main re-validates with `parseWorkerSecrets` (shape, reserved names, a path inside the
 * repository or a task worktree), rejects with its message, and the card re-renders from the returned value.
 * Only paths and variable names are shown: no value from either file reaches the app.
 */
function WorkerSecretsCard({ viewedRoot }: { viewedRoot: string }) {
  const slice = useSettingsSlice<WorkerSecretsData, { envFile: string; dir: string; envText: string }>({
    viewedRoot,
    load: () => window.maestro.data.workerSecrets(),
    save: ({ envFile, dir, envText }) => {
      const credentialsEnv = parseCredentialsEnv(envText);
      return window.maestro.project.workerSecrets.set({
        envFile: envFile.trim(),
        credentialsDir: dir.trim(),
        credentialsEnv,
      });
    },
    toDraft: (value) => ({
      envFile: value.envFile,
      dir: value.credentialsDir,
      envText: credentialsEnvText(value.credentialsEnv),
    }),
    isDirty: ({ envFile, dir, envText }, saved) =>
      envFile.trim() !== saved.envFile ||
      dir.trim() !== saved.credentialsDir ||
      credentialsEnvText(parseCredentialsEnv(envText)) !== credentialsEnvText(saved.credentialsEnv),
    what: "worker secrets",
  });

  if (!slice) return null;

  const { saved, draft, setDraft, dirty, busy } = slice;
  const { envFile, dir, envText } = draft;
  const save = () => slice.save();

  return (
    <SettingsCard icon={<ShieldCheckIcon size={12} />} title="Worker secrets">
      <p className="text-[12px] text-maestro-muted m-0">
        Temporary, least-privilege credentials for a Docker worker, saved as{" "}
        <span className="font-mono">worker_env_file</span> and <span className="font-mono">worker_credentials</span> in{" "}
        <span className="font-mono">.claude/maestro.json</span>. Both paths are absolute or start with{" "}
        <span className="font-mono">~/</span> and must be outside the repository and every task worktree. The env file
        holds <span className="font-mono">NAME=value</span> lines (no <span className="font-mono">export</span>, no
        quotes) and is passed with <span className="font-mono">--env-file</span>. The folder is mounted read-only at{" "}
        <span className="font-mono">/run/maestro-credentials</span>; each <span className="font-mono">NAME=file</span>{" "}
        line sets that variable to the file&apos;s path there, so a file refreshed on the host reaches a running worker.
        Both are read at every launch and resume, with no image rebuild. Every subagent in the container can read these
        variables, and they may appear in kept transcripts.
      </p>
      {saved.invalid && (
        <div role="alert" className="text-[12px] text-maestro-danger">
          The stored value is invalid and is not shown: {saved.invalid}
        </div>
      )}
      <label className="flex items-center gap-2 text-[12px]">
        Env file
        <input
          type="text"
          aria-label="Worker env file"
          placeholder="~/.config/maestro/aws-worker.env"
          value={envFile}
          disabled={busy}
          onChange={(e) => setDraft({ ...draft, envFile: e.target.value })}
          className="w-96 px-2 py-1 rounded border border-maestro bg-maestro text-[12px] font-mono"
        />
      </label>
      <label className="flex items-center gap-2 text-[12px]">
        Credentials folder
        <input
          type="text"
          aria-label="Worker credentials folder"
          placeholder="~/.config/maestro/worker-credentials"
          value={dir}
          disabled={busy}
          onChange={(e) => setDraft({ ...draft, dir: e.target.value })}
          className="w-96 px-2 py-1 rounded border border-maestro bg-maestro text-[12px] font-mono"
        />
      </label>
      <label className="flex items-start gap-2 text-[12px]">
        Variables
        <textarea
          aria-label="Worker credentials variables"
          placeholder="AWS_SHARED_CREDENTIALS_FILE=credentials"
          rows={3}
          value={envText}
          disabled={busy}
          onChange={(e) => setDraft({ ...draft, envText: e.target.value })}
          className="w-96 px-2 py-1 rounded border border-maestro bg-maestro text-[12px] font-mono"
        />
      </label>
      <div>
        <Button variant="primary" loading={busy} disabled={busy || !dirty} onClick={() => void save()}>
          Save
        </Button>
      </div>
    </SettingsCard>
  );
}

/**
 * Worker services (`287`): `worker_services` in `maestro.json`, the compose services of the main checkout's
 * compose file that maestro starts as per-worker sidecars for a Docker worker. Main re-validates the shape with
 * `parseWorkerServices` and rejects with its message; whether each name is a service of that compose file is the
 * launcher's check, at every launch. The card re-renders from the returned value.
 */
function WorkerServicesCard({ viewedRoot }: { viewedRoot: string }) {
  const slice = useSettingsSlice<WorkerServicesData, string>({
    viewedRoot,
    load: () => window.maestro.data.workerServices(),
    save: (servicesText) => {
      const services = wordList(servicesText);
      return window.maestro.project.workerServices.set({ services });
    },
    toDraft: (value) => value.services.join(" "),
    isDirty: (servicesText, saved) => wordList(servicesText).join(" ") !== saved.services.join(" "),
    what: "worker services",
  });

  if (!slice) return null;

  const { saved, draft: servicesText, setDraft: setServicesText, dirty, busy } = slice;
  const save = () => slice.save();

  return (
    <SettingsCard icon={<ShieldCheckIcon size={12} />} title="Worker services">
      <p className="text-[12px] text-maestro-muted m-0">
        Compose services a Docker worker needs (a database, a cache), saved as{" "}
        <span className="font-mono">worker_services</span> in <span className="font-mono">.claude/maestro.json</span>.
        Service names are separated by spaces or commas. The services come from the main checkout&apos;s compose file,
        never the task worktree, so a branch that changes service setup is tested against main&apos;s version until it
        lands. Maestro starts them for each worker before it runs, without published ports, and the worker reaches each
        one by its service name; <span className="font-mono">MAESTRO_WORKER_SERVICES</span> lists them. Takes effect at
        the next launch or resume, with no image rebuild.
      </p>
      {saved.invalid && (
        <div role="alert" className="text-[12px] text-maestro-danger">
          The stored value is invalid and is not shown: {saved.invalid}
        </div>
      )}
      <div className="flex items-center gap-2">
        <label className="flex items-center gap-2 text-[12px]">
          Services
          <input
            type="text"
            aria-label="Worker compose services"
            placeholder="postgres redis"
            value={servicesText}
            disabled={busy}
            onChange={(e) => setServicesText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") void save();
            }}
            className="w-96 px-2 py-1 rounded border border-maestro bg-maestro text-[12px] font-mono"
          />
        </label>
        <Button variant="primary" loading={busy} disabled={busy || !dirty} onClick={() => void save()}>
          Save
        </Button>
      </div>
    </SettingsCard>
  );
}

/**
 * Worker skip plugins (`279`): `worker_skip_plugins` in `maestro.json`, the enabled plugins the Docker worker
 * image leaves out. Main trims, de-duplicates and re-validates with `parseWorkerSkipPlugins` (each id is
 * `name@marketplace`, never the maestro plugin), rejects with its message, and the card re-renders from the
 * returned value. An id no settings file enables is accepted and has no effect, so the card never rejects one.
 */
function WorkerSkipPluginsCard({ viewedRoot }: { viewedRoot: string }) {
  const slice = useSettingsSlice<WorkerSkipPluginsData, string>({
    viewedRoot,
    load: () => window.maestro.data.workerSkipPlugins(),
    save: (pluginsText) => {
      const plugins = wordList(pluginsText);
      return window.maestro.project.workerSkipPlugins.set({ plugins });
    },
    toDraft: (value) => value.plugins.join("\n"),
    isDirty: (pluginsText, saved) => wordList(pluginsText).join(" ") !== saved.plugins.join(" "),
    what: "skipped plugins",
  });

  if (!slice) return null;

  const { saved, draft: pluginsText, setDraft: setPluginsText, dirty, busy } = slice;
  const save = () => slice.save();

  return (
    <SettingsCard icon={<ShieldCheckIcon size={12} />} title="Skipped worker plugins">
      <p className="text-[12px] text-maestro-muted m-0">
        Plugins the Docker worker image leaves out (UI mods, themes, host-only tools), saved as{" "}
        <span className="font-mono">worker_skip_plugins</span> in{" "}
        <span className="font-mono">.claude/maestro.json</span>. One id per line, as{" "}
        <span className="font-mono">name@marketplace</span>. Plugins from <span className="font-mono">@builtin</span>{" "}
        are always left out and need no entry, and the maestro plugin cannot be skipped. An id that no settings file
        enables has no effect. Changing which enabled plugins are skipped changes the image tag, so the next launch asks
        for a rebuild.
      </p>
      {saved.invalid && (
        <div role="alert" className="text-[12px] text-maestro-danger">
          The stored value is invalid and is not shown: {saved.invalid}
        </div>
      )}
      <label className="flex items-start gap-2 text-[12px]">
        Plugins
        <textarea
          aria-label="Plugins skipped in the worker image"
          placeholder="some-theme@some-marketplace"
          rows={3}
          value={pluginsText}
          disabled={busy}
          onChange={(e) => setPluginsText(e.target.value)}
          className="w-96 px-2 py-1 rounded border border-maestro bg-maestro text-[12px] font-mono"
        />
      </label>
      <div>
        <Button variant="primary" loading={busy} disabled={busy || !dirty} onClick={() => void save()}>
          Save
        </Button>
      </div>
    </SettingsCard>
  );
}

/** How the epic worker sessions launch, and what their container holds. */
export default function WorkersSection({ status, viewedRoot }: MaestroSectionProps) {
  if (!status?.installed || !viewedRoot) return null;
  // One key for the whole section: with a key shared by siblings, React leaves old cards on screen.
  return (
    <Fragment key={viewedRoot}>
      <WorkerModelCard viewedRoot={viewedRoot} />
      <WorkerRuntimeCard viewedRoot={viewedRoot} />
      <WorkerImageCard viewedRoot={viewedRoot} />
      <WorkerSecretsCard viewedRoot={viewedRoot} />
      <WorkerServicesCard viewedRoot={viewedRoot} />
      <WorkerSkipPluginsCard viewedRoot={viewedRoot} />
    </Fragment>
  );
}
