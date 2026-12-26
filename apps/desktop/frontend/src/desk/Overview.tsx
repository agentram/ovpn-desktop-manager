import type { ReactNode } from "react";
import type { Server, User } from "../api";
import type { Job, Snapshot } from "./api";
import type { Language } from "./strings";
import {
  actionName,
  copiesCopy,
  fill,
  messages,
  operationLabel,
  operatorCopy,
  overviewCopy,
  profileName,
  uiCopy,
} from "./strings";
import { countryMark } from "./flag";
import { bytes, timestamp } from "./model";
import { attention, facts, jobTone, MAP_LEGEND, mapLineTone, profileUsage, recentJobs, topology, verdict } from "./overviewModel";
import { Flag } from "./primitives";
import type { AttentionItem, ProfileUsageSummary, TopologyNode } from "./overviewModel";

type Copy = ReturnType<typeof overviewCopy>;

/** Something about the whole workspace that needs the person. */
export interface Notice {
  id: string;
  tone: string;
  title: string;
  text: string;
  label: string;
  run: () => void;
}

export function Overview({
  language,
  snapshot,
  servers,
  users,
  jobs,
  notices,
  onRestore,
  monitor,
  quickActions,
  canChoose,
  onChoose,
  onView,
  onUser,
  onServer,
}: {
  language: Language;
  snapshot: Snapshot;
  servers: Server[];
  users: User[];
  jobs: Job[];
  notices: Notice[];
  /** Offered while there are no servers and no users. */
  onRestore?: () => void;
  monitor: ReactNode;
  quickActions: ReactNode;
  canChoose: (id: string) => boolean;
  onChoose: (id: string, values: Record<string, string>, args?: string[]) => void;
  onView: (view: "users" | "servers" | "activity") => void;
  onUser: (user: User) => void;
  onServer: (server: Server) => void;
}) {
  const t = messages(language);
  const o = overviewCopy(language);
  const c = copiesCopy(language);
  const status = { ...t, ...uiCopy(language), ...operatorCopy(language) } as Record<string, string>;
  const result = verdict(servers, users, snapshot);
  const fact = facts(users, snapshot);
  const items = attention(servers, users, snapshot);
  const map = topology(servers, snapshot);
  const usage = profileUsage(servers, snapshot);
  const issue = result.key === "verdictProblem" || result.key === "verdictIssues";
  const detail = [
    issue ? "" : o[`${result.key}Detail` as keyof Copy],
    result.key === "verdictProblem" && result.servers.length
      ? fill(o.serversDown, { names: result.servers.join(", ") })
      : "",
    result.key === "verdictIssues" && result.servers.length
      ? fill(o.serversDegraded, { names: result.servers.join(", ") })
      : "",
    result.users ? fill(o.usersFailing, { n: result.users }) : "",
    result.missing ? fill(o.usersMissing, { n: result.missing }) : "",
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <>
      <section className={`desk-verdict ${result.tone}`} aria-labelledby="desk-verdict-title">
        <div className="desk-verdict-main">
          <span className={`desk-verdict-dot ${result.tone}`} aria-hidden="true" />
          <div>
            <h1 id="desk-verdict-title">{o[result.key]}</h1>
            <p>{detail}</p>
            {!servers.length && canChoose("server.add") && (
              <div className="desk-first-step">
                <button className="button primary" onClick={() => onChoose("server.add", {})}>＋ {t.addServer}</button>
                {onRestore && <button className="button" onClick={onRestore}>{c.restore}</button>}
                {onRestore && <small>{c.restoreHint}</small>}
              </div>
            )}
          </div>
        </div>
        <dl className="desk-verdict-facts">
          <div>
            <dt>{o.onlineNow}</dt>
            <dd>{fact.online === null ? "—" : `${fact.online}${fact.onlinePartial ? "+" : ""}`}</dd>
          </div>
          <div>
            <dt>{o.trafficWindow}</dt>
            <dd>{bytes(fact.traffic)}</dd>
          </div>
          <div>
            <dt>{o.withAccess}</dt>
            <dd>{fact.withAccess}</dd>
          </div>
        </dl>
        <div className="desk-verdict-monitor">{monitor}</div>
      </section>
      <div className="desk-overview-grid">
        <div className="desk-overview-stack">
          <section className="panel desk-setup" aria-labelledby="desk-setup-title">
            <div className="panel-title">
              <h2 id="desk-setup-title">{o.setup}</h2>
              <small>
                {fill(o.setupSummary, {
                  users: users.length,
                  pools: map.pools.length,
                  servers: servers.length,
                })}
              </small>
            </div>
            {servers.length ? (
              <SetupMap
                copy={o}
                status={status}
                users={users.length}
                online={fact.online}
                map={map}
                onServer={onServer}
              />
            ) : (
              <p className="desk-panel-empty">{o.verdictSetupDetail}</p>
            )}
          </section>
          <section className="panel desk-recent" aria-labelledby="desk-recent-title">
            <div className="panel-title">
              <h2 id="desk-recent-title">{o.recent}</h2>
              <button className="text-button" onClick={() => onView("activity")}>
                {o.allActivity}
              </button>
            </div>
            {jobs.length ? (
              <ol className="desk-recent-list">
                {recentJobs(jobs).map((job) => (
                  <li key={job.id}>
                    <span className={`status-dot ${jobTone(job)}`} aria-hidden="true" />
                    <strong>{actionName(job.action, job.title, language)}</strong>
                    <span>{operationLabel(job.state, language, job.code)}</span>
                    <time dateTime={job.startedAt}>{timestamp(job.startedAt)}</time>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="desk-panel-empty">{t.noActivity}</p>
            )}
          </section>
        </div>
        <section className="panel desk-attention" aria-labelledby="desk-attention-title">
          <div className="panel-title">
            <h2 id="desk-attention-title">{o.attention}</h2>
            <button className="text-button" onClick={() => onView("users")}>
              {o.allUsers}
            </button>
          </div>
          {items.length || notices.length ? (
            <ul className="desk-attention-list">
              {notices.map((notice) => (
                <li key={notice.id}>
                  <span className={`status-dot ${notice.tone}`} aria-hidden="true" />
                  <span>
                    <strong>{notice.title}</strong>
                    <small>{notice.text}</small>
                  </span>
                  <button className="button" onClick={notice.run} aria-label={`${notice.label}: ${notice.title}`}>
                    {notice.label}
                  </button>
                </li>
              ))}
              {items.slice(0, ATTENTION_SHOWN).map((item) => (
                <AttentionRow
                  key={item.id}
                  item={item}
                  copy={o}
                  status={status}
                  canChoose={canChoose}
                  onChoose={onChoose}
                  onUser={onUser}
                  onServer={onServer}
                />
              ))}
            </ul>
          ) : (
            <p className="desk-panel-empty">{o.nothingNeeded}</p>
          )}
          {items.length > ATTENTION_SHOWN && (
            <button className="text-button desk-attention-more" onClick={() => onView("users")}>
              {fill(o.moreAttention, { n: items.length - ATTENTION_SHOWN })}
            </button>
          )}
        </section>
      </div>
      {servers.length > 0 && <ProfileUsagePanel copy={o} usage={usage} />}
      {quickActions}
    </>
  );
}

function ProfileUsagePanel({ copy, usage }: { copy: Copy; usage: ProfileUsageSummary | null }) {
  const names = (servers: Server[]) => servers.map((server) => server.name).join(", ");
  const notes = usage
    ? [
        usage.updateRequired.length ? fill(copy.usageUpdate, { names: names(usage.updateRequired) }) : "",
        usage.unanswered.length ? fill(copy.usageUnanswered, { names: names(usage.unanswered) }) : "",
        usage.connectionsOff.length
          ? fill(copy.usageNoConnections, { names: names(usage.connectionsOff) })
          : "",
      ].filter(Boolean)
    : [];
  const count = (value: number | null) => (value === null ? "—" : String(value));
  return (
    <section className="panel desk-overview-panel desk-usage" aria-labelledby="desk-usage-title">
      <div className="panel-title">
        <h2 id="desk-usage-title">{copy.usage}</h2>
        {usage?.date && <small>{fill(copy.usageDay, { date: usage.date })}</small>}
      </div>
      {!usage ? (
        <p className="desk-panel-empty">{copy.usageOff}</p>
      ) : usage.rows.length ? (
        <div className="table-scroll">
          <table className="desk-table" aria-labelledby="desk-usage-title">
            <thead>
              <tr>
                <th>{copy.usageServer}</th>
                <th>{copy.usageMethod}</th>
                <th>{copy.usageToday}</th>
                <th>{copy.usageTotal}</th>
                <th>{copy.usageConnections}</th>
                <th>{copy.usageBlocked}</th>
                <th>{copy.usageActive}</th>
              </tr>
            </thead>
            <tbody>
              {usage.rows.map((row) => (
                <tr key={`${row.server.id}:${row.profile}`}>
                  <td><Flag country={row.server.country} />{row.server.name}</td>
                  <td>{profileName(row.profile)}</td>
                  <td>{bytes(row.today)}</td>
                  <td>{bytes(row.total)}</td>
                  <td>{count(row.accepted)}</td>
                  <td>{count(row.blocked)}</td>
                  <td>{count(row.activeUsers)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        !notes.length && <p className="desk-panel-empty">{copy.usageNone}</p>
      )}
      {notes.length > 0 && (
        <ul className="desk-usage-notes">
          {notes.map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
      )}
    </section>
  );
}

function AttentionRow({
  item,
  copy,
  status,
  canChoose,
  onChoose,
  onUser,
  onServer,
}: {
  item: AttentionItem;
  copy: Copy;
  status: Record<string, string>;
  canChoose: (id: string) => boolean;
  onChoose: (id: string, values: Record<string, string>, args?: string[]) => void;
  onUser: (user: User) => void;
  onServer: (server: Server) => void;
}) {
  const name = item.server?.name ?? item.user?.username ?? "";
  let text = "";
  let label = copy.open;
  let run = () => (item.server ? onServer(item.server) : item.user && onUser(item.user));
  const action = (id: string, values: Record<string, string>, title: string, args?: string[]) => {
    if (!canChoose(id)) return;
    label = title;
    run = () => onChoose(id, values, args);
  };
  switch (item.reason) {
    case "serverDown":
    case "serverDegraded":
      text = status[String(item.detail)] ?? "";
      // doctor takes the server as an argument; Core rejects it as a named value.
      action("doctor", {}, copy.diagnose, [name]);
      break;
    case "userFailed":
      text = copy.userFailed;
      break;
    case "userMissing":
      text = Number(item.detail) === 1 ? copy.userMissingOne : fill(copy.userMissing, { n: Number(item.detail) });
      break;
    case "userQuota":
      text = fill(copy.quotaLeft, { bytes: bytes(Number(item.detail)) });
      action("user.quota-set", { username: name }, copy.changeLimit);
      break;
    case "userExpiry":
      text =
        item.detail === 0
          ? copy.expiresToday
          : item.detail === 1
            ? copy.expiresInOne
            : fill(copy.expiresIn, { n: Number(item.detail) });
      action("user.expiry-set", { username: name }, copy.extend);
      break;
  }
  return (
    <li>
      <span className={`status-dot ${item.tone}`} aria-hidden="true" />
      <span>
        <strong>{name}</strong>
        <small>{text}</small>
      </span>
      <button className="button" onClick={run} aria-label={`${label}: ${name}`}>
        {label}
      </button>
    </li>
  );
}

const ROW = 60;
const GAP = 14;
/** Attention items on the Overview; the rest are a click away. */
const ATTENTION_SHOWN = 4;

const WIDTH = 760;
const USERS_X = 64;
const ENTRY = { x: 168, w: 210 };
const NODE = { x: 470, w: 286 };

function SetupMap({
  copy,
  status,
  users,
  online,
  map,
  onServer,
}: {
  copy: Copy;
  status: Record<string, string>;
  users: number;
  online: number | null;
  map: ReturnType<typeof topology>;
  onServer: (server: Server) => void;
}) {
  const rowY = (index: number) => 8 + index * (ROW + GAP);
  let row = 0;
  const pools = map.pools.map((pool) => {
    const start = row;
    const rows = Math.max(1, pool.backends.length);
    row += rows;
    const top = rowY(start);
    const height = rows * ROW + (rows - 1) * GAP;
    return {
      ...pool,
      y: top + height / 2,
      backends: pool.backends.map((node, index) => ({ node, y: rowY(start + index) + ROW / 2 })),
    };
  });
  const direct = map.direct.map((node, index) => ({ node, y: rowY(row + index) + ROW / 2 }));
  const rows = Math.max(row + map.direct.length, 2);
  const body = rowY(rows) - GAP + 8;
  const height = body + 34;
  const usersY = body / 2 - 10;
  const curve = (x1: number, y1: number, x2: number, y2: number) => {
    const mid = (x1 + x2) / 2;
    return `M${x1},${y1} C${mid},${y1} ${mid},${y2} ${x2},${y2}`;
  };
  const box = (node: TopologyNode, x: number, w: number, y: number, subtitle: string) => {
    const open = () => onServer(node.server);
    return (
      <g
        key={`${x}-${node.server.id}`}
        className={`desk-map-node ${node.tone} ${node.linked === false ? "off" : ""}`}
        transform={`translate(${x},${y - ROW / 2})`}
        role="button"
        tabIndex={0}
        aria-label={`${node.server.name}: ${subtitle}`}
        onClick={open}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            open();
          }
        }}
      >
        <rect width={w} height={ROW} rx={12} />
        <circle cx={18} cy={22} r={4.5} className="desk-map-dot" />
        <text x={32} y={27} className="desk-map-name">
          {[countryMark(node.server.country), clip(node.server.name, w > 240 ? 28 : 20)].filter(Boolean).join(" ")}
        </text>
        <text x={18} y={46} className="desk-map-sub">
          {clip(subtitle, w > 240 ? 40 : 28)}
        </text>
      </g>
    );
  };
  const serverLine = (node: TopologyNode) =>
    node.linked === false
      ? copy.outOfPool
      : node.tone === "ok"
        ? node.server.profiles.map(profileName).join(" · ")
        : (status[node.status] ?? "");
  const legendLabel = { ok: copy.legendOk, warn: copy.legendWarn, danger: copy.legendDown, off: copy.legendIdle };
  let legendX = 0;
  const legend = MAP_LEGEND.map((tone) => {
    const label = legendLabel[tone];
    const x = legendX;
    legendX += 30 + textWidth(label) + 24;
    return { tone, label, x };
  });
  return (
    <svg
      className="desk-map"
      viewBox={`0 0 ${WIDTH} ${height}`}
      role="group"
      aria-label={copy.setup}
    >
      {pools.map((pool) => (
        <g key={`lines-${pool.entry.server.id}`}>
          <path className={`desk-map-line ${mapLineTone(pool.entry)}`} d={curve(USERS_X + 34, usersY, ENTRY.x, pool.y)} />
          {pool.backends.map(({ node, y }) => (
            <path
              key={node.server.id}
              className={`desk-map-line ${mapLineTone(node)}`}
              d={curve(ENTRY.x + ENTRY.w, pool.y, NODE.x, y)}
            />
          ))}
        </g>
      ))}
      {direct.map(({ node, y }) => (
        <path
          key={`line-${node.server.id}`}
          className={`desk-map-line direct ${mapLineTone(node)}`}
          d={curve(USERS_X + 34, usersY, NODE.x, y)}
        />
      ))}
      <g className="desk-map-users" transform={`translate(${USERS_X},${usersY})`}>
        <circle r={34} />
        <text y={8} className="desk-map-count">{users}</text>
        <text y={54} className="desk-map-sub">{copy.users}</text>
        {online !== null && (
          <text y={72} className="desk-map-sub">{fill(copy.online, { n: online })}</text>
        )}
      </g>
      {pools.map((pool) => {
        const linked = pool.backends.filter(({ node }) => node.linked !== false);
        const up = linked.filter(({ node }) => node.tone === "ok").length;
        return box(
          pool.entry,
          ENTRY.x,
          ENTRY.w,
          pool.y,
          `${copy.haEntry} · ${fill(copy.inPool, { up, total: linked.length })}`,
        );
      })}
      {pools.flatMap((pool) =>
        pool.backends.map(({ node, y }) => box(node, NODE.x, NODE.w, y, serverLine(node))),
      )}
      {direct.map(({ node, y }) => box(node, NODE.x, NODE.w, y, serverLine(node)))}
      <g className="desk-map-legend" transform={`translate(0,${height - 8})`}>
        {legend.map(({ tone, label, x }) => (
          <g key={tone} data-tone={tone}>
            <path className={`desk-map-line ${tone}`} d={`M${x},-4 H${x + 22}`} />
            <text x={x + 30} y={0}>{label}</text>
          </g>
        ))}
      </g>
    </svg>
  );
}

/** Rough width of 12px legend text: wide for CJK, narrow for Latin and Cyrillic. */
function textWidth(text: string) {
  return [...text].reduce((width, char) => width + (/[\u3000-\u9fff\uff00-\uffef]/.test(char) ? 12 : 7), 0);
}

function clip(text: string, length: number) {
  return text.length > length ? `${text.slice(0, length - 1)}…` : text;
}
