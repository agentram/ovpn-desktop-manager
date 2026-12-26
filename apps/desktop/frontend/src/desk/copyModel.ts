import type { CopyStatus } from "./api";

export const MIN_COPY_PASSWORD = 12;

/** What the overview says about copies; nothing while everything is fine. */
export type CopyNotice = "failed" | "folderAway" | "never" | "old";

export function copyNotice(status: CopyStatus | null, servers: number): CopyNotice | null {
  if (!status || !servers) return null;
  if (status.failure && status.failure.code !== "COPY_FOLDER_MISSING") return "failed";
  if (status.failure && status.folderMissing) return "folderAway";
  if (status.due) return status.lastAt ? "old" : "never";
  return null;
}

/** The age of a copy in words of the language: "3 days ago". */
export function copyAge(at: string | undefined, language: string, now = Date.now()): string {
  const time = at ? Date.parse(at) : NaN;
  if (Number.isNaN(time)) return "";
  const minutes = Math.min(0, Math.round((time - now) / 60_000));
  const words = new Intl.RelativeTimeFormat(language, { numeric: "auto" });
  if (minutes > -60) return words.format(minutes, "minute");
  if (minutes > -24 * 60) return words.format(Math.round(minutes / 60), "hour");
  return words.format(Math.round(minutes / (24 * 60)), "day");
}

/** Why a new password cannot be used yet. */
export function passwordProblem(password: string, again: string): "short" | "different" | null {
  if ([...password].length < MIN_COPY_PASSWORD) return "short";
  return password === again ? null : "different";
}

export type TodoKind = "sshKey" | "sshAgent" | "hostKey" | "routing" | "secretKey";

/**
 * What Core lists after a restore, in the terms of Desk. A line that Desk does not know keeps
 * the words of Core.
 */
export function restoreTodo(line: string): { kind?: TodoKind; server?: string; path?: string; text: string } {
  const [, server, rest] = /^(.+?): (.+)$/s.exec(line) ?? [];
  if (server && rest) {
    const key = /^its SSH key is not here\. Copy it to (.+), or run `/.exec(rest);
    if (key) return { kind: "sshKey", server, path: key[1].replace(/^'(.*)'$/, "$1"), text: line };
    if (rest.startsWith("it was opened with a key of the SSH agent")) return { kind: "sshAgent", server, text: line };
    if (rest.startsWith("its host key was not saved")) return { kind: "hostKey", server, text: line };
    if (/^run `.* config validate --server /.test(rest)) return { kind: "routing", server, text: line };
  }
  if (/secret key|XRAYKEEPER_SECRET_KEY/.test(line)) return { kind: "secretKey", text: line };
  return { text: line };
}
