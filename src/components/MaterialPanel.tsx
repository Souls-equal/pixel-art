import { Ban, Palette, Pipette, ShieldCheck, Trash2, X } from "lucide-react";
import { MATERIALS, type Material } from "../lib/materials";
import { useI18n } from "../lib/i18n";
import { cn } from "../utils/cn";
import { Section, buttonClass } from "./ui";

export interface MaterialVariantsProps {
  /** Une zone est sélectionnée : la variante peut être créée */
  ready: boolean;
  onCreate: (material: Material) => void;
  /** Couleurs qui ne changent jamais, en `#rrggbb` */
  locked: string[];
  /** Couleur courante du pinceau, proposée à l'ajout */
  currentColor: string;
  onAddLocked: () => void;
  onRemoveLocked: (hex: string) => void;
  onClearLocked: () => void;
  /** Cases de la zone non affectée */
  protectedCount: number;
  onProtectSelection: () => void;
  onClearProtect: () => void;
}

/**
 * « Variantes de matériau » : copie la sélection en réécrivant ses couleurs avec
 * le dégradé d'un autre matériau (bois → fer, or → pierre de lune…), pratique
 * pour décliner une texture ou une arme dans tous les matériaux.
 *
 * Deux exceptions évitent de tout recolorer :
 * - des **couleurs conservées** (contour noir, gemme…) qui ne changent jamais ;
 * - une **zone non affectée**, désignée à la sélection, qui garde ses teintes.
 */
export default function MaterialPanel({
  ready,
  onCreate,
  locked,
  currentColor,
  onAddLocked,
  onRemoveLocked,
  onClearLocked,
  protectedCount,
  onProtectSelection,
  onClearProtect,
}: MaterialVariantsProps) {
  const { t } = useI18n();

  return (
    <>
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

      <Section title={t("Couleurs conservées")}>
        <div className="flex flex-wrap items-center gap-1.5">
          {locked.map((hex) => (
            <button
              key={hex}
              type="button"
              onClick={() => onRemoveLocked(hex)}
              title={t("Ne plus conserver {hex}", { hex })}
              className="group relative h-7 w-7 rounded-md ring-1 ring-inset ring-white/20"
              style={{ backgroundColor: hex }}
            >
              <span className="absolute inset-0 flex items-center justify-center rounded-md bg-zinc-950/70 opacity-0 transition-opacity group-hover:opacity-100">
                <X className="h-3.5 w-3.5 text-rose-300" />
              </span>
            </button>
          ))}
          <button
            type="button"
            onClick={onAddLocked}
            title={t("Conserver la couleur active : {hex}", { hex: currentColor })}
            className={cn(buttonClass, "flex items-center gap-1.5 px-2 py-1 text-xs")}
          >
            <Pipette className="h-3.5 w-3.5" />
            <span
              aria-hidden
              className="h-3 w-3 rounded-sm ring-1 ring-inset ring-white/30"
              style={{ backgroundColor: currentColor }}
            />
            {t("Conserver la couleur active")}
          </button>
          {locked.length > 0 && (
            <button
              type="button"
              onClick={onClearLocked}
              title={t("Ne plus conserver aucune couleur")}
              className={cn(buttonClass, "flex items-center gap-1 px-2 py-1 text-xs text-zinc-300")}
            >
              <Trash2 className="h-3.5 w-3.5" />
              {t("Tout")}
            </button>
          )}
        </div>
        <p className="mt-2 flex items-start gap-1.5 text-xs leading-relaxed text-zinc-400">
          <Ban className="mt-0.5 h-3.5 w-3.5 shrink-0 text-zinc-500" />
          {t(
            "Ces couleurs gardent leur teinte dans les variantes : un contour noir, une gemme ou un reflet restent tels quels."
          )}
        </p>
      </Section>

      <Section title={t("Zone non affectée")}>
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            disabled={!ready}
            onClick={onProtectSelection}
            title={
              ready
                ? t("Ne pas recolorer la zone sélectionnée")
                : t("Sélectionnez d'abord une zone à protéger")
            }
            className={cn(buttonClass, "flex items-center justify-center gap-1.5 text-xs")}
          >
            <ShieldCheck className="h-4 w-4" />
            {t("Protéger la sélection")}
          </button>
          <button
            type="button"
            disabled={protectedCount === 0}
            onClick={onClearProtect}
            className={cn(buttonClass, "flex items-center justify-center gap-1.5 text-xs")}
          >
            <Trash2 className="h-4 w-4" />
            {t("Tout déprotéger")}
          </button>
        </div>
        <p className="mt-2 text-xs leading-relaxed text-zinc-400">
          {protectedCount === 0
            ? t(
                "Sélectionnez une zone puis « Protéger la sélection » : elle garde ses couleurs dans les variantes. Les cases protégées sont teintées en ambre sur la toile."
              )
            : t("{n} cases protégées — elles gardent leurs couleurs dans les variantes.", {
                n: protectedCount,
              })}
        </p>
      </Section>
    </>
  );
}
