import { useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Search, X, type LucideIcon } from "lucide-react";
import { buildCommands, findCommands, type CommandPage } from "./commandIndex";

type Props = { pages: CommandPage[]; icons: Record<string, LucideIcon>; language: "de" | "en"; onOpen: (path: string) => void; onClose: () => void };

/** "What would you like to do?": arrow keys choose, Enter opens, Escape closes. */
export default function CommandSearch({ pages, icons, language, onOpen, onClose }: Props) {
  const de = language === "de";
  const id = useId();
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const commands = useMemo(() => buildCommands(pages), [pages]);
  const results = useMemo(() => findCommands(commands, query), [commands, query]);

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    input.current?.focus();
    return () => before?.focus?.();
  }, []);
  useEffect(() => { list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" }); }, [active]);

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === "Escape") { event.preventDefault(); onClose(); }
    else if (event.key === "Tab") event.preventDefault();
    else if (event.key === "Enter") { event.preventDefault(); if (results[active]) onOpen(results[active].path); }
    else if (results.length && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
      event.preventDefault();
      setActive((active + (event.key === "ArrowDown" ? 1 : results.length - 1)) % results.length);
    }
  };

  const label = de ? "Was möchtest du tun?" : "What would you like to do?";
  return createPortal(
    <div className="nv-layer" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }} onKeyDown={onKeyDown}>
      <div className="nv-search" role="dialog" aria-modal="true" aria-label={label}>
        <div className="nv-search-field">
          <Search aria-hidden="true" />
          <input ref={input} value={query} onChange={(event) => { setQuery(event.target.value); setActive(0); }} placeholder={label} aria-label={label}
            role="combobox" aria-expanded="true" aria-controls={id} aria-activedescendant={results[active] ? `${id}-${active}` : undefined} autoComplete="off" spellCheck={false} />
          <button type="button" onClick={onClose} title={de ? "Schließen" : "Close"} aria-label={de ? "Suche schließen" : "Close search"}><X aria-hidden="true" /></button>
        </div>
        {query.trim() ? null : <p className="nv-search-hint">{de ? "Häufig gebraucht" : "Often used"}</p>}
        <ul ref={list} id={id} role="listbox" aria-label={de ? "Treffer" : "Results"}>
          {results.map((item, index) => {
            const Icon = icons[item.pageId] ?? Search;
            return (
              <li key={item.key} id={`${id}-${index}`} role="option" aria-selected={index === active} onMouseMove={() => { if (index !== active) setActive(index); }} onClick={() => onOpen(item.path)}>
                <span><Icon aria-hidden="true" /></span><div><b>{item.title[language]}</b><small>{item.text[language]}</small></div>
              </li>
            );
          })}
        </ul>
        {results.length ? null : <p className="nv-search-none" role="status">{de ? "Dazu gibt es keinen Treffer. Versuch ein anderes Wort, zum Beispiel „Urlaub“ oder „heute“." : "No match. Try another word, for example “holiday” or “today”."}</p>}
        <footer>{de ? "Pfeiltasten wählen aus, Enter öffnet, Esc schließt" : "Arrow keys choose, Enter opens, Esc closes"}</footer>
      </div>
    </div>,
    document.getElementById("root") ?? document.body,
  );
}
