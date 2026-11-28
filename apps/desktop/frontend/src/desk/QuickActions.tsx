import { actionName } from "./i18n";
import type { Language } from "./i18n";
import { operatorCopy } from "./operator";

const quick = [
  { id: "user.add", icon: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0M20 8v6m-3-3h6", description: "addUser", fallback: "Add user" },
  { id: "server.add", icon: "M3 5h18v5H3zM3 14h18v5H3zM6 7.5h.01M6 16.5h.01M10 7.5h7m-7 9h7", description: "addServer", fallback: "Add server" },
  { id: "doctor", icon: "M3 12h4l3-7 4 14 3-7h4", description: "diagnose", fallback: "Run server diagnostics" },
  { id: "user.probe", icon: "M3 8a14 14 0 0 1 18 0M6 12a9 9 0 0 1 12 0m-9 4a4 4 0 0 1 6 0m-3 4h.01", description: "probe", fallback: "Check connection" },
] as const;

export function QuickActions({
  language,
  isAvailable,
  onChoose,
}: {
  language: Language;
  isAvailable: (action: string) => boolean;
  onChoose: (action: string) => void;
}) {
  const t = operatorCopy(language);
  return (
    <section className="desk-quick-actions" aria-label={t.quickActions}>
      <h2>{t.quickActions}</h2>
      <div>
        {quick.map(({ id, icon, description, fallback }) => (
          <button
            key={id}
            aria-labelledby={`desk-quick-${id}`}
            aria-describedby={`desk-quick-copy-${id}`}
            className="desk-quick-action"
            disabled={!isAvailable(id)}
            onClick={() => onChoose(id)}
          >
            <span className="desk-quick-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round"><path d={icon} /></svg>
            </span>
            <span>
              <strong id={`desk-quick-${id}`}>{id === "user.probe" ? t.runProbe : actionName(id, fallback, language)}</strong>
              <small id={`desk-quick-copy-${id}`}>{t[description]}</small>
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}
