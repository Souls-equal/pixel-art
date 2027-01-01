import { ClipboardPaste, Copy, CopyPlus, Scissors, Trash2, X } from "lucide-react";
import { useI18n } from "../lib/i18n";
import type { Fragment, PasteMode, Selection } from "../lib/selection";
import { cn } from "../utils/cn";

interface Props {
  selection: Selection | null;
  clip: { fragment: Fragment; mode: PasteMode } | null;
  onCopy: () => void;
  onCut: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onPaste: () => void;
  onPasteMode: (mode: PasteMode) => void;
  onClear: () => void;
}

const pill =
  "flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-35";

/**
 * Actions de la sélection, posées au-dessus de la toile : copier / couper /
 * dupliquer / supprimer, et coller devant ou derrière le dessin.
 */
export default function SelectionBar({
  selection,
  clip,
  onCopy,
  onCut,
  onDuplicate,
  onDelete,
  onPaste,
  onPasteMode,
  onClear,
}: Props) {
  const { t } = useI18n();
  if (!selection && !clip) return null;
  const mode = clip?.mode ?? "front";

  return (
    <div className="pointer-events-none absolute inset-x-0 top-2 z-20 flex justify-center px-2">
      <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-1 rounded-xl border border-zinc-700 bg-zinc-900/95 px-2 py-1.5 text-zinc-200 shadow-xl backdrop-blur">
        {selection && (
          <>
            <span className="px-1 text-xs font-semibold tabular-nums text-lime-300">
              {t("{n} cases sélectionnées", { n: selection.count })}
            </span>
            <span className="h-4 w-px bg-zinc-700" />
            <button
              type="button"
              onClick={onCopy}
              title={t("Copier la sélection (Ctrl+C)")}
              className={cn(pill, "text-zinc-200 hover:bg-zinc-800")}
            >
              <Copy className="h-3.5 w-3.5" />
              {t("Copier")}
            </button>
            <button
              type="button"
              onClick={onCut}
              title={t("Couper la sélection (Ctrl+X)")}
              className={cn(pill, "text-zinc-200 hover:bg-zinc-800")}
            >
              <Scissors className="h-3.5 w-3.5" />
              {t("Couper")}
            </button>
            <button
              type="button"
              onClick={onDuplicate}
              title={t("Dupliquer la sélection (Ctrl+D)")}
              className={cn(pill, "text-zinc-200 hover:bg-zinc-800")}
            >
              <CopyPlus className="h-3.5 w-3.5" />
              {t("Dupliquer")}
            </button>
            <button
              type="button"
              onClick={onDelete}
              title={t("Effacer le contenu de la sélection (Suppr)")}
              className={cn(pill, "text-zinc-200 hover:bg-zinc-800")}
            >
              <Trash2 className="h-3.5 w-3.5" />
              {t("Suppr.")}
            </button>
          </>
        )}

        {clip && (
          <>
            {selection && <span className="h-4 w-px bg-zinc-700" />}
            <button
              type="button"
              onClick={onPaste}
              title={t("Coller (Ctrl+V)")}
              className={cn(pill, "bg-lime-400 text-zinc-950 hover:bg-lime-300")}
            >
              <ClipboardPaste className="h-3.5 w-3.5" />
              {t("Coller")}
            </button>
            <div className="flex items-center gap-0.5 rounded-lg bg-zinc-950 p-0.5">
              <button
                type="button"
                aria-pressed={mode === "front"}
                onClick={() => onPasteMode("front")}
                className={cn(
                  pill,
                  mode === "front"
                    ? "bg-lime-400 text-zinc-950"
                    : "text-zinc-300 hover:bg-zinc-800"
                )}
              >
                {t("Devant")}
              </button>
              <button
                type="button"
                aria-pressed={mode === "back"}
                onClick={() => onPasteMode("back")}
                className={cn(
                  pill,
                  mode === "back" ? "bg-lime-400 text-zinc-950" : "text-zinc-300 hover:bg-zinc-800"
                )}
              >
                {t("Derrière")}
              </button>
            </div>
          </>
        )}

        <button
          type="button"
          onClick={onClear}
          title={t("Lâcher la sélection (Échap)")}
          aria-label={t("Lâcher la sélection (Échap)")}
          className={cn(pill, "text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100")}
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
