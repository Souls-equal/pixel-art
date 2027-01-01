import { useState } from "react";
import {
  Ban,
  Check,
  ChevronDown,
  ChevronRight,
  Palette,
  Pencil,
  Pipette,
  Plus,
  RotateCcw,
  ShieldCheck,
  Sun,
  Trash2,
  X,
} from "lucide-react";
import { isHex, newMaterial, type Material } from "../lib/materials";
import { useI18n } from "../lib/i18n";
import { cn } from "../utils/cn";
import { ColorWell, Section, buttonClass, inputClass } from "./ui";

export interface MaterialVariantsProps {
  /** Une zone est sélectionnée : la variante peut être créée */
  ready: boolean;
  onCreate: (material: Material) => void;
  /** Palettes disponibles, modifiables par le joueur */
  materials: Material[];
  onSaveMaterial: (material: Material) => void;
  onDeleteMaterial: (id: string) => void;
  onResetMaterial: (id: string) => void;
  onResetMaterials: () => void;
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
  /** Matériaux déjà appliqués à la sélection : un nouveau clic l'éclaircit */
  lighterIds: Set<string>;
}

/**
 * « Variantes de matériau » : copie la sélection en réécrivant ses couleurs avec
 * le dégradé d'un autre matériau (bois → fer, or → pierre de lune…), pratique
 * pour décliner une texture ou une arme dans tous les matériaux.
 *
 * Les palettes sont **modifiables** : chaque matériau s'ouvre dans un éditeur
 * (nom + cinq tons), on peut en créer d'autres, en supprimer, et rétablir ceux
 * livrés avec l'app.
 *
 * Deux exceptions évitent de tout recolorer :
 * - des **couleurs conservées** (contour noir, gemme…) qui ne changent jamais ;
 * - une **zone non affectée**, désignée à la sélection, qui garde ses teintes.
 */
/** Un bouton de palette : le nom, les cinq tons, et un crayon pour l'éditer */
function PaletteButton({
  material,
  ready,
  lighter,
  compact,
  onCreate,
  onEdit,
}: {
  material: Material;
  ready: boolean;
  lighter: boolean;
  /** Version serrée pour la grille des couleurs classiques */
  compact?: boolean;
  onCreate: (material: Material) => void;
  onEdit: (material: Material) => void;
}) {
  const { t } = useI18n();
  return (
    <div className="relative min-w-0">
      <button
        type="button"
        disabled={!ready}
        onClick={() => onCreate(material)}
        title={
          ready
            ? lighter
              ? t("La zone est déjà en {material} : repasser l'éclaircit d'un ton", {
                  material: t(material.name),
                })
              : t("Copier la sélection aux couleurs : {material}", {
                  material: t(material.name),
                })
            : t("Sélectionnez d'abord une zone à décliner")
        }
        className={cn(
          "group flex w-full flex-col rounded-lg border bg-zinc-800/60 text-left text-xs text-zinc-200 transition-colors",
          compact ? "gap-0.5 px-1 py-1 pr-4 text-[10px]" : "gap-1 py-1.5 pl-2 pr-6",
          lighter
            ? "border-amber-300/60 hover:border-amber-300 hover:bg-zinc-800"
            : "border-zinc-700 hover:border-lime-400/60 hover:bg-zinc-800",
          "disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:border-zinc-700 disabled:hover:bg-zinc-800/60"
        )}
      >
        <span className="flex min-w-0 items-center gap-1 font-semibold">
          {!compact && (
            <Palette
              className={cn("h-3 w-3 shrink-0", lighter ? "text-amber-300" : "text-lime-400")}
            />
          )}
          <span className="truncate">{t(material.name)}</span>
          {lighter && (
            <Sun
              className={cn("ml-auto shrink-0 text-amber-300", compact ? "h-2.5 w-2.5" : "h-3 w-3")}
              aria-label={t("Repasser éclaircit")}
            />
          )}
        </span>
        <span
          aria-hidden
          className="flex h-2.5 w-full overflow-hidden rounded-sm ring-1 ring-inset ring-black/40"
        >
          {material.colors.map((hex, i) => (
            <span key={`${hex}-${i}`} className="h-full flex-1" style={{ backgroundColor: hex }} />
          ))}
        </span>
      </button>
      <button
        type="button"
        onClick={() => onEdit(material)}
        title={t("Modifier le matériau {name}", { name: t(material.name) })}
        aria-label={t("Modifier le matériau {name}", { name: t(material.name) })}
        className={cn(
          "absolute right-0.5 top-0.5 rounded p-0.5 text-zinc-500 transition-colors hover:bg-zinc-900 hover:text-lime-300"
        )}
      >
        <Pencil className={compact ? "h-2.5 w-2.5" : "h-3 w-3"} />
      </button>
    </div>
  );
}

