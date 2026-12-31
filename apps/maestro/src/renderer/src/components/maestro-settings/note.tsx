import { WarningIcon } from "@phosphor-icons/react";

/** A short warning or error on the `/maestro` page. */
export default function Note({ variant, children }: { variant: "warn" | "error"; children: React.ReactNode }) {
  const tone = variant === "error" ? "bg-red-500/10 text-red-500" : "bg-amber-500/10 text-amber-500";
  return (
    <div className={`flex items-start gap-2 px-3 py-2 rounded-lg text-[12px] ${tone}`}>
      <WarningIcon size={14} className="shrink-0 mt-px" />
      <span className="text-maestro-muted">{children}</span>
    </div>
  );
}
