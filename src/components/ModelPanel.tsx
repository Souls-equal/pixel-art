import { Box, ClipboardPaste, Copy, Layers, Palette, Plus, Sparkles, TriangleAlert } from "lucide-react";
import type { ResizeMode } from "../lib/art";
import { MAX_THICKNESS, type ModelColorSource, type ModelMesh } from "../lib/model3d";
import type { ReliefStamp } from "../lib/reliefClipboard";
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
  fileName: string;
  onFileNameChange: (v: string) => void;
  onExport: () => void;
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
  onExport,
  onExtrudeAll,
  onFlattenAll,
}: Props) {
  return (
    <div>
      <Section title="Taille de la zone">
        <ZoneSizeForm width={width} height={height} onResize={onResize} />
      </Section>

      <Section title="Épaisseur à appliquer">
        <Slider
          label="Épaisseur"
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
        <p className="mt-3 text-xs leading-relaxed text-zinc-400">
          Cliquez ou glissez sur la grille pour donner cette épaisseur aux pixels. Le volume est
          centré : 3 px donnent un bloc de −1,5 à +1,5.
        </p>
        <ul className="mt-2 space-y-1 text-xs text-zinc-500">
          <li>· Crayon : applique l'épaisseur choisie</li>
          <li>· Gomme (ou clic droit) : remet l'épaisseur minimale (1 px)</li>
          <li>· Pot : remplit une zone contiguë</li>
          <li>· Pipette : récupère l'épaisseur d'un pixel</li>
        </ul>
      </Section>

      <Section title="Relief automatique">
        <button
          type="button"
          onClick={onRelief}
          className={cn(buttonClass, "flex w-full items-center justify-center gap-2 text-xs")}
        >
          <Sparkles className="h-4 w-4" />
          Bomber selon la forme et les couleurs
        </button>
        <div className="mt-3">
          <Slider
            label="Relief maximum"
            display={`${reliefMax} px`}
            min={2}
            max={MAX_THICKNESS}
            value={reliefMax}
            onChange={onReliefMaxChange}
          />
        </div>
        <p className="mt-2 text-xs leading-relaxed text-zinc-400">
          Le corps prend du volume là où la forme est large, le contour sombre reste mince, et les
          gemmes, reflets et dorures ressortent d'un cran. Le pommeau et la garde, plus larges que la
          poignée, deviennent donc plus épais d'eux-mêmes.
        </p>
        <p className="mt-2 text-xs text-zinc-500">
          Remplaçable à la main ensuite : le crayon d'épaisseur corrige ce que vous voulez.
        </p>
      </Section>

      <Section title="Rajouter x px partout">
        <Slider
          label="Décalage"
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
            title="Un cran en moins"
            className={cn(buttonClass, "px-1 py-1 text-xs tabular-nums")}
          >
            −1
          </button>
          <button
            type="button"
            onClick={() => onReliefShiftChange(Math.min(MAX_THICKNESS, reliefShift + 1))}
            title="Un cran en plus"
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
            ? "Choisissez un décalage"
            : `Rajouter ${reliefShift > 0 ? "+" : "−"}${Math.abs(reliefShift)} px partout`}
        </button>
        <p className="mt-2 text-xs leading-relaxed text-zinc-400">
          Gonfle (positif) ou amincit (négatif) <strong>tout le relief</strong> d'un coup, sans
          toucher au dessin : chaque pixel coloré gagne ou perd le même nombre de pixels
          d'épaisseur. Les épaisseurs restent entre 1 (modèle d'aplomb) et {MAX_THICKNESS} px.
        </p>
        <p className="mt-1.5 text-xs text-zinc-500">
          Le décalage reste affiché : recliquez pour en rajouter encore. Ctrl+Z annule en une fois.
        </p>
      </Section>

      <Section title="Copier / coller le relief">
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={onCopyRelief}
            title="Copier le relief entier de ce modèle (Shift+C)"
            className={cn(buttonClass, "text-xs")}
          >
            <Copy className="h-4 w-4" />
            Copier
          </button>
          <button
            type="button"
            onClick={onPasteRelief}
            disabled={!reliefClip}
            title="Coller le relief copié (Shift+V)"
            className={cn(buttonClass, "text-xs")}
          >
            <ClipboardPaste className="h-4 w-4" />
            Coller
          </button>
        </div>
        <p className="mt-2 text-xs leading-relaxed text-zinc-400">
          {reliefClip
            ? `Presse-papiers : relief de ${reliefClip.width} × ${reliefClip.height}. Ouvrez un autre dessin (galerie, import, nouvelle taille de zone) puis collez-le.`
            : "Copiez le relief d'un modèle, ouvrez-en un autre, puis collez : le volume arrive avec ses pleins et ses creux."}
        </p>
        <p className="mt-1.5 text-xs text-zinc-500">
          Le relief est centré sur le dessin. Si les deux modèles n'ont pas la même taille, seules
          les cases communes sont reprises — le reste garde son volume.
        </p>
      </Section>

      <Section title="Modèle">
        <dl className="grid grid-cols-2 gap-2 text-sm">
          <div className="rounded-lg bg-zinc-950 px-3 py-2">
            <dt className="text-[11px] uppercase tracking-wide text-zinc-500">Pixels extrudés</dt>
            <dd className="tabular-nums text-zinc-100">{stats.boxes}</dd>
          </div>
          <div className="rounded-lg bg-zinc-950 px-3 py-2">
            <dt className="text-[11px] uppercase tracking-wide text-zinc-500">Épaisseur max</dt>
            <dd className="tabular-nums text-zinc-100">{stats.maxThickness} px</dd>
          </div>
          <div className="col-span-2 rounded-lg bg-zinc-950 px-3 py-2">
            <dt className="text-[11px] uppercase tracking-wide text-zinc-500">Triangles</dt>
            <dd className="tabular-nums text-zinc-100">{stats.triangles.toLocaleString("fr-FR")}</dd>
          </div>
        </dl>
        {stats.truncated && (
          <p className="mt-3 flex items-start gap-2 rounded-lg bg-amber-400/10 px-3 py-2 text-xs text-amber-300">
            <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            Modèle trop dense : seuls les 20 000 premiers blocs sont exportés. Réduisez la zone ou
            l'épaisseur.
          </p>
        )}
        <div className="mt-4">
          <Toggle
            label="Fusionner les faces cachées"
            checked={cull}
            onChange={onCullChange}
          />
          <p className="mt-1.5 text-xs text-zinc-500">
            Retire les faces collées entre deux blocs pour alléger le fichier.
          </p>
        </div>
        <p className="mt-3 text-xs leading-relaxed text-zinc-500">
          Seuls les pixels colorés produisent du volume.
        </p>
      </Section>

      <Section title="Raccourcis">
        <div className="grid grid-cols-2 gap-1.5">
          <button type="button" onClick={onExtrudeAll} className={cn(buttonClass, "text-xs")}>
            <Layers className="h-4 w-4" />
            Tout extruder
          </button>
          <button type="button" onClick={onFlattenAll} className={cn(buttonClass, "text-xs")}>
            <Box className="h-4 w-4" />
            Tout aplatir (1 px)
          </button>
        </div>
        <p className="mt-2 text-xs text-zinc-500">
          « Tout extruder » applique {thickness} px à tous les pixels colorés ; « Tout aplatir »
          ramène tout le modèle à 1 px.
        </p>
      </Section>

      <Section title="Export .glb">
        <Segmented<ModelColorSource>
          label="Couleurs du modèle"
          value={colorSource}
          onChange={onColorSourceChange}
          options={[
            { value: "texture", label: "Texture (1 matériau)" },
            { value: "vertex", label: "Par sommet" },
          ]}
        />
        <p className="mb-3 mt-1.5 text-xs leading-relaxed text-zinc-500">
          {colorSource === "texture"
            ? "Une palette PNG est intégrée au fichier : un seul matériau, donc compatible avec les moteurs limités à 8 matériaux."
            : "Les couleurs sont portées par les sommets : un seul matériau, aucun fichier image."}
        </p>
        <label className="text-xs text-zinc-300">
          Nom du fichier
          <input
            type="text"
            value={fileName}
            spellCheck={false}
            onChange={(e) => onFileNameChange(e.target.value)}
            className={cn(inputClass, "mt-1")}
          />
        </label>
        <button
          type="button"
          onClick={onExport}
          disabled={stats.boxes === 0}
          className="mt-3 flex w-full items-center justify-center gap-2 rounded-lg bg-lime-400 px-3 py-2 text-sm font-bold text-zinc-950 transition-colors hover:bg-lime-300 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-lime-400"
        >
          <Box className="h-4 w-4" strokeWidth={2.5} />
          Exporter le modèle
        </button>
        <p className="mt-2 flex items-start gap-2 text-xs leading-relaxed text-zinc-400">
          <Palette className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          Fichier glTF binaire (.glb) : un bloc par pixel extrudé, un seul matériau. 1 px = 1 unité,
          centré sur l'origine.
        </p>
      </Section>
    </div>
  );
}