/** Éditeur d'une palette : nom libre et cinq tons */
function PaletteEditor({
  draft,
  canDelete,
  onName,
  onColor,
  onSave,
  onCancel,
  onReset,
  onDelete,
}: {
  draft: Material;
  canDelete: boolean;
  onName: (name: string) => void;
  onColor: (index: number, hex: string) => void;
  onSave: () => void;
  onCancel: () => void;
  onReset: () => void;
  onDelete: () => void;
}) {
  const { t } = useI18n();
  const canSave = draft.name.trim().length > 0 && draft.colors.every(isHex);
  return (
    <div className="mt-2 rounded-lg border border-lime-400/40 bg-zinc-950/60 p-2">
      <label className="block text-[11px] font-semibold text-zinc-300">
        {t("Nom du matériau")}
        <input
          type="text"
          value={draft.name}
          spellCheck={false}
          onChange={(e) => onName(e.target.value)}
          placeholder={t("Matériau")}
          className={cn(inputClass, "mt-1 w-full")}
        />
      </label>
      <p className="mt-2 text-[11px] font-semibold text-zinc-300">{t("Cinq tons, du sombre au clair")}</p>
      <div className="mt-1 flex gap-1.5">
        {draft.colors.map((hex, i) => (
          <div key={i} className="flex-1">
            <ColorWell
              label={t("Ton {n}", { n: i + 1 })}
              value={hex}
              onChange={(c) => onColor(i, c)}
              className="h-7 w-full rounded-md"
            />
          </div>
        ))}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          disabled={!canSave}
          onClick={() => {
            if (canSave) onSave();
          }}
          className={cn(
            "flex items-center gap-1.5 rounded-lg bg-lime-400 px-2 py-1 text-xs font-bold text-zinc-950 transition-colors hover:bg-lime-300 disabled:opacity-40",
            !canSave && "cursor-not-allowed"
          )}
        >
          <Check className="h-3.5 w-3.5" strokeWidth={3} />
          {t("Enregistrer")}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className={cn(buttonClass, "flex items-center gap-1 px-2 py-1 text-xs")}
        >
          <X className="h-3.5 w-3.5" />
          {t("Annuler")}
        </button>
        <button
          type="button"
          onClick={onReset}
          title={t("Revenir aux couleurs d'origine de ce matériau")}
          className={cn(buttonClass, "ml-auto flex items-center gap-1 px-2 py-1 text-xs text-zinc-300")}
        >
          <RotateCcw className="h-3.5 w-3.5" />
          {t("Rétablir")}
        </button>
        {canDelete && (
          <button
            type="button"
            onClick={onDelete}
            title={t("Supprimer ce matériau")}
            className={cn(buttonClass, "flex items-center gap-1 px-2 py-1 text-xs text-rose-300")}
          >
            <Trash2 className="h-3.5 w-3.5" />
            {t("Supprimer")}
          </button>
        )}
      </div>
    </div>
  );
}

/**
 * « Variantes de matériau » : copie la sélection en réécrivant ses couleurs avec
 * le dégradé d'un autre matériau (bois → fer, or → pierre de lune…) ou d'une
 * **couleur classique** (rouge, bleu, cyan…), pratique pour décliner une texture
 * ou une arme dans toutes les palettes.
 *
 * Les palettes sont **modifiables** : chacune s'ouvre dans un éditeur (nom +
 * cinq tons), on peut en créer d'autres, en supprimer, et rétablir celles
 * livrées avec l'app.
 *
 * Deux exceptions évitent de tout recolorer :
 * - des **couleurs conservées** (contour noir, gemme…) qui ne changent jamais ;
 * - une **zone non affectée**, désignée à la sélection, qui garde ses teintes.
 */
