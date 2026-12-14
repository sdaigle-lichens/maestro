import type { HTMLAttributes, ReactNode } from "react";

/**
 * The frame every /maestro settings card draws (`313`): a bordered, elevated panel with an uppercase
 * title line. `title` may carry trailing header content (a recheck button pushed right with `ml-auto`).
 * Any other attribute, such as a `data-testid`, goes on the outer panel.
 */
export default function SettingsCard({
  icon,
  title,
  children,
  ...rest
}: { icon?: ReactNode; title: ReactNode; children?: ReactNode } & Omit<
  HTMLAttributes<HTMLDivElement>,
  "title" | "className"
>) {
  return (
    <div {...rest} className="flex flex-col gap-3 p-4 rounded-lg border border-maestro bg-maestro-elevated">
      <div className="text-[11px] font-semibold text-maestro-muted uppercase tracking-wide flex items-center gap-1.5">
        {icon} {title}
      </div>
      {children}
    </div>
  );
}
