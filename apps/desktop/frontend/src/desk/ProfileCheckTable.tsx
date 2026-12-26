import type { ProfileCheck } from "./profileModel";
import { fill, methodsCopy, profileName } from "./strings";
import type { Language } from "./strings";

/** Which methods work from this computer, the best first. */
export function ProfileCheckTable({ checks, language }: { checks: ProfileCheck[]; language: Language }) {
  const c = methodsCopy(language);
  return (
    <>
      <div className="table-scroll">
        <table className="desk-table" aria-label={c.checkTitle}>
          <thead>
            <tr><th>{c.checkMethod}</th><th>{c.checkResult}</th><th>{c.checkDelay}</th><th>{c.checkSpeed}</th></tr>
          </thead>
          <tbody>
            {checks.map((row) => (
              <tr key={row.profile}>
                <th scope="row">
                  {profileName(row.profile) === row.profile ? row.label : profileName(row.profile)}
                  <small>{row.port}/{row.network}</small>
                </th>
                <td className={`desk-check-result ${!row.checked ? "skip" : row.success ? "pass" : "fail"}`}>
                  {!row.checked ? c.checkSkipped : row.success ? c.checkWorks : c.checkFails}
                  {row.checked && !row.success && row.error_code === "timeout" && <small>{c.checkTimeout}</small>}
                </td>
                <td>{row.checked && row.success ? fill(c.checkMs, { n: row.ttfb_ms }) : "—"}</td>
                <td>{row.checked && row.success && row.speed_mbps ? fill(c.checkMbit, { n: row.speed_mbps }) : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p>{c.checkFrom}</p>
      {checks.some((row) => row.checked && !row.success) && <p>{c.checkFailedHint}</p>}
    </>
  );
}
