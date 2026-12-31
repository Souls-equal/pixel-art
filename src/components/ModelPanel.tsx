import { Box, Layers, TriangleAlert } from "lucide-react";
import type { ResizeMode } from "../lib/art";
import { MAX_THICKNESS, type ModelMesh } from "../lib/model3d";
import { cn } from "../utils/cn";
import ZoneSizeForm from "./ZoneSizeForm";
import { Section, Slider, Toggle, buttonClass, inputClass } from "./ui";

const PRESETS = [1, 2, 3, 4, 6, 8];

interface Props {
  width: number;
  height: number;
  onResize: (width: number, height: number, mode: ResizeMode) => void;
  thickness: number;
  onThicknessChange: (v: number) => void;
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
          <li>· Gomme (ou clic droit) : remet le pixel à plat (0)</li>
          <li>· Pot : remplit une zone contiguë</li>
          <li>· Pipette : récupère l'épaisseur d'un pixel</li>
        </ul>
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
            Tout aplatir
          </button>
        </div>
        <p className="mt-2 text-xs text-zinc-500">
          « Tout extruder » applique {thickness} px à tous les pixels colorés.
        </p>
      </Section>

      <Section title="Export .glb">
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
        <p className="mt-2 text-xs leading-relaxed text-zinc-400">
          Fichier glTF binaire (.glb) : un bloc par pixel extrudé, une couleur par matériau. 1 px =
          1 unité, centré sur l'origine.
        </p>
      </Section>
    </div>
  );
}
