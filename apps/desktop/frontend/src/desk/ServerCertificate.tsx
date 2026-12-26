import { useState } from "react";
import { fill, methodsCopy, profileName, serverTasksCopy } from "./strings";
import { parseCertificate } from "./serverTasksModel";
import type { CertificateResult } from "./serverTasksModel";
import type { ServerTaskProps } from "./ServerSettings";
import { OtherLines } from "./OperationNotes";
import { HYSTERIA2, TLS } from "./profileModel";
import { TaskDialog } from "./TaskDialog";
import { useOperation } from "./useOperation";

const TERMS = "https://letsencrypt.org/repository/";

export function ServerCertificate({ language, servers, server: chosen, profile: waiting, panel, onStarted, onClose, onNext }: ServerTaskProps) {
  const c = serverTasksCopy(language);
  const [name, setName] = useState(chosen ?? "");
  const [accepted, setAccepted] = useState(false);
  const [replace, setReplace] = useState(false);
  const [ignoreDns, setIgnoreDns] = useState(false);
  const [copied, setCopied] = useState(false);
  const [result, setResult] = useState<CertificateResult | null>(null);
  const [text, setText] = useState("");
  const { run, job, busy, error, setError } = useOperation(panel, onStarted);
  const code = error instanceof Error ? error.message : "";
  const server = servers.find((item) => item.name === name);
  const next = result?.next[0];
  const canAddHysteria = !server?.profileOptions?.find((item) => item.name === HYSTERIA2)?.enable.some((reason) => reason.blocks);
  async function get() {
    const values: Record<string, string> = { "accept-terms": "true" };
    if (replace) values.replace = "true";
    if (ignoreDns) values["ignore-dns"] = "true";
    const answer = await run({ action: "server.certificate", values, arguments: [name] });
    if (!answer) return;
    setText(answer.text ?? "");
    setResult(parseCertificate(answer.text ?? ""));
  }
  function goOn() {
    // A connection method waits for this certificate.
    if (waiting) onNext("server.profile.enable", name, waiting);
    else if (next === "switch") onNext("server.profile.switch", name, TLS);
    else if (next) onNext({ init: server?.role === "proxy" ? "server.ha-apply" : "server.init", deploy: "deploy", restart: "restart" }[next], name);
  }
  return (
    <TaskDialog
      title={c.certificateTitle}
      language={language}
      server={name}
      servers={chosen ? undefined : servers}
      onServer={(value) => {
        setName(value);
        setResult(null);
        setError(null);
        setReplace(false);
        setIgnoreDns(false);
      }}
      busy={busy}
      job={job}
      error={error}
      onClose={onClose}
      onSubmit={() => {
        if (result) goOn();
        else if (server && !server.hasDomain) onNext("server.set-domain", name);
        else if (accepted && name && !busy) void get();
      }}
      actions={
        result ? (
          waiting ? <button className="button primary">{fill(methodsCopy(language).continueWith, { name: profileName(waiting) })}</button>
          : next && <button className="button primary">{{ switch: c.doSwitch, init: c.doInit, deploy: c.applyNext, restart: c.doRestart }[next]}</button>
        ) : server && !server.hasDomain ? (
          <button className="button primary">{c.setDomain}</button>
        ) : (
          <button className="button primary" disabled={!accepted || !name || busy}>{c.getCertificate}</button>
        )
      }
    >
      {result ? (
        <>
          <div className="desk-alert ok" role="status">
            <p>{result.until ? fill(c.certificateReady, { date: result.until }) : text}</p>
            {result.foreign && <p>{c.certificateForeign}</p>}
          </div>
          {result.certbot && (
            <div className="desk-alert warn">
              <p>{c.certificateCertbot}</p>
              <code>{result.certbot}</code>
            </div>
          )}
          {result.addresses && <p className="desk-alert warn">{fill(c.certificateAddresses, { addresses: result.addresses })}</p>}
          {result.until && <OtherLines lines={result.other} language={language} />}
          {next && !waiting && <p>{{ switch: c.nextSwitch, init: c.nextInit, deploy: c.nextDeploy, restart: c.nextRestart }[next]}</p>}
          {next === "switch" && !waiting && result.replacesReality && <p className="desk-alert warn">{c.nextSwitchReality}</p>}
          {next === "switch" && !waiting && result.hysteria && canAddHysteria && (
            <button type="button" className="text-button" onClick={() => onNext("server.profile.enable", name, HYSTERIA2)}>{methodsCopy(language).addHysteria}</button>
          )}
        </>
      ) : (
        <>
          <p>{c.certificateIntro}</p>
          <p>{c.certificateNeeds}</p>
          {server && !server.hasDomain ? (
            <p className="desk-alert warn">{c.noDomain}</p>
          ) : !busy && (
            <>
              <div>
                <label className="desk-check">
                  <input type="checkbox" checked={accepted} onChange={(event) => setAccepted(event.target.checked)} />
                  {c.terms}
                </label>
                <small className="desk-check-hint">
                  {c.termsAt}{" "}
                  <button
                    type="button"
                    className="text-button"
                    onClick={() => void navigator.clipboard.writeText(TERMS).then(() => setCopied(true)).catch(() => {})}
                  >
                    {copied ? "✓ " : ""}{c.copyTerms}
                  </button>
                </small>
              </div>
              {(replace || code === "CERTIFICATE_NOT_MANAGED") && (
                <div>
                  <label className="desk-check">
                    <input type="checkbox" checked={replace} onChange={(event) => setReplace(event.target.checked)} />
                    {c.replaceCertificate}
                  </label>
                  <small className="desk-check-hint">{c.replaceHint}</small>
                </div>
              )}
              {(ignoreDns || code === "CERTIFICATE_DOMAIN_ELSEWHERE") && (
                <div>
                  <label className="desk-check">
                    <input type="checkbox" checked={ignoreDns} onChange={(event) => setIgnoreDns(event.target.checked)} />
                    {c.ignoreDns}
                  </label>
                  <small className="desk-check-hint">{c.ignoreDnsHint}</small>
                </div>
              )}
            </>
          )}
        </>
      )}
    </TaskDialog>
  );
}
