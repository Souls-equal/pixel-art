import {
  Check,
  ClipboardPaste,
  Copy,
  CopyPlus,
  FlipHorizontal2,
  FlipVertical2,
  RotateCw,
  Scissors,
  Trash2,
  X,
} from "lucide-react";
import { useI18n } from "../lib/i18n";
import type { TransformOp } from "../lib/transform";
import type { FloatingObject } from "../lib/floating";
import { fragmentCount, type Fragment, type PasteMode, type Selection } from "../lib/selection";
import { cn } from "../utils/cn";

interface Props {
  selection: Selection | null;
  clip: { fragment: Fragment; mode: PasteMode } | null;
  /** Objet collé en cours de placement (déplaçable, non destructif) */
  float: FloatingObject | null;
  onCopy: () => void;
  onCut: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onPaste: () => void;
  onPasteMode: (mode: PasteMode) => void;
  /** Miroir / quart de tour de l'objet collé ou du contenu de la sélection */
  onTransform: (op: TransformOp) => void;
  onAcceptFloat: () => void;
  onCancelFloat: () => void;
  onClear: () => void;
}

const pill =
  "flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-35";

/**
 * Actions de la sélection, posées au-dessus de la toile : copier / couper /
 * dupliquer / supprimer, miroir et quart de tour, et collage.
 *
 * Un objet collé flotte au-dessus du dessin tant qu'il n'est pas validé : on
 * peut le déplacer, le retourner, le pivoter, puis **Valider** ou le retirer.
 */
export default function SelectionBar({
  selection,
  clip,
  float,
  onCopy,
  onCut,
  onDuplicate,
  onDelete,
  onPaste,
  onPasteMode,
  onTransform,
  onAcceptFloat,
  onCancelFloat,
  onClear,
}: Props) {
  const { t } = useI18n();
  if (!selection && !clip && !float) return null;
  const mode = float?.mode ?? clip?.mode ?? "front";

  const transformButtons = () => (
    <>
      <button
        type="button"
        onClick={() => onTransform("flip-h")}
        title={t("Miroir horizontal de la sélection (Maj+H)")}
        className={cn(pill, "text-zinc-200 hover:bg-zinc-800")}
      >
        <FlipHorizontal2 className="h-3.5 w-3.5" />
        {t("Miroir H")}
      </button>
      <button
        type="button"
        onClick={() => onTransform("flip-v")}
        title={t("Miroir vertical de la sélection (Maj+V)")}
        className={cn(pill, "text-zinc-200 hover:bg-zinc-800")}
      >
        <FlipVertical2 className="h-3.5 w-3.5" />
        {t("Miroir V")}
      </button>
      <button
        type="button"
        onClick={() => onTransform("rotate-cw")}
        title={t("Rotation 90° horaire de la sélection (Maj+R)")}
        className={cn(pill, "text-zinc-200 hover:bg-zinc-800")}
      >
        <RotateCw className="h-3.5 w-3.5" />
        {t("Pivoter")}
      </button>
    </>
  );

  return (
    <div className="pointer-events-none absolute inset-x-0 top-2 z-20 flex justify-center px-2">
      <div className="pointer-events-auto flex max-w-full flex-wrap items-center justify-center gap-1 rounded-xl border border-zinc-700 bg-zinc-900/95 px-2 py-1.5 text-zinc-200 shadow-xl backdrop-blur">
        {float ? (
          <>
            <span className="px-1 text-xs font-semibold tabular-nums text-lime-300">
              {t("Objet collé · {n} cases", { n: fragmentCount(float.fragment) })}
            </span>
            <span className="text-[11px] text-zinc-400 max-sm:hidden">
              {t("glissez-le, Entrée pour valider")}
            </span>
            <span className="h-4 w-px bg-zinc-700" />
            {transformButtons()}
            <span className="h-4 w-px bg-zinc-700" />
            <button
              type="button"
              onClick={onAcceptFloat}
              title={t("Valider l'objet collé (Entrée)")}
              className={cn(pill, "bg-lime-400 text-zinc-950 hover:bg-lime-300")}
            >
              <Check className="h-3.5 w-3.5" strokeWidth={3} />
              {t("Valider")}
            </button>
            <button
              type="button"
              onClick={onCancelFloat}
              title={t("Retirer l'objet collé (Échap) — le dessin reste intact")}
              className={cn(pill, "text-zinc-300 hover:bg-zinc-800 hover:text-rose-300")}
            >
              <Trash2 className="h-3.5 w-3.5" />
              {t("Retirer")}
            </button>
          </>
        ) : selection ? (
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
            <span className="h-4 w-px bg-zinc-700" />
            {transformButtons()}
          </>
        ) : null}

        {clip && (
          <>
            {(selection || float) && <span className="h-4 w-px bg-zinc-700" />}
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
                title={t("Le collage recouvre le dessin")}
                className={cn(
                  pill,
                  mode === "front" ? "bg-lime-400 text-zinc-950" : "text-zinc-300 hover:bg-zinc-800"
                )}
              >
                {t("Devant")}
              </button>
              <button
                type="button"
                aria-pressed={mode === "back"}
                onClick={() => onPasteMode("back")}
                title={t("Le collage ne remplit que les cases vides")}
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
          title={float ? t("Retirer l'objet collé (Échap)") : t("Lâcher la sélection (Échap)")}
          aria-label={float ? t("Retirer l'objet collé (Échap)") : t("Lâcher la sélection (Échap)")}
          className={cn(pill, "text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100")}
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
