import type { Server } from "../api";
import { desk } from "./api";
import type { Snapshot } from "./api";
import type { Language } from "./strings";
import { messages, profileName, uiCopy, operatorCopy } from "./strings";
import { timestamp } from "./model";
import { serverSignal } from "./haModel";
import { Signal, Empty } from "./primitives";

export function Servers({
  language,
  servers,
  snapshot,
  onOpen,
  onAdd,
}: {
  language: Language;
  servers: Server[];
  snapshot: Snapshot;
  onOpen: (server: Server) => void;
  onAdd: () => void;
}) {
  const t = messages(language);
  if (!servers.length)
    return (
      <Empty
        title={t.noServers}
        body={t.emptyServers}
        action={t.addServer}
        onAction={onAdd}
      />
    );
  return (
    <div className="desk-server-grid">
      {servers.map((server) => {
        const live = snapshot.servers.find((row) => row.serverId === server.id);
        const status = serverSignal(
          server,
          snapshot.running ? live : undefined,
        );
        const passed =
          live?.users.reduce((sum, user) => sum + user.routesPassed, 0) ?? 0;
        const expected =
          live?.users.reduce((sum, user) => sum + user.routesTotal, 0) ?? 0;
        return (
          <button
            key={server.id}
            className="panel desk-server-card"
            onClick={() => onOpen(server)}
          >
            <div>
              <span className="desk-server-symbol">▤</span>
              <Signal
                text={{ ...t, ...uiCopy(language), ...operatorCopy(language) }[status.key]}
                tone={status.tone}
              />
            </div>
            <h2>{server.name}</h2>
            <p>
              {server.role === "proxy" ? "Proxy" : "Xray"} ·{" "}
              {server.xrayVersion}
            </p>
            <div className="desk-profile-pills">
              {server.profiles.map((profile) => (
                <span key={profile}>{profileName(profile)}</span>
              ))}
            </div>
            <dl>
              <dt>{t.coverage}</dt>
              <dd>
                {passed} / {expected}
              </dd>
              <dt>{t.lastCheck}</dt>
              <dd>{timestamp(live?.checkedAt)}</dd>
            </dl>
            <span className="text-button">{t.details} →</span>
          </button>
        );
      })}
    </div>
  );
}
