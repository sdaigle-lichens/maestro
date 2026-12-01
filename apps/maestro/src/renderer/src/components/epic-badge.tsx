/**
 * The epic a task belongs to, as a small badge beside its status and claim badges. Reads only the
 * `epic` slug already on `MaestroTask`; a task in no epic renders nothing, not a placeholder.
 */
export default function EpicBadge({ epic }: { epic?: string }) {
  if (!epic) return null;
  return (
    <span
      data-testid="epic-badge"
      title={`Epic: ${epic}`}
      className="font-mono text-[9px] px-1.5 py-0.5 rounded bg-maestro-soft text-maestro-muted border border-maestro max-w-[140px] truncate"
    >
      {epic}
    </span>
  );
}
