import { useMemo, useRef, useState } from "react";
import { Search, X } from "lucide-react";
import { searchItems, type BloxdItem } from "../lib/bloxdItems";
import { useI18n } from "../lib/i18n";
import { cn } from "../utils/cn";
import { inputClass } from "./ui";

interface Props {
  /** Item choisi : l'appelant applique les noms de texture et de modèle */
  onPick: (item: BloxdItem) => void;
  className?: string;
}

/**
 * Recherche d'un item Bloxd : on tape un nom, la liste propose les items du
 * pack par défaut (texture `.png` et/ou modèle `.glb`), et un clic applique
 * les noms exacts des deux fichiers.
 */
export default function ItemPicker({ onPick, className }: Props) {
  const { t } = useI18n();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const results = useMemo(
    () => (open ? searchItems(query, 8) : []),
    [open, query]
  );

  const choose = (item: BloxdItem) => {
    onPick(item);
    setQuery("");
    setOpen(false);
    setActive(0);
    inputRef.current?.blur();
  };

  return (
    <div className={cn("relative", className)}>
      <div className="relative">
        <Search className="pointer-events-none absolute left-1.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
        <input
          ref={inputRef}
          type="text"
          role="combobox"
          aria-expanded={open && results.length > 0}
          aria-autocomplete="list"
          aria-label={t("Rechercher un item ou un bloc Bloxd")}
          placeholder={t("Item ou bloc (AK-47…)")}
          title={t(
            "Chercher un item ou un bloc de Bloxd : le choisir remplit le nom de la texture et celui du modèle."
          )}
          value={query}
          spellCheck={false}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
            setActive(0);
          }}
          onFocus={() => {
            setOpen(true);
            setActive(0);
          }}
          onBlur={() => {
            // Le temps que le clic sur une suggestion passe
            window.setTimeout(() => setOpen(false), 120);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setOpen(true);
              setActive((i) => Math.min(results.length - 1, i + 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setActive((i) => Math.max(0, i - 1));
            } else if (e.key === "Enter" && results.length > 0) {
              e.preventDefault();
              choose(results[Math.min(active, results.length - 1)]);
            } else if (e.key === "Escape") {
              setOpen(false);
              e.stopPropagation();
            }
          }}
          className={cn(inputClass, "h-7 w-full pl-6 pr-6 text-[11px]")}
        />
        {query !== "" && (
          <button
            type="button"
            onClick={() => {
              setQuery("");
              setOpen(false);
              inputRef.current?.focus();
            }}
            aria-label={t("Effacer la recherche")}
            className="absolute right-1 top-1/2 -translate-y-1/2 rounded p-0.5 text-zinc-500 hover:text-zinc-200"
          >
            <X className="h-3 w-3" />
          </button>
        )}
      </div>

      {open && results.length > 0 && (
        <ul
          role="listbox"
          aria-label={t("Items Bloxd")}
          className="absolute left-0 right-0 top-full z-30 mt-1 max-h-56 overflow-y-auto rounded-lg border border-zinc-700 bg-zinc-900 py-1 shadow-xl shadow-black/40"
        >
          {results.map((item, i) => (
            <li key={item.key} role="option" aria-selected={i === active}>
              <button
                type="button"
                title={`textures/${item.texture}.png + models/${item.model}.glb`}
                onMouseDown={(e) => e.preventDefault()}
                onMouseEnter={() => setActive(i)}
                onClick={() => choose(item)}
                className={cn(
                  "flex w-full items-center gap-1 px-2 py-1 text-left text-[11px]",
                  i === active ? "bg-lime-400/15 text-lime-200" : "text-zinc-200 hover:bg-zinc-800"
                )}
              >
                <span className="min-w-0 flex-1 truncate">{item.name}</span>
                {item.kind === "block" && (
                  <span
                    className="shrink-0 rounded bg-zinc-800 px-1 text-[9px] font-semibold uppercase text-zinc-400"
                    title={t("Bloc")}
                  >
                    {t("bloc")}
                  </span>
                )}
                {item.hasTexture && (
                  <span
                    className="shrink-0 rounded bg-zinc-800 px-1 text-[9px] font-semibold uppercase text-zinc-400"
                    title={t("Texture .png disponible")}
                  >
                    png
                  </span>
                )}
                {item.hasModel && (
                  <span
                    className="shrink-0 rounded bg-lime-400/20 px-1 text-[9px] font-semibold uppercase text-lime-300"
                    title={t("Modèle .glb disponible")}
                  >
                    glb
                  </span>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
      {open && query !== "" && results.length === 0 && (
        <p className="absolute left-0 right-0 top-full z-30 mt-1 rounded-lg border border-zinc-700 bg-zinc-900 px-2 py-1 text-[11px] text-zinc-400 shadow-xl">
          {t("Aucun item ne correspond")}
        </p>
      )}
    </div>
  );
}
