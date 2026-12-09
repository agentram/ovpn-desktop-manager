import { desk } from "./api";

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
export function Empty({
  title,
  body,
  action,
  onAction,
}: {
  title: string;
  body: string;
  action?: string;
  onAction?: () => void;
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
    </section>
  );
}
