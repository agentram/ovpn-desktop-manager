import { useState } from "react";
import { invitation, invitationCopy } from "./strings";
import type { Language } from "./strings";

/** Copies a message that a person without experience can follow. */
export function Invitation({ content, language }: { content: string; language: Language }) {
  const t = invitationCopy(language);
  const [target, setTarget] = useState<Language>(language);
  const [copied, setCopied] = useState(false);
  const text = invitation(content, target);
  if (!text) return null;
  return (
    <section className="desk-form" aria-label={t.title}>
      <h3>{t.title}</h3>
      <p>{t.hint}</p>
      <label>
        {t.language}
        <select
          value={target}
          onChange={(event) => {
            setTarget(event.target.value as Language);
            setCopied(false);
          }}
        >
          <option value="en">English</option>
          <option value="ru">Русский</option>
          <option value="zh">中文</option>
        </select>
      </label>
      <button
        className="button primary"
        onClick={() => {
          navigator.clipboard
            .writeText(text)
            .then(() => setCopied(true))
            .catch(() => {});
        }}
      >
        {copied ? t.copied : t.copy}
      </button>
    </section>
  );
}
