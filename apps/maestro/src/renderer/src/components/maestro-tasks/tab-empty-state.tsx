import type { ReactNode } from "react";

interface TabEmptyStateProps {
  icon: ReactNode;
  title: string;
  children: ReactNode;
}

export default function TabEmptyState({ icon, title, children }: TabEmptyStateProps) {
  return (
    <div className="flex-1 flex flex-col items-center justify-center gap-4 text-center px-6">
      <div className="w-12 h-12 rounded-full bg-maestro-elevated border border-maestro flex items-center justify-center">
        {icon}
      </div>
      <div>
        <p className="text-[13px] font-medium text-maestro mb-1">{title}</p>
        <p className="text-[12px] text-maestro-muted max-w-xs">{children}</p>
      </div>
    </div>
  );
}