export default function MaterialPanel({
  ready,
  onCreate,
  materials,
  onSaveMaterial,
  onDeleteMaterial,
  onResetMaterial,
  onResetMaterials,
  locked,
  currentColor,
  onAddLocked,
  onRemoveLocked,
  onClearLocked,
  protectedCount,
  onProtectSelection,
  onClearProtect,
  lighterIds,
}: MaterialVariantsProps) {
  const { t } = useI18n();
  /** Palette en cours d'édition (nom + tons) */
  const [draft, setDraft] = useState<Material | null>(null);
  /** Les couleurs classiques sont dépliées par défaut */
  const [colorsOpen, setColorsOpen] = useState(true);

  const materialsOnly = materials.filter((m) => m.group !== "color");
  const colorOnly = materials.filter((m) => m.group === "color");

  const edit = (material: Material) =>
    setDraft({ ...material, colors: [...material.colors] });

  const setColor = (index: number, hex: string) =>
    setDraft((prev) =>
      prev ? { ...prev, colors: prev.colors.map((c, i) => (i === index ? hex : c)) } : prev
    );

  /** Une couleur classique se supprime ; un matériau livré se rétablit */
  const canDelete = !!draft && (draft.custom || draft.group === "color");

  return (
    <>
      <Section title={t("Variantes de matériau")}>
        <div className="grid grid-cols-2 gap-1.5">
          {materialsOnly.map((material) => (
            <PaletteButton
              key={material.id}
              material={material}
              ready={ready}
              lighter={ready && lighterIds.has(material.id)}
              onCreate={onCreate}
              onEdit={edit}
            />
          ))}
        </div>

        {draft && draft.group !== "color" && (
          <PaletteEditor
            draft={draft}
            canDelete={canDelete}
            onName={(name) => setDraft({ ...draft, name })}
            onColor={setColor}
            onSave={() => {
              onSaveMaterial({ ...draft, name: draft.name.trim() });
              setDraft(null);
            }}
            onCancel={() => setDraft(null)}
            onReset={() => {
              onResetMaterial(draft.id);
              setDraft(null);
            }}
            onDelete={() => {
              onDeleteMaterial(draft.id);
              setDraft(null);
            }}
          />
        )}

        {colorOnly.length > 0 && (
          <div className="mt-2 rounded-lg border border-zinc-800 bg-zinc-950/40">
            <button
              type="button"
              aria-expanded={colorsOpen}
              onClick={() => setColorsOpen(!colorsOpen)}
              title={t("Déplier ou replier les couleurs classiques")}
              className="flex w-full items-center gap-1.5 rounded-lg px-2 py-1.5 text-[11px] font-semibold text-zinc-300 transition-colors hover:text-lime-300"
            >
              {colorsOpen ? (
                <ChevronDown className="h-3.5 w-3.5 shrink-0" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5 shrink-0" />
              )}
              {t("Couleurs classiques")}
              <span className="ml-auto rounded bg-zinc-800 px-1 tabular-nums text-zinc-400">
                {colorOnly.length}
              </span>
            </button>
            {colorsOpen && (
              <div className="grid grid-cols-3 gap-1 p-1 pt-0">
                {colorOnly.map((material) => (
                  <PaletteButton
                    key={material.id}
                    material={material}
                    ready={ready}
                    lighter={ready && lighterIds.has(material.id)}
                    compact
                    onCreate={onCreate}
                    onEdit={edit}
                  />
                ))}
              </div>
            )}
          </div>
        )}

        {draft && draft.group === "color" && (
          <PaletteEditor
            draft={draft}
            canDelete={canDelete}
            onName={(name) => setDraft({ ...draft, name })}
            onColor={setColor}
            onSave={() => {
              onSaveMaterial({ ...draft, name: draft.name.trim() });
              setDraft(null);
            }}
            onCancel={() => setDraft(null)}
            onReset={() => {
              onResetMaterial(draft.id);
              setDraft(null);
            }}
            onDelete={() => {
              onDeleteMaterial(draft.id);
              setDraft(null);
            }}
          />
        )}

        {ready && materials.some((material) => lighterIds.has(material.id)) && (
          <p className="mt-1.5 rounded-md bg-amber-400/10 px-2 py-1 text-[11px] text-amber-200">
            {t(
              "Zone déjà peinte à ces tons : repasser le matériau l'éclaircit d'un cran, jusqu'au ton le plus clair."
            )}
          </p>
        )}

        <div className="mt-1.5 flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              const fresh = newMaterial(materialsOnly);
              const n = materialsOnly.length + 1;
              setDraft({ ...fresh, name: t("Matériau {n}", { n }) });
            }}
            className={cn(buttonClass, "flex items-center justify-center gap-1.5 text-xs")}
          >
            <Plus className="h-3.5 w-3.5" />
            {t("Nouveau matériau")}
          </button>
          <button
            type="button"
            onClick={() => {
              setDraft(null);
              onResetMaterials();
            }}
            title={t("Revenir aux palettes livrées avec l'app")}
            className={cn(buttonClass, "flex items-center justify-center gap-1.5 text-xs text-zinc-300")}
          >
            <RotateCcw className="h-3.5 w-3.5" />
            {t("Rétablir tout")}
          </button>
        </div>

        <p className="mt-2 text-xs leading-relaxed text-zinc-400">
          {t(
            "La sélection est copiée avec les couleurs du matériau (les ombres et les lumières suivent) : la copie flotte au-dessus du dessin, on la déplace puis on la valide. L'original ne change pas."
          )}
        </p>
        <p className="mt-1 text-xs text-zinc-500">
          {t(
            "Le crayon ouvre les cinq tons d'une palette : renommez-la, changez-les, créez-en d'autres. Tout est enregistré dans ce navigateur."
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
