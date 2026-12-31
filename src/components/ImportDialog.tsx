import { useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { FlipVertical2, FlipHorizontal2, LocateFixed, Pipette, RotateCw, X } from "lucide-react";
import {
  MAX_SIZE,
  PALETTES,
  clamp,
  drawPixels,
  overlay,
  resizeSnapshot,
  rgbToHex,
  type Snapshot,
} from "../lib/art";
import {
  DEFAULT_GEOMETRY,
  colorize,
  sampleImage,
  type ImportColors,
  type ImportGeometry,
  type ImportSource,
} from "../lib/importImage";
import { cn } from "../utils/cn";
import { ColorWell, Section, Segmented, Slider, Toggle, buttonClass, inputClass } from "./ui";

type ZoneMode = "keep" | "ratio" | "native";

interface Settings {
  zone: ZoneMode;
  geometry: ImportGeometry;
  colors: ImportColors;
  placement: "replace" | "over";
}

const NEUTRAL = { brightness: 0, contrast: 0, saturation: 0 };

const DEFAULTS: Settings = {
  zone: "keep",
  geometry: DEFAULT_GEOMETRY,
  colors: {
    ...NEUTRAL,
    mode: "all",
    colorCount: 16,
    palette: PALETTES[0].colors,
    dither: false,
    removeColor: null,
    tolerance: 12,
  },
  placement: "replace",
};

const MY_COLORS = "Mes couleurs";
const MIN_ZOOM = 1 / 8;
const MAX_ZOOM = 8;

function zoneFor(mode: ZoneMode, turns: number, src: ImportSource, current: Snapshot) {
  if (mode === "keep") return { width: current.width, height: current.height };
  const sideways = turns % 2 === 1;
  const iw = sideways ? src.height : src.width;
  const ih = sideways ? src.width : src.height;
  const longest = Math.max(iw, ih);
  const target =
    mode === "native" ? Math.min(MAX_SIZE, longest) : Math.max(current.width, current.height);
  return {
    width: Math.max(1, Math.round((iw * target) / longest)),
    height: Math.max(1, Math.round((ih * target) / longest)),
  };
}

interface ImportDialogProps {
  source: ImportSource;
  current: Snapshot;
  customColors: string[];
  onCancel: () => void;
  onApply: (s: Snapshot) => void;
}

export default function ImportDialog({
  source,
  current,
  customColors,
  onCancel,
  onApply,
}: ImportDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const [settings, setSettings] = useState<Settings>(DEFAULTS);
  const [paletteName, setPaletteName] = useState(PALETTES[0].name);
  const [picking, setPicking] = useState(false);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const dragRef = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);

  const { geometry, colors, placement } = settings;
  const setGeometry = (patch: Partial<ImportGeometry>) =>
    setSettings((s) => ({ ...s, geometry: { ...s.geometry, ...patch } }));
  const setColors = (patch: Partial<ImportColors>) =>
    setSettings((s) => ({ ...s, colors: { ...s.colors, ...patch } }));

  const hasDrawing = useMemo(() => current.pixels.some((p) => p !== 0), [current]);
  const palettes = useMemo(
    () =>
      customColors.length > 0
        ? [...PALETTES, { name: MY_COLORS, colors: customColors }]
        : PALETTES,
    [customColors]
  );

  /* ---------------- Calcul de l'aperçu ---------------- */

  // Les curseurs restent fluides même si le calcul prend du retard
  const live = useDeferredValue(settings);
  const { width, height } = zoneFor(live.zone, live.geometry.turns, source, current);

  const sampled = useMemo(
    () => sampleImage(source, live.geometry, width, height),
    [source, live.geometry, width, height]
  );
  const imported = useMemo(
    () => colorize(sampled, live.colors, live.geometry.block, width, height),
    [sampled, live.colors, live.geometry.block, width, height]
  );
  const pixels = useMemo(
    () =>
      live.placement === "over"
        ? overlay(resizeSnapshot(current, width, height, "crop").pixels, imported)
        : imported,
    [live.placement, current, imported, width, height]
  );

  useLayoutEffect(() => {
    const ctx = canvasRef.current?.getContext("2d");
    if (ctx) drawPixels(ctx, pixels, width, height);
  }, [pixels, width, height]);

  const fit = Math.min((box.w - 32) / width, (box.h - 32) / height);
  const scale = Math.max(0.05, fit >= 1 ? Math.floor(fit) : fit);
  const pending = live !== settings;

  /* ---------------- Fenêtre & aperçu interactif ---------------- */

  useEffect(() => {
    const dialog = dialogRef.current!;
    if (!dialog.open) dialog.showModal();
    const el = boxRef.current!;
    const observer = new ResizeObserver(() => setBox({ w: el.clientWidth, h: el.clientHeight }));
    observer.observe(el);

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = canvasRef.current!.getBoundingClientRect();
      const k = r.width / canvasRef.current!.width;
      // Position du curseur par rapport au centre de la zone
      const cx = (e.clientX - r.left - r.width / 2) / k;
      const cy = (e.clientY - r.top - r.height / 2) / k;
      setSettings((s) => {
        const g = s.geometry;
        const zoom = clamp(g.zoom * Math.exp(-e.deltaY * 0.0015), MIN_ZOOM, MAX_ZOOM);
        const f = zoom / g.zoom;
        return {
          ...s,
          geometry: {
            ...g,
            zoom,
            offsetX: cx + (g.offsetX - cx) * f,
            offsetY: cy + (g.offsetY - cy) * f,
          },
        };
      });
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      observer.disconnect();
      el.removeEventListener("wheel", onWheel);
    };
  }, []);

  const pickColor = (e: React.PointerEvent) => {
    const r = canvasRef.current!.getBoundingClientRect();
    const x = Math.floor(((e.clientX - r.left) / r.width) * width);
    const y = Math.floor(((e.clientY - r.top) / r.height) * height);
    if (x < 0 || y < 0 || x >= width || y >= height) return;
    const block = live.geometry.block;
    const i = (Math.floor(y / block) * sampled.cols + Math.floor(x / block)) * 4;
    if (sampled.data[i + 3] < 128) return;
    setColors({ removeColor: rgbToHex(sampled.data[i], sampled.data[i + 1], sampled.data[i + 2]) });
    setPicking(false);
  };

  /** Point de départ plausible pour la transparence : le coin de l'image */
  const cornerColor = () => {
    const [r, g, b, a] = source.levels[0].getContext("2d")!.getImageData(0, 0, 1, 1).data;
    return a < 128 ? "#ffffff" : rgbToHex(r, g, b);
  };

  const setZone = (zone: ZoneMode) =>
    setSettings((s) => ({ ...s, zone, geometry: { ...s.geometry, offsetX: 0, offsetY: 0 } }));

  const apply = () => {
    // Recalcul depuis les réglages affichés, l'aperçu pouvant avoir un temps de retard
    if (!pending) return onApply({ width, height, pixels });
    const zone = zoneFor(settings.zone, geometry.turns, source, current);
    const top = colorize(
      sampleImage(source, geometry, zone.width, zone.height),
      colors,
      geometry.block,
      zone.width,
      zone.height
    );
    onApply({
      ...zone,
      pixels:
        placement === "over"
          ? overlay(resizeSnapshot(current, zone.width, zone.height, "crop").pixels, top)
          : top,
    });
  };

  const maxBlock = clamp(Math.floor(Math.min(width, height) / 4), 1, 32);
  const zoneOptions = (["keep", "ratio", "native"] as const).map((mode) => {
    const z = zoneFor(mode, geometry.turns, source, current);
    const label = {
      keep: "Garder ma zone",
      ratio: "Suivre les proportions de l'image",
      native:
        Math.max(source.width, source.height) > MAX_SIZE
          ? "Taille de l'image, réduite au maximum permis"
          : "Taille réelle de l'image",
    }[mode];
    return { mode, label, size: `${z.width} × ${z.height}` };
  });
  const tuned = colors.brightness !== 0 || colors.contrast !== 0 || colors.saturation !== 0;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="import-title"
      onCancel={(e) => {
        e.preventDefault();
        onCancel();
      }}
      className="m-auto h-[min(820px,calc(100dvh-1.5rem))] max-h-none w-[min(1120px,calc(100vw-1.5rem))] max-w-none overflow-hidden rounded-2xl border border-zinc-700 bg-zinc-900 text-zinc-100 backdrop:bg-black/70"
    >
      <div className="flex h-full flex-col">
        <div className="flex items-center gap-3 border-b border-zinc-800 px-5 py-3">
          <div className="min-w-0">
            <h2 id="import-title" className="font-semibold">
              Personnaliser l'image
            </h2>
            <p className="truncate text-xs text-zinc-400">
              {source.name}, {source.width} × {source.height} px
            </p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Fermer"
            className="ml-auto rounded-lg p-2 text-zinc-300 hover:bg-zinc-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex min-h-0 flex-1 flex-col md:flex-row">
          {/* Aperçu */}
          <div className="flex h-[38%] shrink-0 flex-col md:h-auto md:min-w-0 md:flex-1">
            <div
              ref={boxRef}
              className={cn(
                "dot-grid flex min-h-0 flex-1 touch-none items-center justify-center overflow-hidden",
                picking ? "cursor-crosshair" : "cursor-grab active:cursor-grabbing"
              )}
              onPointerDown={(e) => {
                if (picking) return pickColor(e);
                e.currentTarget.setPointerCapture(e.pointerId);
                dragRef.current = {
                  x: e.clientX,
                  y: e.clientY,
                  ox: geometry.offsetX,
                  oy: geometry.offsetY,
                };
              }}
              onPointerMove={(e) => {
                const d = dragRef.current;
                if (!d) return;
                setGeometry({
                  offsetX: d.ox + (e.clientX - d.x) / scale,
                  offsetY: d.oy + (e.clientY - d.y) / scale,
                });
              }}
              onPointerUp={() => (dragRef.current = null)}
              onPointerCancel={() => (dragRef.current = null)}
            >
              <canvas
                ref={canvasRef}
                width={width}
                height={height}
                aria-label="Aperçu du résultat"
                className={cn(
                  "shrink-0 shadow-[0_0_0_1px_rgba(255,255,255,0.25)]",
                  scale >= 1 && "pixelated"
                )}
                style={{
                  width: width * scale,
                  height: height * scale,
                  background:
                    "repeating-conic-gradient(#d9d9de 0 25%, #f4f4f5 0 50%) 0 0 / 16px 16px",
                }}
              />
            </div>
            <p className="border-t border-zinc-800 px-5 py-2 text-xs text-zinc-400">
              {picking
                ? "Cliquez sur la couleur à rendre transparente."
                : "Glissez pour déplacer l'image, molette pour zoomer."}
            </p>
          </div>

          {/* Réglages */}
          <div className="min-h-0 flex-1 overflow-y-auto border-zinc-800 max-md:border-t md:w-[340px] md:flex-none md:border-l">
            <Section title="Taille de la zone">
              <div role="radiogroup" aria-label="Taille de la zone" className="space-y-1">
                {zoneOptions.map((o) => (
                  <button
                    key={o.mode}
                    type="button"
                    role="radio"
                    aria-checked={settings.zone === o.mode}
                    onClick={() => setZone(o.mode)}
                    className={cn(
                      "flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-sm transition-colors",
                      settings.zone === o.mode
                        ? "bg-zinc-700 text-zinc-50"
                        : "text-zinc-300 hover:bg-zinc-800"
                    )}
                  >
                    {o.label}
                    <span className="shrink-0 text-xs tabular-nums text-zinc-300">{o.size}</span>
                  </button>
                ))}
              </div>
            </Section>

            <Section title="Cadrage">
              <Segmented
                label="Ajustement"
                value={geometry.fit}
                onChange={(v) => setGeometry({ fit: v, zoom: 1, offsetX: 0, offsetY: 0 })}
                options={[
                  { value: "contain", label: "Entière" },
                  { value: "cover", label: "Remplir" },
                  { value: "stretch", label: "Étirer" },
                ]}
              />
              <div className="mt-4">
                <Slider
                  label="Zoom"
                  display={`${Math.round(geometry.zoom * 100)} %`}
                  min={Math.log2(MIN_ZOOM)}
                  max={Math.log2(MAX_ZOOM)}
                  step={0.02}
                  value={Math.log2(geometry.zoom)}
                  onChange={(v) => setGeometry({ zoom: 2 ** v })}
                />
              </div>
              <div className="mt-3 grid grid-cols-4 gap-1.5">
                {[
                  {
                    label: "Pivoter d'un quart de tour",
                    icon: RotateCw,
                    run: () => setGeometry({ turns: (geometry.turns + 1) % 4 }),
                  },
                  {
                    label: "Retourner horizontalement",
                    icon: FlipVertical2,
                    run: () => setGeometry({ flipX: !geometry.flipX }),
                  },
                  {
                    label: "Retourner verticalement",
                    icon: FlipHorizontal2,
                    run: () => setGeometry({ flipY: !geometry.flipY }),
                  },
                  {
                    label: "Recentrer",
                    icon: LocateFixed,
                    run: () => setGeometry({ zoom: 1, offsetX: 0, offsetY: 0 }),
                  },
                ].map(({ label, icon: Icon, run }) => (
                  <button
                    key={label}
                    type="button"
                    aria-label={label}
                    title={label}
                    onClick={run}
                    className={buttonClass}
                  >
                    <Icon className="h-4 w-4" />
                  </button>
                ))}
              </div>
            </Section>

            <Section title="Style pixel">
              <Slider
                label="Taille des pixels"
                display={`${geometry.block} px`}
                min={1}
                max={Math.max(maxBlock, geometry.block)}
                value={geometry.block}
                onChange={(v) => setGeometry({ block: v })}
              />
              <p className="mb-1.5 mt-4 text-xs text-zinc-300">Réduction de l'image</p>
              <Segmented
                label="Réduction de l'image"
                value={geometry.smooth ? "smooth" : "sharp"}
                onChange={(v) => setGeometry({ smooth: v === "smooth" })}
                options={[
                  { value: "smooth", label: "Douce (photo)" },
                  { value: "sharp", label: "Nette (pixel art)" },
                ]}
              />
            </Section>

            <Section title="Couleurs">
              <Segmented
                label="Couleurs"
                value={colors.mode}
                onChange={(v) => setColors({ mode: v })}
                options={[
                  { value: "all", label: "Toutes" },
                  { value: "reduce", label: "Limiter" },
                  { value: "palette", label: "Palette" },
                ]}
              />
              {colors.mode === "reduce" && (
                <div className="mt-4">
                  <Slider
                    label="Nombre de couleurs"
                    display={String(colors.colorCount)}
                    min={2}
                    max={64}
                    value={colors.colorCount}
                    onChange={(v) => setColors({ colorCount: v })}
                  />
                </div>
              )}
              {colors.mode === "palette" && (
                <div className="mt-3">
                  <select
                    aria-label="Palette à appliquer"
                    value={paletteName}
                    onChange={(e) => {
                      setPaletteName(e.target.value);
                      setColors({
                        palette: palettes.find((p) => p.name === e.target.value)!.colors,
                      });
                    }}
                    className={inputClass}
                  >
                    {palettes.map((p) => (
                      <option key={p.name}>{p.name}</option>
                    ))}
                  </select>
                  <div className="mt-2 flex h-4 overflow-hidden rounded">
                    {colors.palette.map((c) => (
                      <span key={c} className="flex-1" style={{ backgroundColor: c }} />
                    ))}
                  </div>
                </div>
              )}
              {colors.mode !== "all" && (
                <div className="mt-4">
                  <Toggle
                    label="Tramage des dégradés"
                    checked={colors.dither}
                    onChange={(v) => setColors({ dither: v })}
                  />
                </div>
              )}
              <div className="mt-4 space-y-3">
                {(
                  [
                    ["brightness", "Luminosité"],
                    ["contrast", "Contraste"],
                    ["saturation", "Saturation"],
                  ] as const
                ).map(([key, label]) => (
                  <Slider
                    key={key}
                    label={label}
                    display={colors[key] > 0 ? `+${colors[key]}` : String(colors[key])}
                    min={-100}
                    max={100}
                    value={colors[key]}
                    onChange={(v) => setColors({ [key]: v })}
                  />
                ))}
                {tuned && (
                  <button
                    type="button"
                    onClick={() => setColors(NEUTRAL)}
                    className="text-xs font-semibold text-lime-400 hover:text-lime-300"
                  >
                    Remettre ces trois réglages à zéro
                  </button>
                )}
              </div>
            </Section>

            <Section title="Transparence">
              <Toggle
                label="Rendre une couleur transparente"
                checked={colors.removeColor !== null}
                onChange={(v) => {
                  setColors({ removeColor: v ? cornerColor() : null });
                  setPicking(false);
                }}
              />
              {colors.removeColor !== null && (
                <div className="mt-3 space-y-3">
                  <div className="flex items-center gap-2">
                    <ColorWell
                      label="Couleur à rendre transparente"
                      value={colors.removeColor}
                      onChange={(c) => setColors({ removeColor: c })}
                    />
                    <button
                      type="button"
                      aria-pressed={picking}
                      onClick={() => setPicking((v) => !v)}
                      className={cn(
                        buttonClass,
                        "flex-1",
                        picking && "bg-lime-400 text-zinc-950 hover:bg-lime-300"
                      )}
                    >
                      <Pipette className="h-4 w-4" />
                      Choisir dans l'image
                    </button>
                  </div>
                  <Slider
                    label="Tolérance"
                    display={`${colors.tolerance} %`}
                    min={0}
                    max={60}
                    value={colors.tolerance}
                    onChange={(v) => setColors({ tolerance: v })}
                  />
                </div>
              )}
            </Section>

            {hasDrawing && (
              <Section title="Dessin actuel">
                <Segmented
                  label="Dessin actuel"
                  value={placement}
                  onChange={(v) => setSettings((s) => ({ ...s, placement: v }))}
                  options={[
                    { value: "replace", label: "Le remplacer" },
                    { value: "over", label: "Importer par-dessus" },
                  ]}
                />
              </Section>
            )}
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-zinc-800 px-5 py-3">
          <button type="button" onClick={onCancel} className={buttonClass}>
            Annuler
          </button>
          <button
            type="button"
            onClick={apply}
            className="rounded-lg bg-lime-400 px-4 py-2 text-sm font-bold text-zinc-950 transition-colors hover:bg-lime-300"
          >
            Importer en {width} × {height} px
          </button>
        </div>
      </div>
    </dialog>
  );
}
