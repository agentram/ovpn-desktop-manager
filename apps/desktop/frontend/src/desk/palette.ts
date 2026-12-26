export interface PaletteItem {
  id: string;
  label: string;
  detail: string;
  keywords?: string;
}

// paletteResults ranks items for the command palette: a label that starts
// with the query first, then a label that contains it, then any other match.
export function paletteResults<T extends PaletteItem>(query: string, items: T[], limit = 30): T[] {
  const search = query.trim().toLowerCase();
  if (!search) return items.slice(0, limit);
  const ranked: { item: T; rank: number; index: number }[] = [];
  items.forEach((item, index) => {
    const label = item.label.toLowerCase();
    const rest = `${item.id} ${item.detail} ${item.keywords ?? ""}`.toLowerCase();
    const rank = label.startsWith(search) ? 0 : label.includes(search) ? 1 : rest.includes(search) ? 2 : -1;
    if (rank >= 0) ranked.push({ item, rank, index });
  });
  return ranked
    .sort((a, b) => a.rank - b.rank || a.index - b.index)
    .slice(0, limit)
    .map(({ item }) => item);
}

// isPaletteShortcut matches Cmd+K on macOS and Ctrl+K elsewhere.
export function isPaletteShortcut(event: Pick<KeyboardEvent, "key" | "metaKey" | "ctrlKey" | "altKey" | "shiftKey">) {
  return event.key.toLowerCase() === "k" && (event.metaKey || event.ctrlKey) && !event.altKey && !event.shiftKey;
}

/** The same shortcut as people see it on their keyboard. */
export const paletteShortcut = (platform = globalThis.navigator?.userAgent ?? "") => (/Macintosh/.test(platform) ? "⌘K" : "Ctrl K");
