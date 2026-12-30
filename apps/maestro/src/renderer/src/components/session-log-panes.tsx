// `443`: one session's log in its chat view's Log tab: the step list, the framed log and the selected step's detail,
// laid out for the width the tab has (`logPaneLayout`): side by side when wide, the detail under the log when not,
// and the step list only when it fits. Selecting a step in the list or the log selects it everywhere.

import { useMemo, useRef, useState } from "react";
import { usePanelResize, PanelResizeHandle } from "@repo/ui/resizable-panel";
import SessionLogCards from "./session-log-cards";
import SessionLogView from "./session-log-view";
import SessionLogDetail from "./session-log-detail";
import { buildInstances } from "../utils/session-log";
import type { LogPaneLayout } from "../utils/session-log-tail";
import type { SessionLogEntry } from "../utils/maestro-session-log";

interface SessionLogPanesProps {
  entries: SessionLogEntry[];
  layout: LogPaneLayout;
  /** The log is being tailed right now (the framed log's live dot). */
  live: boolean;
  /** Root the log's paths are shown relative to; empty shows them as written. */
  cwd: string;
}

export default function SessionLogPanes({ entries, layout, live, cwd }: SessionLogPanesProps) {
  const [activeId, setActiveId] = useState<number | null>(null);
  const sectionRefs = useRef<Record<number, HTMLDivElement | null>>({});

  const gridRef = useRef<HTMLDivElement>(null);
  const left = usePanelResize({
    initial: 180,
    min: 140,
    max: 400,
    side: "right",
    cssVar: "--log-left-w",
    containerRef: gridRef,
  });
  const right = usePanelResize({
    initial: 320,
    min: 240,
    max: 1120,
    side: "left",
    cssVar: "--log-right-w",
    containerRef: gridRef,
  });

  const instances = useMemo(() => buildInstances(entries), [entries]);
  const activeInstance = instances.find((inst) => inst.id === activeId) ?? null;

  const handleSelect = (id: number): void => {
    setActiveId(id);
    sectionRefs.current[id]?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const view = (
    <SessionLogView
      instances={instances}
      activeId={activeId}
      onSelect={handleSelect}
      sectionRefs={sectionRefs}
      connected={live}
      cwd={cwd}
    />
  );

  if (layout !== "three") {
    // Narrower: the detail goes under the log, and only once a step is selected.
    const logAndDetail = (
      <div className="flex min-h-0 min-w-0 flex-col overflow-hidden">
        <div className="flex min-h-0 flex-1 flex-col">{view}</div>
        {activeInstance ? (
          <div data-testid="session-log-detail-below" className="flex h-2/5 min-h-0 flex-col border-t border-maestro">
            <SessionLogDetail instance={activeInstance} cwd={cwd} />
          </div>
        ) : null}
      </div>
    );
    return (
      <div
        ref={gridRef}
        data-testid="session-log-panes"
        data-layout={layout}
        className="relative grid min-h-0 flex-1 overflow-hidden"
        style={
          layout === "two"
            ? { gridTemplateColumns: "var(--log-left-w) minmax(0, 1fr)", ...left.style }
            : { gridTemplateColumns: "minmax(0, 1fr)" }
        }
      >
        {layout === "two" ? (
          <SessionLogCards instances={instances} activeId={activeId} onSelect={handleSelect} />
        ) : null}
        {logAndDetail}
        {layout === "two" ? (
          <PanelResizeHandle
            onResizeStart={left.onResizeStart}
            className="absolute top-0 bottom-0 z-10"
            style={{ left: "var(--log-left-w)", marginLeft: "-3px" }}
          />
        ) : null}
      </div>
    );
  }

  return (
    <div
      ref={gridRef}
      data-testid="session-log-panes"
      data-layout={layout}
      className="relative grid min-h-0 flex-1 overflow-hidden"
      style={{
        gridTemplateColumns: "var(--log-left-w) minmax(0, 1fr) var(--log-right-w)",
        ...left.style,
        ...right.style,
      }}
    >
      <SessionLogCards instances={instances} activeId={activeId} onSelect={handleSelect} />
      {view}
      <SessionLogDetail instance={activeInstance} cwd={cwd} />

      <PanelResizeHandle
        onResizeStart={left.onResizeStart}
        className="absolute top-0 bottom-0 z-10"
        style={{ left: "var(--log-left-w)", marginLeft: "-3px" }}
      />
      <PanelResizeHandle
        onResizeStart={right.onResizeStart}
        className="absolute top-0 bottom-0 z-10"
        style={{ right: "var(--log-right-w)", marginRight: "-3px" }}
      />
    </div>
  );
}
