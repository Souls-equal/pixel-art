import { Eye, EyeOff, FileBox, Trash2, Upload } from "lucide-react";
import { useI18n } from "../lib/i18n";
import { cn } from "../utils/cn";
import { Section, Slider, buttonClass } from "./ui";

/** Réglages du calque de référence, partagés entre les panneaux 2D et 3D */
export interface ReferenceLayer {
  /** Nom du fichier `.glb` importé, ou `null` si aucun calque */
  name: string | null;
  /** Nombre de triangles lus dans le fichier */
  triangles: number;
  /** Opacité du calque à l'écran, en pourcentage */
  opacity: number;
  visible: boolean;
  onChoose: () => void;
  onOpacityChange: (value: number) => void;
  onToggleVisible: () => void;
  onClear: () => void;
}

/**
 * Modèle importé en **calque de fond** : gris translucide derrière le dessin,
 * il sert de repère pour peindre. Il n'est jamais exporté ni modifié.
 */
export default function ReferencePanel(layer: ReferenceLayer) {
  const { t } = useI18n();
  const { name, triangles, opacity, visible } = layer;

  return (
    <Section title={t("Modèle en arrière-plan")}>
      <button
        type="button"
        onClick={layer.onChoose}
        className={cn(buttonClass, "flex w-full items-center justify-center gap-2 text-xs")}
      >
        <Upload className="h-4 w-4" />
        {name ? t("Changer de modèle (.glb)") : t("Importer un modèle (.glb)")}
      </button>

      {name ? (
        <>
          <div className="mt-2 flex items-center gap-2 rounded-lg bg-zinc-950/60 px-2 py-1.5 ring-1 ring-zinc-800">
            <FileBox className="h-3.5 w-3.5 shrink-0 text-lime-400" />
            <span className="min-w-0 flex-1 truncate text-[11px] text-zinc-300" title={name}>
              {name}
            </span>
            <span className="shrink-0 text-[11px] tabular-nums text-zinc-500">
              {t("{n} triangles", { n: triangles.toLocaleString("fr-FR") })}
            </span>
            <button
              type="button"
              onClick={layer.onClear}
              title={t("Retirer le modèle")}
              aria-label={t("Retirer le modèle")}
              className="shrink-0 rounded p-1 text-zinc-500 transition-colors hover:bg-zinc-800 hover:text-rose-400"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="mt-3">
            <Slider
              label={t("Opacité du calque")}
              display={`${opacity} %`}
              min={10}
              max={100}
              step={5}
              value={opacity}
              onChange={layer.onOpacityChange}
            />
          </div>

          <button
            type="button"
            onClick={layer.onToggleVisible}
            aria-pressed={!visible}
            className={cn(buttonClass, "mt-2 flex w-full items-center justify-center gap-2 text-xs")}
          >
            {visible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            {visible ? t("Masquer le calque") : t("Afficher le calque")}
          </button>
        </>
      ) : null}

      <p className="mt-2 text-xs leading-relaxed text-zinc-400">
        {t(
          "Le modèle s'affiche en gris translucide derrière le dessin : il sert de repère pour peindre. Il n'est ni exporté ni modifié par le pinceau."
        )}
      </p>
    </Section>
  );
}
