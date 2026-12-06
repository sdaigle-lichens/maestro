/** The `max_parallel_workers` input on /maestro: a whole number of at least 1, or an error to show. */
export function parseMaxParallelWorkers(text: string): { ok: true; value: number } | { ok: false; error: string } {
  const t = text.trim();
  if (!/^\d+$/.test(t)) return { ok: false, error: "Enter a whole number of 1 or more." };
  const value = Number(t);
  if (!Number.isSafeInteger(value) || value < 1) return { ok: false, error: "Enter a whole number of 1 or more." };
  return { ok: true, value };
}
