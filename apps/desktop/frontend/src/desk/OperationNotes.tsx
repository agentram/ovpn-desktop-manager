import { useEffect, useRef } from "react";
import type { Result } from "./api";
import { fill, messages, serverTasksCopy } from "./strings";
import type { Language } from "./strings";
import { operationNotes } from "./serverTasksModel";

/** Lines that Desk does not know, as Core wrote them. */
export function OtherLines({ lines, language }: { lines: string[]; language: Language }) {
  if (!lines.length) return null;
  return (
    <div className="desk-alert warn" role="status">
      <p><strong>{serverTasksCopy(language).otherWarnings}</strong></p>
      {lines.map((line, index) => <p key={index}>{line}</p>)}
    </div>
  );
}

/** What Core warns about after an operation, before its full output: the most important comes first. */
export function OperationNotes({
  result,
  failed,
  language,
  onDeploy,
}: {
  result: Result | null | undefined;
  failed: boolean;
  language: Language;
  onDeploy?: (server: string) => void;
}) {
  const c = serverTasksCopy(language);
  const notes = operationNotes(result?.text, failed);
  const calm = !notes.open.length && !notes.other.length;
  const first = useRef<HTMLDivElement>(null);
  const danger = notes.open.length > 0;
  // In a small window the box would be below the edge, and nobody would see it.
  useEffect(() => {
    if (danger) first.current?.scrollIntoView({ block: "center" });
  }, [danger]);
  return (
    <>
      {notes.open.map(({ server, text }, index) => (
        <div key={text} ref={index ? undefined : first} className="desk-alert danger" role="alert">
          <p><strong>{server ? fill(c.openTitle, { server }) : c.openTitleUnnamed}</strong></p>
          <p>{c.openDetail}</p>
          <details>
            <summary>{messages(language).details}</summary>
            <p>{text}</p>
          </details>
          {server && onDeploy && (
            <button type="button" className="button primary" onClick={() => onDeploy(server)}>{fill(c.openDeploy, { server })}</button>
          )}
        </div>
      ))}
      {notes.returned.map((item) => (
        <div key={item.server} className={`desk-alert ${calm ? "ok" : "warn"}`} role="status">
          <p><strong>{fill(c.returnedTitle, { server: item.server })}</strong></p>
          <p>{c.returnedDetail}</p>
          {item.waiting.length > 0 && <p>{fill(c.returnedWaiting, { names: item.waiting.join(", ") })}</p>}
          {item.subscriptionsMissing && <p>{c.returnedSubscriptions}</p>}
          {item.activationsLost && <p>{c.returnedActivations}</p>}
        </div>
      ))}
      <OtherLines lines={notes.other} language={language} />
    </>
  );
}
