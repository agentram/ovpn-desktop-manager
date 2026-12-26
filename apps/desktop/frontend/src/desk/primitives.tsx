import { desk } from "./api";
import { countryMark, countryName } from "./flag";

export function Signal({
  text,
  tone = "neutral",
}: {
  text: string;
  tone?: string;
}) {
  return (
    <span className={`desk-signal ${tone}`}>
      <span className={`status-dot ${tone}`} />
      <span className="desk-signal-label">{text}</span>
    </span>
  );
}
/** The country flag before a server name; nothing while the country is unknown. */
export function Flag({ country }: { country?: string }) {
  const mark = countryMark(country);
  if (!country || !mark) return null;
  const name = countryName(country, document.documentElement.lang || "en");
  return (
    <>
      <span className={`desk-flag ${mark === country ? "code" : ""}`} role="img" aria-label={name} title={name}>
        {mark}
      </span>{" "}
    </>
  );
}
export function Empty({
  title,
  body,
  action,
  onAction,
  other,
  onOther,
}: {
  title: string;
  body: string;
  action?: string;
  onAction?: () => void;
  /** A second way on, less prominent. */
  other?: string;
  onOther?: () => void;
}) {
  return (
    <section className="panel desk-empty">
      <span className="desk-empty-ring" />
      <h2>{title}</h2>
      <p>{body}</p>
      {action && (
        <button className="button primary" onClick={onAction}>
          {action}
        </button>
      )}
      {onOther && <button className="button" onClick={onOther}>{other}</button>}
    </section>
  );
}
