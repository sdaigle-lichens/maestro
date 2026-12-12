import { CheckCircleIcon, CircleDashedIcon, LockIcon, RecordIcon } from "@phosphor-icons/react";
import type { MaestroTask, TaskStatus } from "../../utils/maestro-tasks";

const STATUS_META: Record<TaskStatus, { Icon: typeof CheckCircleIcon; cls: string; label: string }> = {
  done: { Icon: CheckCircleIcon, cls: "text-emerald-500", label: "Done" },
  ready: { Icon: RecordIcon, cls: "text-sky-500", label: "Ready" },
  blocked: { Icon: CircleDashedIcon, cls: "text-maestro-muted", label: "Blocked" },
};

export function StatusBadge({ status }: { status: TaskStatus }) {
  const { Icon, cls, label } = STATUS_META[status];
  return (
    <span className={`inline-flex items-center gap-1 text-[10px] font-medium ${cls}`} title={label}>
      <Icon size={12} /> {label}
    </span>
  );
}

/** Relative time since an ISO timestamp, e.g. "5m ago". Mirrors `session-resume.tsx`'s `ago`. */
function ago(iso: string): string {
  const ms = new Date(iso).getTime();
  if (!ms) return "unknown";
  const secs = Math.max(0, Math.round((Date.now() - ms) / 1000));
  if (secs < 60) return "just now";
  const mins = Math.round(secs / 60);
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  return `${days}d ago`;
}

/**
 * A claim is an overlay on `ready`/`blocked`/`done`, never a status of its own (066) — so this is a
 * second badge beside `StatusBadge`, not a branch inside it. `live` and dead render distinctly: a
 * dead claim is real transient state (the one read before `readClaims` reaps it), not an error, so
 * it stays visible rather than disappearing — just dimmed and named as expiring.
 */
export function ClaimBadge({ claim }: { claim: NonNullable<MaestroTask["claim"]> }) {
  const who = `${claim.sessionId.slice(0, 8)} · ${ago(claim.claimedAt)}`;
  if (claim.live) {
    return (
      <span
        className="inline-flex items-center gap-1 text-[10px] font-medium text-amber-500"
        title={`Claimed by session ${claim.sessionId}, ${ago(claim.claimedAt)}`}
      >
        <LockIcon size={12} /> Claimed by {who}
      </span>
    );
  }
  return (
    <span
      className="inline-flex items-center gap-1 text-[10px] font-medium text-maestro-muted opacity-60"
      title={`Claim by session ${claim.sessionId} is expiring, claimed ${ago(claim.claimedAt)} — about to be released`}
    >
      <LockIcon size={12} /> Claim expiring · {who}
    </span>
  );
}
