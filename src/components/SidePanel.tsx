import { useEffect, useRef, useState } from "react";
import { Download, ImagePlus, Plus, X } from "lucide-react";
import {
  PALETTES,
  TEMPLATES,
  drawPixels,
  isValidHex,
  templateToPixels,
  type ArtTemplate,
  type ResizeMode,
} from "../lib/art";
import { cn } from "../utils/cn";
import ZoneSizeForm from "./ZoneSizeForm";
import { ColorWell, Section, Toggle, buttonClass, inputClass } from "./ui";

function Swatch({
  value,
  active,
  onClick,
  onRemove,
}: {
  value: string;
  active: boolean;
  onClick: () => void;
  onRemove?: () => void;
}) {
  return (
    <div className="group relative">
      <button
        type="button"
        title={value}
        aria-label={`Couleur ${value}`}
        aria-pressed={active}
        onClick={onClick}
        style={{ backgroundColor: value }}
        className={cn(
          "block h-7 w-full rounded-md ring-1 ring-inset ring-white/15",
          active && "outline-2 outline-offset-2 outline-lime-400"
        )}
      />
      {onRemove && (
        <button
          type="button"
          aria-label={`Retirer ${value}`}
          title="Retirer cette couleur"
          onClick={onRemove}
          className="absolute -right-1.5 -top-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-zinc-950 text-zinc-200 opacity-0 ring-1 ring-zinc-600 focus-visible:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100"
        >
          <X className="h-3 w-3" />
        </button>
      )}
    </div>
  );
}

