import { useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  FlipVertical2,
  FlipHorizontal2,
  LocateFixed,
  Pipette,
  RotateCw,
  ScanSearch,
  X,
} from "lucide-react";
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
  FULL_CROP,
  colorize,
  cropToSourceSize,
  guessNativeSize,
  normalizeCrop,
  sampleImage,
  type ImportColors,
  type ImportCrop,
  type ImportGeometry,
  type ImportSource,
  type NativeSize,
  type Sampling,
} from "../lib/importImage";
import CropSelector from "./CropSelector";
import { centerCrop, cropAspect, sizeForAspect, snapCrop, squareCrop } from "../lib/crop";
import { useI18n } from "../lib/i18n";
import { cn } from "../utils/cn";
import { ColorWell, Section, Segmented, Slider, Toggle, buttonClass, inputClass } from "./ui";

type ZoneMode = "keep" | "ratio" | "native" | "custom";

interface CustomSize {
  /** Suivre les proportions de la sélection plutôt que largeur / hauteur libres */
  lock: boolean;
  /** Plus grande dimension du rendu quand les proportions sont verrouillées */
  longest: number;
  width: number;
  height: number;
}

interface IntegerReduction {
  on: boolean;
  /** 1 pixel du résultat = factor × factor pixels de l'image */
  factor: number;
}

interface Settings {
  zone: ZoneMode;
  custom: CustomSize;
  integer: IntegerReduction;
  geometry: ImportGeometry;
  colors: ImportColors;
  placement: "replace" | "over";
}

const NEUTRAL = { brightness: 0, contrast: 0, saturation: 0 };

const DEFAULTS = (current: Snapshot): Settings => ({
  zone: "keep",
  custom: {
    lock: true,
    longest: Math.max(current.width, current.height),
    width: current.width,
    height: current.height,
  },
  integer: { on: false, factor: 2 },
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
});

const MY_COLORS = "Mes couleurs";
const MIN_ZOOM = 1 / 8;
const MAX_ZOOM = 8;
const SIZE_PRESETS = [16, 24, 32, 48, 64, 96, 128];

function customSize(s: Settings, src: ImportSource) {
  if (!s.custom.lock) return { width: s.custom.width, height: s.custom.height };
  return sizeForAspect(cropAspect(src, s.geometry.crop, s.geometry.turns), s.custom.longest);
}

function gridOf(s: Settings, src: ImportSource) {
  const factor = Math.max(1, Math.round(s.integer.factor));
  return s.integer.on ? { x: factor / src.width, y: factor / src.height } : null;
}

