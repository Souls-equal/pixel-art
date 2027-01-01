import { Palette } from "lucide-react";
import { MATERIALS, type Material } from "../lib/materials";
import { useI18n } from "../lib/i18n";
import { cn } from "../utils/cn";
import { Section } from "./ui";

interface Props {
  /** Une zone est sélectionnée : la variante peut être créée */
  ready: boolean;
  onCreate: (material: Material) => void;
}

/**
 * « Variantes de matériau » : copie la sélection en réécrivant ses couleurs
 * avec le dégradé d'un autre matériau (bois → fer, or → pierre de lune…),
 * pratique pour décliner une texture ou une arme dans tous les matériaux.
 */
export default function MaterialPanel({ ready, onCreate }: Props) {
  const { t } = useI18n();

  return (
    <Section title={t("Variantes de matériau")}>
      <div className="grid grid-cols-2 gap-1.5">
        {MATERIALS.map((material) => (
          <button
            key={material.id}
            type="button"
            disabled={!ready}
            onClick={() => onCreate(material)}
            title={
              ready
                ? t("Copier la sélection aux couleurs : {material}", { material: t(material.name) })
                : t("Sélectionnez d'abord une zone à décliner")
            }
            className={cn(
              "group flex flex-col gap-1 rounded-lg border border-zinc-700 bg-zinc-800/60 px-2 py-1.5 text-left text-xs text-zinc-200 transition-colors",
              "hover:border-lime-400/60 hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:border-zinc-700 disabled:hover:bg-zinc-800/60"
            )}
          >
            <span className="flex items-center gap-1.5 font-semibold">
              <Palette className="h-3 w-3 shrink-0 text-lime-400" />
              <span className="truncate">{t(material.name)}</span>
            </span>
            <span aria-hidden className="flex h-3 w-full overflow-hidden rounded-sm ring-1 ring-inset ring-black/40">
              {material.colors.map((hex) => (
                <span key={hex} className="h-full flex-1" style={{ backgroundColor: hex }} />
              ))}
            </span>
          </button>
        ))}
      </div>
      <p className="mt-2 text-xs leading-relaxed text-zinc-400">
        {t(
          "La sélection est copiée avec les couleurs du matériau (les ombres et les lumières suivent) : la copie flotte au-dessus du dessin, on la déplace puis on la valide. L'original ne change pas."
        )}
      </p>
    </Section>
  );
}
