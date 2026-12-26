import { useEffect, useId, useRef, useState } from "react";
import type { Action } from "./api";
import { actionDescription, actionName, copiesCopy, messages, uiCopy } from "./strings";
import type { Language } from "./strings";
import { commandHelp } from "./operator";
import { paletteResults } from "./palette";
import type { PaletteItem } from "./palette";
import { Icon } from "./Icons";

export type Screen = "overview" | "users" | "servers" | "activity" | "settings" | "copies";
const screens: Exclude<Screen, "copies">[] = ["overview", "users", "servers", "activity", "settings"];

type Entry = PaletteItem & { icon: string; run: () => void };

export function CommandPalette({
  open,
  actions,
  language,
  copies,
  onClose,
  onScreen,
  onAction,
}: {
  open: boolean;
  actions: Action[];
  language: Language;
  /** Desk can make copies of the workspace. */
  copies: boolean;
  onClose: () => void;
  onScreen: (screen: Screen) => void;
  onAction: (action: Action) => void;
}) {
  const t = { ...messages(language), ...uiCopy(language) };
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const listId = useId();
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);

  useEffect(() => {
    if (open) {
      setQuery("");
      setActive(0);
      dialog.current?.showModal();
      input.current?.focus();
    } else dialog.current?.close();
  }, [open]);

  const entries: Entry[] = [
    ...screens.map((screen) => ({
      id: `screen.${screen}`,
      label: t[screen],
      detail: t.goTo,
      icon: screen,
      run: () => onScreen(screen),
    })),
    ...(copies ? [{
      id: "screen.copies",
      label: copiesCopy(language).title,
      detail: t.goTo,
      keywords: "workspace export backup password",
      icon: "settings",
      run: () => onScreen("copies"),
    }] : []),
    ...actions.map((action) => ({
      id: action.id,
      label: actionName(action.id, action.title, language),
      detail: actionDescription(action, language),
      keywords: commandHelp(action),
      icon: "action",
      run: () => onAction(action),
    })),
  ];
  const results = paletteResults(query, entries);
  const selected = Math.min(active, Math.max(results.length - 1, 0));

  function choose(entry: Entry | undefined) {
    if (!entry) return;
    onClose();
    entry.run();
  }

  return (
    <dialog
      ref={dialog}
      className="desk-palette"
      aria-label={t.palette}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === dialog.current) onClose();
      }}
    >
      <div className="desk-palette-search">
        <Icon name="search" />
        <input
          ref={input}
          type="search"
          role="combobox"
          aria-expanded="true"
          aria-controls={listId}
          aria-activedescendant={results[selected] ? `${listId}-${selected}` : undefined}
          aria-label={t.palette}
          placeholder={t.palette}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setActive(0);
          }}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown") {
              event.preventDefault();
              setActive((selected + 1) % Math.max(results.length, 1));
            } else if (event.key === "ArrowUp") {
              event.preventDefault();
              setActive((selected - 1 + results.length) % Math.max(results.length, 1));
            } else if (event.key === "Escape") {
              // A search field would clear itself first; close at once instead.
              event.preventDefault();
              onClose();
            } else if (event.key === "Enter") {
              event.preventDefault();
              choose(results[selected]);
            }
          }}
        />
      </div>
      <ul id={listId} role="listbox" aria-label={t.palette}>
        {results.map((entry, index) => (
          <li
            key={entry.id}
            id={`${listId}-${index}`}
            role="option"
            aria-selected={index === selected}
            onMouseEnter={() => setActive(index)}
            onClick={() => choose(entry)}
          >
            <Icon name={entry.icon} />
            <span>
              <strong>{entry.label}</strong>
              <small>{entry.detail}</small>
            </span>
          </li>
        ))}
        {!results.length && <li className="desk-palette-empty">{t.noActions}</li>}
      </ul>
      <footer>{t.paletteKeys}</footer>
    </dialog>
  );
}