function zoneFor(s: Settings, src: ImportSource, current: Snapshot) {
  if (s.zone === "keep") return { width: current.width, height: current.height };
  if (s.zone === "custom") {
    if (s.integer.on) {
      const base = cropToSourceSize(src, s.geometry.crop ?? FULL_CROP, s.geometry.turns);
      const factor = Math.max(1, Math.round(s.integer.factor));
      return {
        width: clamp(Math.floor(base.width / factor), 1, MAX_SIZE),
        height: clamp(Math.floor(base.height / factor), 1, MAX_SIZE),
      };
    }
    const size = customSize(s, src);
    return {
      width: clamp(Math.round(size.width), 1, MAX_SIZE),
      height: clamp(Math.round(size.height), 1, MAX_SIZE),
    };
  }
  const base = cropToSourceSize(src, s.geometry.crop ?? FULL_CROP, s.geometry.turns);
  const longest = Math.max(base.width, base.height);
  const target =
    s.zone === "native" ? Math.min(MAX_SIZE, longest) : Math.max(current.width, current.height);
  return {
    width: Math.max(1, Math.round((base.width * target) / longest)),
    height: Math.max(1, Math.round((base.height * target) / longest)),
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
  const { t } = useI18n();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const [settings, setSettings] = useState<Settings>(() => DEFAULTS(current));
  const [paletteName, setPaletteName] = useState(PALETTES[0].name);
  const [picking, setPicking] = useState(false);
  /** Résultat de « Deviner la taille native » : null = pas encore demandé */
  const [guess, setGuess] = useState<NativeSize | "none" | null>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const dragRef = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);

  const { geometry, colors, placement, custom } = settings;
  const setGeometry = (patch: Partial<ImportGeometry>) =>
    setSettings((s) => ({ ...s, geometry: { ...s.geometry, ...patch } }));
  const setColors = (patch: Partial<ImportColors>) =>
    setSettings((s) => ({ ...s, colors: { ...s.colors, ...patch } }));
  const setCustom = (patch: Partial<CustomSize>) =>
    setSettings((s) => ({ ...s, custom: { ...s.custom, ...patch } }));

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
  const { width, height } = zoneFor(live, source, current);
  const crop = geometry.crop;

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

  /* ---------------- Sélection dans l'image ---------------- */

  const setCropMode = (on: boolean) => {
    setGuess(null);
    setSettings((s) => {
      if (!on) {
        return {
          ...s,
          zone: s.zone === "custom" ? "keep" : s.zone,
          geometry: { ...s.geometry, crop: null, zoom: 1, offsetX: 0, offsetY: 0 },
        };
      }
      // La sélection devient la référence : taille personnalisée, sans zoom résiduel
      return {
        ...s,
        zone: "custom",
        geometry: { ...s.geometry, crop: FULL_CROP, zoom: 1, offsetX: 0, offsetY: 0 },
      };
    });
  };

  /** Grille d'alignement courante (réduction entière) */
  const grid = gridOf(settings, source);

  const setCrop = (next: ImportCrop) => {
    setGuess(null);
    setGeometry({ crop: normalizeCrop(snapCrop(next, grid)) });
  };

  const applyGrid = (s: Settings): ImportCrop | null =>
    s.geometry.crop ? normalizeCrop(snapCrop(s.geometry.crop, gridOf(s, source))) : null;

  const setIntegerOn = (on: boolean) =>
    setSettings((s) => {
      if (!on) return { ...s, integer: { ...s.integer, on } };
      // On propose le facteur qui garde la taille de rendu actuelle
      const base = cropToSourceSize(source, s.geometry.crop ?? FULL_CROP, s.geometry.turns);
      const box = zoneFor(s, source, current);
      const factor = clamp(Math.round(base.width / Math.max(1, box.width)), 1, 16);
      const next: Settings = { ...s, zone: "custom", integer: { on, factor } };
      return { ...next, geometry: { ...next.geometry, crop: applyGrid(next) } };
    });

  const setFactor = (value: number) =>
    setSettings((s) => {
      const factor = clamp(Math.round(value), 1, 16);
      const next: Settings = { ...s, integer: { on: s.integer.on, factor } };
      return { ...next, geometry: { ...next.geometry, crop: applyGrid(next) } };
    });

  /**
   * Estime la résolution d'origine de la sélection (une épée dans une planche)
   * et cale le rendu dessus : 1 pixel d'origine = 1 pixel du résultat.
   */
  const detectNative = () => {
    const found = guessNativeSize(source, geometry.crop ?? FULL_CROP, geometry.turns);
    if (!found) {
      setGuess("none");
      return;
    }
    setGuess(found);
    setSettings((s) => ({
      ...s,
      zone: "custom",
      integer: { ...s.integer, on: false },
      custom: {
        lock: false,
        longest: Math.max(found.width, found.height),
        width: found.width,
        height: found.height,
      },
      // Une résolution d'origine n'a de sens qu'avec le vote par bloc
      geometry: { ...s.geometry, sampling: "block" },
    }));
  };

  const makeSquare = () => crop && setCrop(squareCrop(source, crop));
  const recenter = () => crop && setCrop(centerCrop(crop));

  const setResolution = (n: number) =>
    setSettings((s) => {
      const longest = clamp(Math.round(n), 1, MAX_SIZE);
      if (s.custom.lock) return { ...s, custom: { ...s.custom, longest } };
      const f = longest / (Math.max(s.custom.width, s.custom.height) || 1);
      return {
        ...s,
        custom: {
          ...s.custom,
          width: Math.max(1, Math.round(s.custom.width * f)),
          height: Math.max(1, Math.round(s.custom.height * f)),
        },
      };
    });

  const setLock = (lock: boolean) =>
    setSettings((s) => {
      const size = customSize(s, source);
      return lock
        ? { ...s, custom: { ...s.custom, lock, longest: Math.max(size.width, size.height) } }
        : { ...s, custom: { ...s.custom, lock, width: size.width, height: size.height } };
    });

  const apply = () => {
    // Recalcul depuis les réglages affichés, l'aperçu pouvant avoir un temps de retard
    if (!pending) return onApply({ width, height, pixels });
    const zone = zoneFor(settings, source, current);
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
  const cropInfo = crop ? cropToSourceSize(source, crop, geometry.turns) : null;
  const zoneOptions = (["keep", "ratio", "native", "custom"] as const).map((mode) => {
    const z = zoneFor({ ...settings, zone: mode }, source, current);
    const label = {
      keep: t("Garder ma zone"),
      ratio: crop ? t("Proportions de la sélection") : t("Proportions de l'image"),
      native: t("Taille réelle (1 px source = 1 px)"),
      custom: t("Personnalisée"),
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
            <h2 id="import-title" className="font-semibold">{t("Personnaliser l'image")}</h2>
            <p className="truncate text-xs text-zinc-400">
              {source.name}, {source.width} × {source.height} px
            </p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label={t("Fermer")}
            className="ml-auto rounded-lg p-2 text-zinc-300 hover:bg-zinc-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex min-h-0 flex-1 flex-col md:flex-row">
          {/* Aperçu */}
          <div
            className={cn(
              "flex shrink-0 flex-col md:h-auto md:min-w-0 md:flex-1",
              crop ? "h-[62%]" : "h-[38%]"
            )}
          >
            {crop && (
              <div className="flex min-h-0 flex-1 flex-col border-b border-zinc-800">
                <div className="flex items-baseline justify-between gap-3 px-4 pt-2 text-xs">
                  <span className="font-semibold text-zinc-300">{t("Image source")}</span>
                  <span className="truncate tabular-nums text-zinc-400">
                    {t("{w} × {h} px selected", { w: cropInfo!.width, h: cropInfo!.height })}
                  </span>
                </div>
                <div className="flex min-h-0 flex-1 p-2 pt-1.5">
                  <CropSelector
                    source={source}
                    crop={crop}
                    aspect={
                      !settings.integer.on && custom.lock
                        ? cropAspect(source, crop, geometry.turns)
                        : null
                    }
                    grid={grid}
                    onChange={setCrop}
                  />
                </div>
              </div>
            )}
            {crop && (
              <div className="flex items-baseline justify-between gap-3 px-4 pt-2 text-xs">
                <span className="font-semibold text-zinc-300">{t("Aperçu du rendu")}</span>
                <span className="truncate tabular-nums text-zinc-400">
                  {width} × {height} px
                </span>
              </div>
            )}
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
                aria-label={t("Aperçu du résultat")}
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
                ? t("Cliquez sur la couleur à rendre transparente.")
                : crop
                  ? t("Glissez dans l'image source pour tracer la partie à importer.")
                  : t("Glissez pour déplacer l'image, molette pour zoomer.")}
            </p>
          </div>

          {/* Réglages */}
          <div className="min-h-0 flex-1 overflow-y-auto border-zinc-800 max-md:border-t md:w-[340px] md:flex-none md:border-l">
            <Section title={t("Partie de l'image")}>
              <Segmented
                label={t("Partie de l'image à importer")}
                value={crop ? "crop" : "all"}
                onChange={(v) => setCropMode(v === "crop")}
                options={[
                  { value: "all", label: t("Toute l'image") },
                  { value: "crop", label: t("Sélectionner") },
                ]}
              />
              {crop ? (
                <>
                  <p className="mt-3 text-xs text-zinc-400">
                    {t("Sélection de", undefined) + " "}
                    <span className="tabular-nums text-zinc-200">
                      {cropInfo!.width} × {cropInfo!.height} px
                    </span>{" "}
                    {t("({pw} % × {ph} % de l'image)", {
                      pw: Math.round(crop.w * 100),
                      ph: Math.round(crop.h * 100),
                    })}
                  </p>
                  <div className="mt-3 grid grid-cols-3 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setCrop(FULL_CROP)}
                      className={cn(buttonClass, "px-2 text-xs")}
                    >{t("Tout")}</button>
                    <button
                      type="button"
                      onClick={makeSquare}
                      className={cn(buttonClass, "px-2 text-xs")}
                    >{t("Carré")}</button>
                    <button
                      type="button"
                      onClick={recenter}
                      className={cn(buttonClass, "px-2 text-xs")}
                    >{t("Centrer")}</button>
                  </div>
                  <p className="mt-2 text-xs text-zinc-500">{t("Flèches : déplacer, Maj + flèches : redimensionner.")}</p>
                </>
              ) : (
                <p className="mt-3 text-xs text-zinc-500">{t("Importez l'image entière, ou choisissez la partie à garder.")}</p>
              )}
            </Section>

            <Section title={t("Taille du rendu")}>
              <div role="radiogroup" aria-label={t("Taille du rendu")} className="space-y-1">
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

              {settings.zone === "custom" && (
                <div className="mt-4 space-y-3">
                  <Toggle
                    label={t("Réduction entière (pixels nets)")}
                    checked={settings.integer.on}
                    onChange={setIntegerOn}
                  />
                  {settings.integer.on ? (
                    <>
                      <Slider
                        label={t("Facteur de réduction")}
                        display={`× ${settings.integer.factor}`}
                        min={1}
                        max={16}
                        value={settings.integer.factor}
                        onChange={setFactor}
                      />
                      <p className="text-xs text-zinc-400">
                        {t("1 pixel du résultat =", undefined) + " "}
                        <span className="tabular-nums text-zinc-200">
                          {settings.integer.factor} × {settings.integer.factor}
                        </span>{" "}
                        {t("pixels de l'image →", undefined) + " "}
                        <span className="tabular-nums text-zinc-200">
                          {width} × {height} px
                        </span>
                      </p>
                      <p className="text-xs text-zinc-500">{t("La sélection s'aligne sur la grille du facteur : chaque pixel vient d'un carré plein, sans dégradé.")}</p>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={detectNative}
                        className={cn(
                          buttonClass,
                          "flex w-full items-center justify-center gap-2 text-xs"
                        )}
                      >
                        <ScanSearch className="h-4 w-4" />{t("Deviner la taille native")}</button>
                      {guess === "none" && (
                        <p className="text-xs leading-relaxed text-zinc-400">{t("Aucune grille régulière reconnue : cette sélection ne ressemble pas à du pixel art agrandi. Réglez la taille à la main (netteté « Bloc »).")}</p>
                      )}
                      {guess && guess !== "none" && (
                        <p className="text-xs leading-relaxed text-zinc-400">
                          {t("Grille détectée : 1 pixel d'origine ≈", undefined) + " "}
                          <span className="tabular-nums text-zinc-200">{guess.scale} px</span>{" "}
                          {t("de l'image →", undefined) + " "}
                          <span className="tabular-nums text-zinc-200">
                            {guess.width} × {guess.height} px
                          </span>
                          {t(". Netteté « Bloc » appliquée : chaque pixel vient d'un carré plein.")}
                        </p>
                      )}
                      <Toggle
                        label={t("Conserver les proportions")}
                        checked={custom.lock}
                        onChange={setLock}
                      />
                      {custom.lock ? (
                        <>
                          <Slider
                            label={t("Résolution")}
                            display={`${Math.max(width, height)} px`}
                            min={4}
                            max={Math.max(256, Math.min(MAX_SIZE, custom.longest))}
                            value={custom.longest}
                            onChange={(v) => setCustom({ longest: clamp(v, 1, MAX_SIZE) })}
                          />
                          <p className="text-xs text-zinc-400">
                            Rendu :{" "}
                            <span className="tabular-nums text-zinc-200">
                              {width} × {height} px
                            </span>
                          </p>
                        </>
                      ) : (
                        <div className="flex items-end gap-2">
                          {(["width", "height"] as const).map((key) => (
                            <label key={key} className="flex-1 text-xs text-zinc-300">
                              {t(key === "width" ? "Largeur" : "Hauteur")}
                              <input
                                type="number"
                                min={1}
                                max={MAX_SIZE}
                                value={custom[key]}
                                onChange={(e) => {
                                  const v = clamp(Number(e.target.value) || 1, 1, MAX_SIZE);
                                  setCustom({ [key]: v });
                                }}
                                className={cn(inputClass, "mt-1")}
                              />
                            </label>
                          ))}
                        </div>
                      )}
                      <div>
                        <p className="mb-1.5 text-xs text-zinc-300">{t("Résolutions rapides")}</p>
                        <div className="grid grid-cols-4 gap-1.5">
                          {SIZE_PRESETS.map((n) => (
                            <button
                              key={n}
                              type="button"
                              onClick={() => setResolution(n)}
                              className={cn(
                                buttonClass,
                                "px-1 py-1 text-xs tabular-nums",
                                Math.max(width, height) === n &&
                                  "bg-lime-400 text-zinc-950 hover:bg-lime-300"
                              )}
                            >
                              {n}
                            </button>
                          ))}
                        </div>
                      </div>
                    </>
                  )}
                </div>
              )}
            </Section>

            <Section title={t("Cadrage")}>
              <Segmented
                label={t("Ajustement")}
                value={geometry.fit}
                onChange={(v) => setGeometry({ fit: v, zoom: 1, offsetX: 0, offsetY: 0 })}
                options={[
                  { value: "contain", label: t("Entière") },
                  { value: "cover", label: t("Remplir") },
                  { value: "stretch", label: t("Étirer") },
                ]}
              />
              <div className="mt-4">
                <Slider
                  label={t("Zoom")}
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
                    label: t("Pivoter d'un quart de tour"),
                    icon: RotateCw,
                    run: () => setGeometry({ turns: (geometry.turns + 1) % 4 }),
                  },
                  {
                    label: t("Retourner horizontalement"),
                    icon: FlipVertical2,
                    run: () => setGeometry({ flipX: !geometry.flipX }),
                  },
                  {
                    label: t("Retourner verticalement"),
                    icon: FlipHorizontal2,
                    run: () => setGeometry({ flipY: !geometry.flipY }),
                  },
                  {
                    label: t("Recentrer"),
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

            <Section title={t("Style pixel")}>
              <Slider
                label={t("Taille des pixels")}
                display={`${geometry.block} px`}
                min={1}
                max={Math.max(maxBlock, geometry.block)}
                value={geometry.block}
                onChange={(v) => setGeometry({ block: v })}
              />
              <p className="mb-1.5 mt-4 text-xs text-zinc-300">{t("Netteté de la réduction")}</p>
              <Segmented<Sampling>
                label={t("Netteté de la réduction")}
                value={geometry.sampling}
                onChange={(v) => setGeometry({ sampling: v })}
                options={[
                  { value: "block", label: t("Bloc") },
                  { value: "nearest", label: t("Voisin") },
                  { value: "smooth", label: t("Douce") },
                ]}
              />
              <p className="mt-2 text-xs leading-relaxed text-zinc-500">
                {geometry.sampling === "block" &&
                  t("Chaque pixel prend la couleur dominante de son carré source : aucun dégradé, même sur un JPEG ou une image mal alignée.")}
                {geometry.sampling === "nearest" &&
                  t("Un pixel source par pixel du résultat : net, à condition que l'image soit déjà à la bonne échelle.")}
                {geometry.sampling === "smooth" &&
                  t("Interpolation douce : adaptée aux photos, mais elle transforme le pixel art en dégradé.")}
              </p>
            </Section>

            <Section title={t("Couleurs")}>
              <Segmented
                label={t("Couleurs")}
                value={colors.mode}
                onChange={(v) => setColors({ mode: v })}
                options={[
                  { value: "all", label: t("Toutes") },
                  { value: "reduce", label: t("Limiter") },
                  { value: "palette", label: t("Palette") },
                ]}
              />
              {colors.mode === "reduce" && (
                <div className="mt-4">
                  <Slider
                    label={t("Nombre de couleurs")}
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
                    aria-label={t("Palette à appliquer")}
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
                    label={t("Tramage des dégradés")}
                    checked={colors.dither}
                    onChange={(v) => setColors({ dither: v })}
                  />
                </div>
              )}
              <div className="mt-4 space-y-3">
                {(
                  [
                    ["brightness", t("Luminosité")],
                    ["contrast", t("Contraste")],
                    ["saturation", t("Saturation")],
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
                  >{t("Remettre ces trois réglages à zéro")}</button>
                )}
              </div>
            </Section>

            <Section title={t("Transparence")}>
              <Toggle
                label={t("Rendre une couleur transparente")}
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
                      label={t("Couleur à rendre transparente")}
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
                      <Pipette className="h-4 w-4" />{t("Choisir dans l'image")}</button>
                  </div>
                  <Slider
                    label={t("Tolérance")}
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
              <Section title={t("Dessin actuel")}>
                <Segmented
                  label={t("Dessin actuel")}
                  value={placement}
                  onChange={(v) => setSettings((s) => ({ ...s, placement: v }))}
                  options={[
                    { value: "replace", label: t("Le remplacer") },
                    { value: "over", label: t("Importer par-dessus") },
                  ]}
                />
              </Section>
            )}
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-zinc-800 px-5 py-3">
          <p aria-live="polite" className="mr-auto hidden text-xs text-zinc-400 sm:block">
            {pending
              ? t("Calcul de l'aperçu…")
              : t("Aperçu en direct — le dessin n'est modifié qu'à la validation.")}
          </p>
          <button type="button" onClick={onCancel} className={buttonClass}>{t("Annuler")}</button>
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
