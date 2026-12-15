import type { Job } from "./api";

/**
 * Which operations an open panel shows. The end of an operation is reported
 * once: in its panel when the panel is open, otherwise as a notification.
 *
 * Each panel registers the operations it starts and drops them when it
 * closes. A panel that follows its operation itself (it polls faster than the
 * workspace) also says when it has shown the end, so a later poll of the
 * workspace does not report it again.
 */
/** How long a panel's shown end covers the workspace's slower poll. */
const SHOWN_FOR = 30_000;

export class PanelJobs {
  private open = new Map<string, number>();
  /** Ends a panel showed, by when: they wait only for the workspace's next polls. */
  private shown = new Map<string, number>();

  started(id: string) {
    this.open.set(id, (this.open.get(id) ?? 0) + 1);
    this.shown.delete(id);
  }

  /** The panel showed the end of the operation. */
  ended(id: string, now = Date.now()) {
    this.shown.set(id, now);
  }

  /** The panel closed: operations it still followed end with a notification. */
  closed(ids: string[]) {
    for (const id of ids) {
      const count = (this.open.get(id) ?? 0) - 1;
      if (count > 0) this.open.set(id, count);
      else this.open.delete(id);
    }
  }

  /** The finished operations no open panel showed. */
  unseen(finished: Job[], now = Date.now()): Job[] {
    for (const [id, at] of this.shown) if (now - at > SHOWN_FOR) this.shown.delete(id);
    return finished.filter((job) => {
      if (this.open.has(job.id)) return false;
      // An end shown in a panel is reported by the workspace's poll at most once more.
      if (this.shown.delete(job.id)) return false;
      return true;
    });
  }
}

export interface PanelHost {
  started(id: string): void;
  ended(id: string): void;
  closed(ids: string[]): void;
}

/**
 * At most `limit` notifications, newest first. Successes go first when there
 * are too many: they also leave on their own, failures stay until read.
 */
export function trimToasts(toasts: Job[], limit = 3): Job[] {
  const kept = [...toasts];
  for (let index = kept.length - 1; kept.length > limit && index >= 0; index--)
    if (kept[index].state === "succeeded") kept.splice(index, 1);
  return kept.slice(0, limit);
}
