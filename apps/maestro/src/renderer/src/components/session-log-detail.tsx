import { logRows, notLoadedSkills } from "../utils/session-log";
import { stripNamespace } from "../utils/text";
import type { Instance } from "../utils/session-log";
import { ContextUsageLine } from "./context-usage";
import InterimSettledRow from "./interim-settled-row";

interface SessionLogDetailProps {
  instance: Instance | null;
  cwd: string;
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="mb-4">
      <div className="text-[12px] font-semibold text-maestro mb-2">{title}</div>
      <div className="text-[12px] text-maestro-muted leading-[1.7]">{children}</div>
    </div>
  );
}

export default function SessionLogDetail({ instance, cwd }: SessionLogDetailProps) {
  if (!instance) {
    return (
      <div className="border-l border-maestro flex items-center justify-center h-full">
        <p className="text-[12px] text-maestro-muted">Select a step to view details</p>
      </div>
    );
  }

  const processLines = logRows(instance.entries, cwd);

  const notLoaded = notLoadedSkills(instance);

  return (
    <div className="border-l border-maestro flex flex-col min-h-0 overflow-hidden">
      {/* Header */}
      <div className="px-4 py-3 border-b border-maestro shrink-0">
        <span className="text-[13px] font-medium text-maestro">Logs: {instance.displayName}</span>
        <ContextUsageLine instance={instance} />
      </div>

      {/* Scrollable detail body */}
      <div className="flex-1 overflow-y-auto px-4 py-4">
        <Section title="Input">
          {instance.input ? (
            <pre className="whitespace-pre-wrap break-words font-mono text-[11px] m-0">{instance.input}</pre>
          ) : (
            <span className="text-maestro-muted italic">No input captured</span>
          )}
          {instance.delivered.length > 0 && (
            <div className="mt-3 flex flex-col gap-2.5">
              {instance.delivered.map((d, i) => (
                <div key={i}>
                  <div className="flex items-center gap-1.5 mb-1">
                    <span className="text-[11px] text-maestro-muted">
                      {d.via === "ack" ? "Acknowledged gap report from " : "Delivered from "}
                      <span className="font-mono text-maestro-muted">@{stripNamespace(d.sender)}</span>
                    </span>
                    <span className="ml-auto text-[9.5px] font-mono uppercase tracking-wide text-maestro-muted">
                      {d.via === "resume" ? "channel · resume" : d.via === "ack" ? "gap · acknowledged" : "channel"}
                    </span>
                  </div>
                  <pre className="whitespace-pre-wrap break-words font-mono text-[11px] m-0 p-2.5 rounded-md bg-(--sunken) border border-maestro">
                    {d.content}
                  </pre>
                </div>
              ))}
            </div>
          )}
        </Section>

        <Section title="Process">
          {processLines.length > 0 ? (
            processLines.map((line, i) =>
              typeof line === "string" ? (
                <div key={i} className="whitespace-pre-wrap break-words font-mono text-[11px]">
                  -{" "}
                  {instance.origin === "main_session" || instance.origin === "transition"
                    ? line
                    : `[${instance.displayName}]: ${line}`}
                </div>
              ) : (
                <div key={i} className="font-mono text-[11px]">
                  <InterimSettledRow row={line} />
                </div>
              )
            )
          ) : (
            <span className="text-maestro-muted italic">No tool calls recorded</span>
          )}
        </Section>

        {instance.loadedSkills && (
          <Section title="Skills">
            {instance.loadedSkills === "unknown" ? (
              <span className="text-maestro-warning">Unknown: the run's transcript could not be read.</span>
            ) : (
              <>
                <div className="mb-2">
                  <div className="text-[11px] text-maestro-muted mb-1">Loaded</div>
                  {instance.loadedSkills.length > 0 ? (
                    <div className="flex flex-wrap gap-1">
                      {instance.loadedSkills.map((id) => (
                        <span
                          key={id}
                          className="inline-flex items-center rounded-full border border-maestro-success-strong text-maestro-success px-2 py-0.5 text-[11px] font-mono"
                        >
                          {stripNamespace(id)}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <span className="italic">None</span>
                  )}
                </div>
                {notLoaded.length > 0 && (
                  <div className="mb-2">
                    <div className="text-[11px] text-maestro-warning mb-1">Offered, not loaded</div>
                    <div className="flex flex-wrap gap-1">
                      {notLoaded.map((id) => (
                        <span
                          key={id}
                          className="inline-flex items-center rounded-full border border-maestro-warning-strong text-maestro-warning px-2 py-0.5 text-[11px] font-mono"
                        >
                          {stripNamespace(id)}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}
          </Section>
        )}

        <Section title="Output">
          {instance.output ? (
            <pre className="whitespace-pre-wrap break-words font-mono text-[11px] m-0">{instance.output}</pre>
          ) : (
            <span className="text-maestro-muted italic">No output captured</span>
          )}
        </Section>
      </div>
    </div>
  );
}