function TemplateButton({
  template,
  disabled,
  onClick,
}: {
  template: ArtTemplate;
  disabled: boolean;
  onClick: () => void;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const { size, name } = template;
  useEffect(() => {
    const ctx = ref.current?.getContext("2d");
    if (ctx) drawPixels(ctx, templateToPixels(template, size, size), size, size);
  }, [template, size]);

  return (
    <button
      type="button"
      disabled={disabled}
      title={disabled ? `Il faut une zone d'au moins ${size} × ${size} px` : name}
      onClick={onClick}
      className="flex flex-col items-center gap-1.5 rounded-lg p-1.5 text-xs text-zinc-300 transition-colors hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-40"
    >
      <canvas ref={ref} width={size} height={size} className="pixelated h-11 w-11" />
      <span className="max-w-full truncate">{name}</span>
    </button>
  );
}

interface SidePanelProps {
  width: number;
  height: number;
  onResize: (width: number, height: number, mode: ResizeMode) => void;
  color: string;
  onColorChange: (c: string) => void;
  recentColors: string[];
  customColors: string[];
  onAddCustomColor: () => void;
  onRemoveCustomColor: (c: string) => void;
  onChooseImage: () => void;
  onLoadTemplate: (t: ArtTemplate) => void;
  fileName: string;
  onFileNameChange: (s: string) => void;
  /** null = fond transparent */
  exportBg: string | null;
  onExportBgChange: (c: string | null) => void;
  onDownload: () => void;
}

export default function SidePanel(props: SidePanelProps) {
  const { width, height, color, onColorChange, recentColors, customColors, exportBg } = props;
  const [paletteName, setPaletteName] = useState(PALETTES[0].name);
  const [hexInput, setHexInput] = useState(color);
  useEffect(() => setHexInput(color), [color]);

  const palette = PALETTES.find((p) => p.name === paletteName)!;

  return (
    <div>
      <Section title="Taille de la zone">
        <ZoneSizeForm width={width} height={height} onResize={props.onResize} />
      </Section>

      <Section title="Importer une image">
        <button type="button" onClick={props.onChooseImage} className={cn(buttonClass, "w-full")}>
          <ImagePlus className="h-4 w-4" />
          Choisir une image
        </button>
        <p className="mt-2 text-xs leading-relaxed text-zinc-400">
          Vous choisissez la partie de l'image à garder, puis sa taille de rendu, les couleurs et le
          style — tout s'affiche en direct avant validation. Glisser-déposer et Ctrl+V fonctionnent
          aussi.
        </p>
      </Section>

      <Section title="Couleur">
        <div className="flex items-center gap-3">
          <ColorWell
            label="Choisir une couleur"
            value={color}
            onChange={onColorChange}
            className="h-10 w-10"
          />
          <input
            type="text"
            aria-label="Code hexadécimal"
            value={hexInput}
            spellCheck={false}
            onChange={(e) => {
              setHexInput(e.target.value);
              const v = `#${e.target.value.trim().replace(/^#/, "")}`;
              if (isValidHex(v)) onColorChange(v.toLowerCase());
            }}
            onBlur={() => setHexInput(color)}
            className={cn(inputClass, "font-mono")}
          />
          <button
            type="button"
            onClick={props.onAddCustomColor}
            aria-label="Ajouter à mes couleurs"
            title="Ajouter à mes couleurs"
            className={cn(buttonClass, "px-2.5")}
          >
            <Plus className="h-4 w-4" />
          </button>
        </div>

        <select
          aria-label="Palette"
          value={paletteName}
          onChange={(e) => setPaletteName(e.target.value)}
          className={cn(inputClass, "mb-2 mt-4")}
        >
          {PALETTES.map((p) => (
            <option key={p.name}>{p.name}</option>
          ))}
        </select>
        <div className="grid grid-cols-8 gap-1.5">
          {palette.colors.map((c) => (
            <Swatch key={c} value={c} active={c === color} onClick={() => onColorChange(c)} />
          ))}
        </div>

        {customColors.length > 0 && (
          <>
            <p className="mb-1.5 mt-4 text-xs text-zinc-300">Mes couleurs</p>
            <div className="grid grid-cols-8 gap-1.5">
              {customColors.map((c) => (
                <Swatch
                  key={c}
                  value={c}
                  active={c === color}
                  onClick={() => onColorChange(c)}
                  onRemove={() => props.onRemoveCustomColor(c)}
                />
              ))}
            </div>
          </>
        )}

        {recentColors.length > 0 && (
          <>
            <p className="mb-1.5 mt-4 text-xs text-zinc-300">Utilisées récemment</p>
            <div className="grid grid-cols-8 gap-1.5">
              {recentColors.map((c) => (
                <Swatch key={c} value={c} active={c === color} onClick={() => onColorChange(c)} />
              ))}
            </div>
          </>
        )}
      </Section>

      <Section title="Modèles">
        <div className="-mx-1.5 grid grid-cols-4">
          {TEMPLATES.map((t) => (
            <TemplateButton
              key={t.name}
              template={t}
              disabled={Math.min(width, height) < t.size}
              onClick={() => props.onLoadTemplate(t)}
            />
          ))}
        </div>
      </Section>

      <Section title="Exporter en PNG">
        <label className="block text-xs text-zinc-300">
          Nom du fichier
          <span className="mt-1 flex items-center gap-2">
            <input
              type="text"
              value={props.fileName}
              onChange={(e) => props.onFileNameChange(e.target.value)}
              placeholder="pixel-art"
              className={inputClass}
            />
            <span className="text-sm text-zinc-400">.png</span>
          </span>
        </label>

        <div className="mt-4 flex h-9 items-center gap-3">
          <Toggle
            label="Fond transparent"
            checked={exportBg === null}
            onChange={(v) => props.onExportBgChange(v ? null : "#ffffff")}
          />
          {exportBg !== null && (
            <ColorWell
              label="Couleur du fond"
              value={exportBg}
              onChange={props.onExportBgChange}
            />
          )}
        </div>

        <button
          type="button"
          onClick={props.onDownload}
          className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-lime-400 px-4 py-3 text-sm font-bold text-zinc-950 transition-colors hover:bg-lime-300"
        >
          <Download className="h-5 w-5" strokeWidth={2.4} />
          Télécharger en {width} × {height} px
        </button>
      </Section>
    </div>
  );
}
