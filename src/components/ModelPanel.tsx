import {
  Box,
  ClipboardPaste,
  Copy,
  FileArchive,
  Layers,
  Palette,
  Plus,
  Sparkles,
  TriangleAlert,
} from "lucide-react";
import type { ResizeMode } from "../lib/art";
import { MAX_THICKNESS, type ModelColorSource, type ModelMesh } from "../lib/model3d";
import type { ReliefStamp } from "../lib/reliefClipboard";
import { useI18n } from "../lib/i18n";
import { cn } from "../utils/cn";
import ZoneSizeForm from "./ZoneSizeForm";
import { Section, Segmented, Slider, Toggle, buttonClass, inputClass } from "./ui";

const PRESETS = [1, 2, 3, 4, 6, 8];

interface Props {
  width: number;
  height: number;
  onResize: (width: number, height: number, mode: ResizeMode) => void;
  thickness: number;
  onThicknessChange: (v: number) => void;
  reliefMax: number;
  onReliefMaxChange: (v: number) => void;
  onRelief: () => void;
  /** Décalage global du relief, en px (négatif = amincir) */
  reliefShift: number;
  onReliefShiftChange: (v: number) => void;
  onShiftRelief: () => void;
  /** Relief copié depuis un autre modèle (presse-papiers) */
  reliefClip: ReliefStamp | null;
  onCopyRelief: () => void;
  onPasteRelief: () => void;
  colorSource: ModelColorSource;
  onColorSourceChange: (v: ModelColorSource) => void;
  stats: ModelMesh["stats"];
  cull: boolean;
  onCullChange: (v: boolean) => void;
  /** Nom du modèle `.glb` */
  fileName: string;
  onFileNameChange: (v: string) => void;
  /** Nom de la texture `.png` du pack */
  textureName: string;
  onTextureNameChange: (v: string) => void;
  /** Nom du dossier du pack dans l'archive */
  packName: string;
  onPackNameChange: (v: string) => void;
  onExport: () => void;
  /** Archive ZIP de toutes les créations : textures + modèles */
  onExportPack: () => void;
  onExtrudeAll: () => void;
  onFlattenAll: () => void;
}

