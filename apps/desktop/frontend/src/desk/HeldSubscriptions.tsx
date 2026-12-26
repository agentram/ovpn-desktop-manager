import { useState } from "react";
import { copiesCopy, operatorCopy } from "./strings";
import type { Language } from "./strings";

/**
 * After a restore Core sends no subscriptions until the person compared the list of users, which is
 * right below. `unknown` means that Desk could not check whether they wait.
 */
export function HeldSubscriptions({ language, unknown, onSend, onRetry }: {
  language: Language;
  unknown: boolean;
  onSend: () => void;
  onRetry: () => void;
}) {
  const c = copiesCopy(language);
  const [compared, setCompared] = useState(false);
  return (
    <section className="panel desk-held" aria-labelledby="desk-held-title">
      <h2 id="desk-held-title"><span className="status-dot warn" aria-hidden="true" />{unknown ? c.heldUnknown : c.heldTitle}</h2>
      <p>{unknown ? c.heldUnknownDetail : c.heldDetail}</p>
      <div>
        <Compared language={language} compared={compared} onCompared={setCompared} />
        {unknown && <button className="button" onClick={onRetry}>{operatorCopy(language).tryAgain}</button>}
        <button className="button primary" disabled={!compared} onClick={onSend}>{c.heldSend}</button>
      </div>
    </section>
  );
}

function Compared({ language, compared, onCompared }: { language: Language; compared: boolean; onCompared: (value: boolean) => void }) {
  return (
    <label className="desk-check">
      <input type="checkbox" checked={compared} onChange={(event) => onCompared(event.target.checked)} />
      {copiesCopy(language).heldConfirm}
    </label>
  );
}

/** The same question before any other operation that sends these subscriptions. */
export function HeldConfirm({ unknown, ...rest }: {
  language: Language;
  unknown: boolean;
  compared: boolean;
  onCompared: (value: boolean) => void;
}) {
  const c = copiesCopy(rest.language);
  return (
    <div className="desk-alert warn">
      <p>{unknown ? c.heldUnknownDeploy : c.heldDeploy}</p>
      <Compared {...rest} />
    </div>
  );
}
