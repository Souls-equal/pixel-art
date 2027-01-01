import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  cropFromDrag,
  insideCrop,
  moveCrop,
  resizeCrop,
  snapCrop,
  type CropEdge,
  type CropMode,
  type CropPoint,
} from "../lib/crop";
import type { ImportCrop, ImportSource } from "../lib/importImage";
import { useI18n } from "../lib/i18n";
import { cn } from "../utils/cn";

interface Drag {
  mode: CropMode;
  anchor: CropPoint;
  start: ImportCrop;
  /** Sélection avant le geste, restaurée si le clic n'a rien tracé */
  previous: ImportCrop;
  moved: boolean;
}

interface Props {
  source: ImportSource;
  crop: ImportCrop;
  /** Proportions imposées (largeur / hauteur, en pixels de l'image) ou `null` */
  aspect: number | null;
  /** Grille d'alignement (en fractions), pour une réduction entière */
  grid?: { x: number; y: number } | null;
  onChange: (crop: ImportCrop) => void;
}

const HANDLES: Array<{ edge: CropEdge; position: string; cursor: string }> = [
  { edge: "nw", position: "left-0 top-0", cursor: "nwse-resize" },
  { edge: "n", position: "left-1/2 top-0", cursor: "ns-resize" },
  { edge: "ne", position: "right-0 top-0", cursor: "nesw-resize" },
  { edge: "e", position: "right-0 top-1/2", cursor: "ew-resize" },
  { edge: "se", position: "bottom-0 right-0", cursor: "nwse-resize" },
  { edge: "s", position: "bottom-0 left-1/2", cursor: "ns-resize" },
  { edge: "sw", position: "bottom-0 left-0", cursor: "nesw-resize" },
  { edge: "w", position: "left-0 top-1/2", cursor: "ew-resize" },
];

export default function CropSelector({ source, crop, aspect, grid = null, onChange }: Props) {
  const { t } = useI18n();
  const paneRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [pane, setPane] = useState({ w: 0, h: 0 });
  const dragRef = useRef<Drag | null>(null);

  useEffect(() => {
    const el = paneRef.current;
    if (!el) return;
    const observer = new ResizeObserver(() => setPane({ w: el.clientWidth, h: el.clientHeight }));
    observer.observe(el);
    setPane({ w: el.clientWidth, h: el.clientHeight });
    return () => observer.disconnect();
  }, []);

  const fit =
    pane.w > 0 && pane.h > 0
      ? Math.min((pane.w - 16) / source.width, (pane.h - 16) / source.height)
      : 0;
  const dw = Math.max(1, Math.round(source.width * fit));
  const dh = Math.max(1, Math.round(source.height * fit));

  // Aperçu de l'image source à la taille d'affichage (net sur écran retina)
  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || fit <= 0) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.max(1, Math.round(dw * dpr));
    canvas.height = Math.max(1, Math.round(dh * dpr));
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(source.levels[0], 0, 0, canvas.width, canvas.height);
  }, [source, dw, dh, fit]);

  /** Contrainte de proportions dans l'espace des fractions : w = k × h */
  const k = aspect ? (aspect * source.height) / source.width : null;

  /** Toute modification passe par la grille d'alignement si elle est active */
  const emit = (next: ImportCrop) => onChange(snapCrop(next, grid));

  const point = (e: React.PointerEvent): CropPoint => {
    const r = canvasRef.current!.getBoundingClientRect();
    return {
      x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)),
      y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)),
    };
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    const target = (e.target as HTMLElement).closest<HTMLElement>("[data-handle]");
    const mode = (target?.dataset.handle as CropMode | undefined) ?? "new";
    const p = point(e);
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = { mode, anchor: p, start: crop, previous: crop, moved: false };
    // Un glissement dans l'image trace une nouvelle sélection
    if (mode === "new") emit(cropFromDrag(p, p, k));
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const drag = dragRef.current;
    if (!drag) return;
    const p = point(e);
    drag.moved = true;
    if (drag.mode === "move") {
      emit(moveCrop(drag.start, p.x - drag.anchor.x, p.y - drag.anchor.y));
    } else if (drag.mode === "new") {
      emit(cropFromDrag(drag.anchor, p, k));
    } else {
      emit(resizeCrop(drag.start, drag.mode, p, k));
    }
  };

  const onPointerUp = () => {
    const drag = dragRef.current;
    dragRef.current = null;
    // Un simple clic ne doit pas écraser la sélection
    if (drag?.mode === "new" && !drag.moved) onChange(drag.previous);
  };

  /** Flèches : déplacer ; Maj + flèches : redimensionner */
  const onKeyDown = (e: React.KeyboardEvent) => {
    const step = e.shiftKey ? 0.02 : 0.005;
    const dx =
      (e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0) * step;
    const dy =
      (e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0) * step;
    if (!dx && !dy) return;
    e.preventDefault();
    emit(
      e.shiftKey
        ? insideCrop({ ...crop, w: crop.w + dx, h: crop.h + dy })
        : moveCrop(crop, dx, dy)
    );
  };

  return (
    <div
      ref={paneRef}
      className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden rounded-lg bg-zinc-950/60"
    >
      {fit > 0 && (
        <div
          className="relative cursor-crosshair touch-none select-none overflow-hidden rounded-sm"
          style={{ width: dw, height: dh }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
        >
          <canvas
            ref={canvasRef}
            aria-label={t("Image source {w} × {h} px", { w: source.width, h: source.height })}
            className="block"
            style={{ width: dw, height: dh }}
          />
          {/* Voile sombre hors sélection */}
          <div
            className="pointer-events-none absolute shadow-[0_0_0_9999px_rgba(9,9,11,0.66)]"
            style={{
              left: `${crop.x * 100}%`,
              top: `${crop.y * 100}%`,
              width: `${crop.w * 100}%`,
              height: `${crop.h * 100}%`,
            }}
          />
          <div
            role="group"
            aria-label={t("Sélection à importer")}
            tabIndex={0}
            data-handle="move"
            onKeyDown={onKeyDown}
            className="absolute cursor-move border border-lime-400 outline-none focus-visible:border-2 focus-visible:border-lime-300"
            style={{
              left: `${crop.x * 100}%`,
              top: `${crop.y * 100}%`,
              width: `${crop.w * 100}%`,
              height: `${crop.h * 100}%`,
            }}
          >
            {HANDLES.map((h) => (
              <span
                key={h.edge}
                data-handle={h.edge}
                className={cn(
                  "absolute h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-[3px] border border-zinc-950 bg-lime-400",
                  h.position
                )}
                style={{ cursor: h.cursor }}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
