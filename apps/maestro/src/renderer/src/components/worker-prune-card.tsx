import { useEffect } from "react";
import { TrashIcon } from "@phosphor-icons/react";
import type { PruneReport } from "../../../core/contracts";

/** Bytes as a short human string; null (not readable) is "unknown". */
export function formatBytes(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined || !Number.isFinite(bytes) || bytes < 0) return "unknown";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let value = bytes;
  let unit = 0;
  while (value >= 1000 && unit < units.length - 1) {
    value /= 1000;
    unit += 1;
  }
  return `${unit === 0 ? value : value.toFixed(1)} ${units[unit]}`;
}

/**
 * Confirmation before the real prune. It says plainly that Docker's build cache is shared by every
 * project on this machine, so the next image build of any project starts from scratch.
 */
export function PruneConfirmDialog({
  busy,
  onCancel,
  onConfirm,
}: {
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !busy && onCancel();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, onCancel]);

  return (
    <div
      className="fixed inset-0 bg-black/30 z-50 flex items-center justify-center"
      onClick={() => !busy && onCancel()}
    >
      <div
        role="dialog"
        aria-label="Prune worker images and build cache"
        className="bg-maestro border border-maestro rounded-xl p-5 shadow-xl w-[520px] max-w-[90vw] flex flex-col gap-3"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2 text-[13px] font-semibold text-maestro">
          <TrashIcon size={14} className="text-red-500" />
          Prune worker images and Docker build cache
        </div>
        <p className="text-[12px] text-maestro-muted m-0">
          This removes this project&apos;s old worker images and stopped worker containers (never the current image, an
          image a running container uses, or another project&apos;s image), then clears Docker&apos;s build cache.
        </p>
        <div className="px-3 py-2 rounded-lg text-[12px] bg-amber-500/10 text-maestro-muted">
          Docker&apos;s build cache is shared by every project on this machine, not just this one. After this, the next
          image build of any project starts from scratch (about 5 minutes).
        </div>
        <div className="flex gap-2 justify-end">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="px-3 py-1.5 text-[12px] rounded-lg bg-maestro-elevated border border-maestro text-maestro-muted hover:text-maestro cursor-pointer focus:outline-none disabled:opacity-60 disabled:cursor-not-allowed"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            className="px-3 py-1.5 text-[12px] rounded-lg bg-red-500 text-white cursor-pointer focus:outline-none hover:bg-red-600 disabled:opacity-60 disabled:cursor-not-allowed"
          >
            {busy ? "Pruning…" : "Prune"}
          </button>
        </div>
      </div>
    </div>
  );
}

function Line({ label, value, source }: { label: string; value: string; source?: string }) {
  return (
    <div className="flex items-baseline gap-2 text-[12px]">
      <span className="text-maestro-muted w-36 shrink-0">{label}</span>
      <span className="font-mono text-maestro">{value}</span>
      {source && <span className="text-[11px] text-maestro-muted">({source})</span>}
    </div>
  );
}

/** What a real prune did: removed, space freed, space left, each labelled with where the number comes from. */
export function PruneReportCard({ report }: { report: PruneReport }) {
  if (report.docker !== "ready") {
    return (
      <div role="alert" className="flex flex-col gap-1 text-[12px]">
        <div className="text-amber-500">
          {report.docker === "missing"
            ? "Docker is not installed (the docker command was not found). Nothing was changed."
            : "Docker is not running. Start it and try again. Nothing was changed."}
        </div>
      </div>
    );
  }

  const cache = report.buildCache;
  const cacheText = !cache.requested
    ? "not cleared"
    : !cache.ran
      ? `not cleared${cache.error ? `: ${cache.error}` : ""}`
      : cache.reclaimedBytes === null
        ? "cleared, size unknown"
        : `cleared, ${formatBytes(cache.reclaimedBytes)}`;
  const usage = report.dockerUsage;

  return (
    <div className="flex flex-col gap-1.5 p-3 rounded border border-maestro bg-maestro">
      <div className="text-[12px] font-semibold text-maestro">Prune result</div>
      <Line
        label="Removed"
        value={`${report.removedImages.length} image${report.removedImages.length === 1 ? "" : "s"}, ${report.removedContainers.length} container${report.removedContainers.length === 1 ? "" : "s"}`}
      />
      <Line label="Build cache" value={cacheText} />
      <Line
        label="Space freed"
        value={formatBytes(report.freedBytes)}
        source="images plus build cache, as reported by Docker"
      />
      <Line
        label="Space left"
        value={report.hostFree ? formatBytes(report.hostFree.bytes) : "unknown"}
        source="host disk free space"
      />
      <Line
        label="Docker usage"
        value={`images ${usage.images ?? "unknown"}, containers ${usage.containers ?? "unknown"}, build cache ${usage.buildCache ?? "unknown"}`}
        source="as reported by Docker"
      />
      {report.problems.length > 0 && (
        <ul className="m-0 pl-4 text-[12px] text-amber-500">
          {report.problems.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      )}
      <div className="text-[11px] text-maestro-muted">{report.note}</div>
    </div>
  );
}
