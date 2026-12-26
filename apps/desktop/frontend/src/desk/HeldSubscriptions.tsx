import { useState } from "react";
import { copiesCopy } from "./strings";
import type { Language } from "./strings";

/**
 * After a restore Core sends no subscriptions until the person compared the list of users, which is
 * right below. This is the only place in Desk that sends them then.
 */
export function HeldSubscriptions({ language, onSend }: { language: Language; onSend: () => void }) {
  const c = copiesCopy(language);
  const [compared, setCompared] = useState(false);
  return (
    <section className="panel desk-held" aria-labelledby="desk-held-title">
      <h2 id="desk-held-title"><span className="status-dot warn" aria-hidden="true" />{c.heldTitle}</h2>
      <p>{c.heldDetail}</p>
      <div>
        <label className="desk-check">
          <input type="checkbox" checked={compared} onChange={(event) => setCompared(event.target.checked)} />
          {c.heldConfirm}
        </label>
        <button className="button primary" disabled={!compared} onClick={onSend}>{c.heldSend}</button>
      </div>
    </section>
  );
}