export default function ModelPanel({
  width,
  height,
  onResize,
  thickness,
  onThicknessChange,
  reliefMax,
  onReliefMaxChange,
  onRelief,
  reliefShift,
  onReliefShiftChange,
  onShiftRelief,
  reliefClip,
  onCopyRelief,
  onPasteRelief,
  colorSource,
  onColorSourceChange,
  stats,
  cull,
  onCullChange,
  fileName,
  onFileNameChange,
  textureName,
  onTextureNameChange,
  packName,
  onPackNameChange,
  onExport,
  onExportPack,
  onExtrudeAll,
  onFlattenAll,
}: Props) {
  const { lang, t } = useI18n();
  return (
    <div>
      <Section title={t("Taille de la zone")}>
        <ZoneSizeForm width={width} height={height} onResize={onResize} />
      </Section>

      <Section title={t("Épaisseur à appliquer")}>
        <Slider
          label={t("Épaisseur")}
          display={`${thickness} px`}
          min={1}
          max={MAX_THICKNESS}
          value={thickness}
          onChange={onThicknessChange}
        />
        <div className="mt-2 grid grid-cols-6 gap-1.5">
          {PRESETS.map((n) => (
            <button
              key={n}
              type="button"
              onClick={() => onThicknessChange(n)}
              aria-pressed={thickness === n}
              className={cn(
                buttonClass,
                "px-1 py-1 text-xs tabular-nums",
                thickness === n && "bg-lime-400 text-zinc-950 hover:bg-lime-300"
              )}
            >
              {n}
            </button>
          ))}
        </div>
        <p className="mt-3 text-xs leading-relaxed text-zinc-400">{t("Cliquez ou glissez sur la grille pour donner cette épaisseur aux pixels. Le volume est centré : 3 px donnent un bloc de −1,5 à +1,5.")}</p>
        <ul className="mt-2 space-y-1 text-xs text-zinc-500">
          <li>{t("· Crayon : applique l'épaisseur choisie")}</li>
          <li>{t("· Gomme (ou clic droit) : remet l'épaisseur minimale (1 px)")}</li>
          <li>{t("· Pot : remplit une zone contiguë")}</li>
          <li>{t("· Pipette : récupère l'épaisseur d'un pixel")}</li>
        </ul>
      </Section>

      <Section title={t("Relief automatique")}>
        <button
          type="button"
          onClick={onRelief}
          className={cn(buttonClass, "flex w-full items-center justify-center gap-2 text-xs")}
        >
          <Sparkles className="h-4 w-4" />{t("Bomber selon la forme et les couleurs")}</button>
        <div className="mt-3">
          <Slider
            label={t("Relief maximum")}
            display={`${reliefMax} px`}
            min={2}
            max={MAX_THICKNESS}
            value={reliefMax}
            onChange={onReliefMaxChange}
          />
        </div>
        <p className="mt-2 text-xs leading-relaxed text-zinc-400">{t("Le corps prend du volume là où la forme est large, le contour sombre reste mince, et les gemmes, reflets et dorures ressortent d'un cran. Le pommeau et la garde, plus larges que la poignée, deviennent donc plus épais d'eux-mêmes.")}</p>
        <p className="mt-2 text-xs text-zinc-500">{t("Remplaçable à la main ensuite : le crayon d'épaisseur corrige ce que vous voulez.")}</p>
      </Section>

      <Section title={t("Rajouter x px partout")}>
        <Slider
          label={t("Décalage")}
          display={`${reliefShift > 0 ? "+" : reliefShift < 0 ? "−" : ""}${Math.abs(reliefShift)} px`}
          min={-MAX_THICKNESS}
          max={MAX_THICKNESS}
          value={reliefShift}
          onChange={onReliefShiftChange}
        />
        <div className="mt-2 grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => onReliefShiftChange(Math.max(-MAX_THICKNESS, reliefShift - 1))}
            title={t("Un cran en moins")}
            className={cn(buttonClass, "px-1 py-1 text-xs tabular-nums")}
          >
            −1
          </button>
          <button
            type="button"
            onClick={() => onReliefShiftChange(Math.min(MAX_THICKNESS, reliefShift + 1))}
            title={t("Un cran en plus")}
            className={cn(buttonClass, "px-1 py-1 text-xs tabular-nums")}
          >
            +1
          </button>
        </div>
        <button
          type="button"
          onClick={onShiftRelief}
          disabled={reliefShift === 0}
          className="mt-1.5 flex w-full items-center justify-center gap-2 rounded-lg bg-lime-400 px-3 py-2 text-xs font-bold text-zinc-950 transition-colors hover:bg-lime-300 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-lime-400"
        >
          <Plus className="h-4 w-4" strokeWidth={2.5} />
          {reliefShift === 0
            ? t("Choisissez un décalage")
            : t("Rajouter {n} px partout", { n: `${reliefShift > 0 ? "+" : "−"}${Math.abs(reliefShift)}` })}
        </button>
        <p className="mt-2 text-xs leading-relaxed text-zinc-400">
          {t("Gonfle (positif) ou amincit (négatif)")} <strong>{t("tout le relief")}</strong>{" "}
          {t("d'un coup, sans toucher au dessin : chaque pixel coloré gagne ou perd le même nombre de pixels d'épaisseur. Les épaisseurs restent entre 1 (modèle d'aplomb) et {max} px.", { max: MAX_THICKNESS })}</p>
        <p className="mt-1.5 text-xs text-zinc-500">{t("Le décalage reste affiché : recliquez pour en rajouter encore. Ctrl+Z annule en une fois.")}</p>
      </Section>

      <Section title={t("Copier / coller le relief")}>
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={onCopyRelief}
            title={t("Copier le relief entier de ce modèle (Shift+C)")}
            className={cn(buttonClass, "text-xs")}
          >
            <Copy className="h-4 w-4" />{t("Copier")}</button>
          <button
            type="button"
            onClick={onPasteRelief}
            disabled={!reliefClip}
            title={t("Coller le relief copié (Shift+V)")}
            className={cn(buttonClass, "text-xs")}
          >
            <ClipboardPaste className="h-4 w-4" />{t("Coller")}</button>
        </div>
        <p className="mt-2 text-xs leading-relaxed text-zinc-400">
          {reliefClip
            ? t("Presse-papiers : relief de {w} × {h}. Ouvrez un autre dessin (galerie, import, nouvelle taille de zone) puis collez-le.", { w: reliefClip.width, h: reliefClip.height })
            : t("Copiez le relief d'un modèle, ouvrez-en un autre, puis collez : le volume arrive avec ses pleins et ses creux.")}
        </p>
        <p className="mt-1.5 text-xs text-zinc-500">{t("Le relief est centré sur le dessin. Si les deux modèles n'ont pas la même taille, seules les cases communes sont reprises — le reste garde son volume.")}</p>
      </Section>

      <Section title={t("Modèle")}>
        <dl className="grid grid-cols-2 gap-2 text-sm">
          <div className="rounded-lg bg-zinc-950 px-3 py-2">
            <dt className="text-[11px] uppercase tracking-wide text-zinc-500">{t("Pixels extrudés")}</dt>
            <dd className="tabular-nums text-zinc-100">{stats.boxes}</dd>
          </div>
          <div className="rounded-lg bg-zinc-950 px-3 py-2">
            <dt className="text-[11px] uppercase tracking-wide text-zinc-500">{t("Épaisseur max")}</dt>
            <dd className="tabular-nums text-zinc-100">{stats.maxThickness} px</dd>
          </div>
          <div className="col-span-2 rounded-lg bg-zinc-950 px-3 py-2">
            <dt className="text-[11px] uppercase tracking-wide text-zinc-500">{t("Triangles")}</dt>
            <dd className="tabular-nums text-zinc-100">{stats.triangles.toLocaleString(lang === "en" ? "en-US" : "fr-FR")}</dd>
          </div>
        </dl>
        {stats.truncated && (
          <p className="mt-3 flex items-start gap-2 rounded-lg bg-amber-400/10 px-3 py-2 text-xs text-amber-300">
            <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />{t("Modèle trop dense : seuls les 20 000 premiers blocs sont exportés. Réduisez la zone ou l'épaisseur.")}</p>
        )}
        <div className="mt-4">
          <Toggle
            label={t("Fusionner les faces cachées")}
            checked={cull}
            onChange={onCullChange}
          />
          <p className="mt-1.5 text-xs text-zinc-500">{t("Retire les faces collées entre deux blocs pour alléger le fichier.")}</p>
        </div>
        <p className="mt-3 text-xs leading-relaxed text-zinc-500">{t("Seuls les pixels colorés produisent du volume.")}</p>
      </Section>

      <Section title={t("Raccourcis")}>
        <div className="grid grid-cols-2 gap-1.5">
          <button type="button" onClick={onExtrudeAll} className={cn(buttonClass, "text-xs")}>
            <Layers className="h-4 w-4" />{t("Tout extruder")}</button>
          <button type="button" onClick={onFlattenAll} className={cn(buttonClass, "text-xs")}>
            <Box className="h-4 w-4" />{t("Tout aplatir (1 px)")}</button>
        </div>
        <p className="mt-2 text-xs text-zinc-500">{t("« Tout extruder » applique {n} px à tous les pixels colorés ; « Tout aplatir » ramène tout le modèle à 1 px.", { n: thickness })}</p>
      </Section>

      <Section title={t("Export .glb / .zip")}>
        <Segmented<ModelColorSource>
          label={t("Couleurs du modèle")}
          value={colorSource}
          onChange={onColorSourceChange}
          options={[
            { value: "texture", label: t("Texture (1 matériau)") },
            { value: "vertex", label: t("Par sommet") },
          ]}
        />
        <p className="mb-3 mt-1.5 text-xs leading-relaxed text-zinc-500">
          {colorSource === "texture"
            ? t("Une palette PNG est intégrée au fichier : un seul matériau, donc compatible avec les moteurs limités à 8 matériaux.")
            : t("Les couleurs sont portées par les sommets : un seul matériau, aucun fichier image.")}
        </p>
        <div className="grid gap-2">
          <label className="text-xs text-zinc-300">
            {t("Nom du modèle (.glb)")}
            <input
              type="text"
              value={fileName}
              spellCheck={false}
              onChange={(e) => onFileNameChange(e.target.value)}
              className={cn(inputClass, "mt-1")}
            />
          </label>
          <label className="text-xs text-zinc-300">
            {t("Nom de la texture (.png)")}
            <input
              type="text"
              value={textureName}
              spellCheck={false}
              onChange={(e) => onTextureNameChange(e.target.value)}
              className={cn(inputClass, "mt-1")}
            />
          </label>
          <label className="text-xs text-zinc-300">
            {t("Nom du pack (dossier du ZIP)")}
            <input
              type="text"
              value={packName}
              spellCheck={false}
              onChange={(e) => onPackNameChange(e.target.value)}
              className={cn(inputClass, "mt-1")}
            />
          </label>
        </div>
        <button
          type="button"
          onClick={onExport}
          disabled={stats.boxes === 0}
          className="mt-3 flex w-full items-center justify-center gap-2 rounded-lg bg-lime-400 px-3 py-2 text-sm font-bold text-zinc-950 transition-colors hover:bg-lime-300 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-lime-400"
        >
          <Box className="h-4 w-4" strokeWidth={2.5} />{t("Exporter le modèle")}</button>
        <p className="mt-2 flex items-start gap-2 text-xs leading-relaxed text-zinc-400">
          <Palette className="mt-0.5 h-3.5 w-3.5 shrink-0" />{t("Fichier glTF binaire (.glb) : un bloc par pixel extrudé, un seul matériau. 1 px = 1 unité, centré sur l'origine.")}</p>

        <button
          type="button"
          onClick={onExportPack}
          className={cn(buttonClass, "mt-4 flex w-full items-center justify-center gap-2 text-xs")}
        >
          <FileArchive className="h-4 w-4" />
          {t("Pack textures + modèles (.zip)")}
        </button>
        <p className="mt-2 flex items-start gap-2 text-xs leading-relaxed text-zinc-500">
          <FileArchive className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>
            {t(
              "Archive ZIP de toutes les créations, prête pour un pack de textures : <pack>/textures/<nom>.png et <pack>/models/<nom>.glb. Le dessin courant utilise les noms ci-dessus ; les autres gardent le nom de leur création."
            )}
          </span>
        </p>
      </Section>
    </div>
  );
}
