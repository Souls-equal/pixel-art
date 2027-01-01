import { useLayoutEffect, useRef, useState, type Ref } from "react";
import { drawPixels, type Snapshot } from "../lib/art";
import { insideSelection, type Selection } from "../lib/selection";
import type { Thickness } from "../lib/model3d";
import { useI18n } from "../lib/i18n";
import { cn } from "../utils/cn";

interface PixelCanvasProps {
  ref: Ref<HTMLCanvasElement>;
  doc: Snapshot;
  visible: boolean;
  /** Taille d'une case à l'écran, en pixels CSS */
  zoom: number;
  /** Espace qui contient la toile, pour la caler sur un pixel d'écran entier */
  viewport: { w: number; h: number };
  showGrid: boolean;
  brush: number;
  /** Cercle du pinceau sous le curseur (masqué par l'outil Déplacer) */
  showBrush?: boolean;
  /** Couche d'épaisseur (mode 3D) : les pixels plats sont assombris */
  thickness?: Thickness | null;
  /** Cases à mettre en évidence (aperçu de l'outil Remplacer) */
  highlight?: Uint8Array | null;
  /** Cases protégées des variantes de matériau (teintées en ambre) */
  protectedCells?: Uint8Array | null;
  /** Calque de référence (modèle importé) : gris translucide sous le dessin */
  reference?: { data: Uint8ClampedArray; width: number; height: number } | null;
  /** Opacité du calque de référence, de 0 à 1 */
  referenceAlpha?: number;
  /** Sélection courante (rectangle ou couleur) */
  selection?: Selection | null;
  /** Bulle affichée à côté du curseur */
  note?: string | null;
  /** Curseur imposé par l'extérieur (toile survolée depuis le fond du workspace) */
  hoverCell?: { x: number; y: number } | null;
  onHover?: (cell: { x: number; y: number } | null) => void;
  onDown: (x: number, y: number, e: React.PointerEvent) => void;
  onMove: (x: number, y: number, e: React.PointerEvent) => void;
  onUp: (cancelled: boolean) => void;
}

/** En dessous de ce zoom, la grille masquerait le dessin */
const MIN_GRID_ZOOM = 4;

const gridLines = (step: number, rgba: string) => ({
  backgroundImage: `linear-gradient(to right, ${rgba} 1px, transparent 1px), linear-gradient(to bottom, ${rgba} 1px, transparent 1px)`,
  backgroundSize: `${step}px ${step}px`,
});

export default function PixelCanvas({
  ref,
  doc,
  visible,
  zoom,
  viewport,
  showGrid,
  brush,
  showBrush = true,
  thickness,
  protectedCells = null,
  reference = null,
  referenceAlpha = 0.42,
  highlight = null,
  selection = null,
  note = null,
  hoverCell = null,
  onHover,
  onDown,
  onMove,
  onUp,
}: PixelCanvasProps) {
  const { t } = useI18n();
  const { width, height, pixels } = doc;
  const drawRef = useRef<HTMLCanvasElement | null>(null);
  const referenceRef = useRef<HTMLCanvasElement | null>(null);
  const selectionRef = useRef<HTMLCanvasElement | null>(null);
  const veilRef = useRef<HTMLCanvasElement | null>(null);
  const veilDataRef = useRef<{ key: string; data: ImageData } | null>(null);
  const markRef = useRef<HTMLCanvasElement | null>(null);
  const protectRef = useRef<HTMLCanvasElement | null>(null);
  const markDataRef = useRef<{ key: string; data: ImageData } | null>(null);
  const [innerHover, setInnerHover] = useState<{ x: number; y: number } | null>(null);
  // Le curseur peut venir de la toile (souris sur le dessin) ou du fond du
  // workspace quand le geste a commencé en dehors : on garde une seule bulle
  const hover = hoverCell ?? innerHover;
  /** Cellule réellement dans la toile : au-delà, pas de valeur à lire */
  const insideHover =
    hover && hover.x >= 0 && hover.y >= 0 && hover.x < width && hover.y < height ? hover : null;

  // Calque de référence : un pixel par case, sous le dessin
  useLayoutEffect(() => {
    const canvas = referenceRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx || !reference) return;
    if (reference.width !== width || reference.height !== height) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      return;
    }
    const image = new ImageData(width, height);
    image.data.set(reference.data);
    ctx.putImageData(image, 0, 0);
  }, [reference, width, height]);

  // Le canvas a une résolution de 1 pixel par case ; le CSS l'agrandit
  useLayoutEffect(() => {
    const ctx = drawRef.current?.getContext("2d");
    if (ctx) drawPixels(ctx, pixels, width, height);
  }, [pixels, width, height]);

  // En mode 3D, les pixels sans volume sont assombris
  useLayoutEffect(() => {
    const canvas = veilRef.current;
    if (!canvas || !thickness) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    // L'ImageData est réutilisée : peindre ne doit pas allouer à chaque geste
    const key = `${width}x${height}`;
    if (veilDataRef.current?.key !== key) {
      veilDataRef.current = { key, data: new ImageData(width, height) };
    }
    const veil = veilDataRef.current.data;
    veil.data.fill(0);
    for (let i = 0; i < width * height; i++) {
      if (pixels[i] !== 0 && !thickness[i]) veil.data[i * 4 + 3] = 165;
    }
    ctx.putImageData(veil, 0, 0);
  }, [thickness, pixels, width, height]);

  // Aperçu de l'outil Remplacer : les cases concernées passent en vert
  useLayoutEffect(() => {
    const canvas = markRef.current;
    if (!canvas || !highlight) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const key = `${width}x${height}`;
    if (markDataRef.current?.key !== key) {
      markDataRef.current = { key, data: new ImageData(width, height) };
    }
    const mark = markDataRef.current.data;
    mark.data.fill(0);
    for (let i = 0; i < highlight.length; i++) {
      if (!highlight[i]) continue;
      mark.data[i * 4] = 163;
      mark.data[i * 4 + 1] = 230;
      mark.data[i * 4 + 2] = 53;
      mark.data[i * 4 + 3] = 120;
    }
    ctx.putImageData(mark, 0, 0);
  }, [highlight, width, height]);

  // Zone non affectée des variantes : case ambre sur les pixels protégés
  useLayoutEffect(() => {
    const canvas = protectRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const image = new ImageData(width, height);
    const data = image.data;
    for (let i = 0; i < width * height; i++) {
      if (!protectedCells?.[i]) continue;
      data[i * 4] = 245;
      data[i * 4 + 1] = 158;
      data[i * 4 + 2] = 11;
      data[i * 4 + 3] = 96;
    }
    ctx.putImageData(image, 0, 0);
  }, [protectedCells, width, height]);

  /** Teinte verte translucide + contour sur les cases sélectionnées */
  useLayoutEffect(() => {
    const canvas = selectionRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    ctx.clearRect(0, 0, width, height);
    if (!selection) return;
    const image = ctx.createImageData(width, height);
    const data = image.data;
    const { x: sx, y: sy, w: sw, h: sh, mask } = selection;
    const selected = (x: number, y: number) => {
      const i = x - sx;
      const j = y - sy;
      if (i < 0 || j < 0 || i >= sw || j >= sh) return false;
      return mask[j * sw + i] === 1;
    };
    for (let j = 0; j < sh; j++) {
      const y = sy + j;
      if (y < 0 || y >= height) continue;
      for (let i = 0; i < sw; i++) {
        if (mask[j * sw + i] !== 1) continue;
        const x = sx + i;
        if (x < 0 || x >= width) continue;
        const edge =
          !selected(x - 1, y) || !selected(x + 1, y) || !selected(x, y - 1) || !selected(x, y + 1);
        const at = (y * width + x) * 4;
        data[at] = 163; // lime-400
        data[at + 1] = 230;
        data[at + 2] = 53;
        data[at + 3] = edge ? 255 : 60;
      }
    }
    ctx.putImageData(image, 0, 0);
  }, [selection, width, height, zoom]);

  const cellAt = (e: React.PointerEvent) => {
    const r = drawRef.current!.getBoundingClientRect();
    return {
      x: Math.floor(((e.clientX - r.left) / r.width) * width),
      y: Math.floor(((e.clientY - r.top) / r.height) * height),
    };
  };

  const checker = Math.max(zoom, 8) * 2;
  const offset = (brush - 1) >> 1;

  return (
    <div
      className={cn(
        // Pas d'overflow hidden : le curseur du pinceau doit déborder de la toile
        "relative shrink-0 shadow-[0_0_0_1px_rgba(255,255,255,0.12)]",
        !visible && "invisible"
      )}
      style={{
        width: width * zoom,
        height: height * zoom,
        // Un écart impair centrerait la toile sur un demi-pixel et brouillerait la grille
        marginLeft: Math.abs(Math.round(viewport.w - width * zoom)) % 2,
        marginTop: Math.abs(Math.round(viewport.h - height * zoom)) % 2,
        background: `repeating-conic-gradient(#d9d9de 0 25%, #f4f4f5 0 50%) 0 0 / ${checker}px ${checker}px`,
      }}
    >
      {reference && (
        <canvas
          ref={referenceRef}
          width={width}
          height={height}
          aria-hidden
          className="pointer-events-none absolute inset-0 h-full w-full"
          style={{ opacity: referenceAlpha, ...(zoom >= 1 ? { imageRendering: "pixelated" } : {}) }}
        />
      )}

      <canvas
        ref={(el) => {
          drawRef.current = el;
          if (typeof ref === "function") ref(el);
          else if (ref) ref.current = el;
        }}
        width={width}
        height={height}
        aria-label={t("Zone de dessin de {w} par {h} pixels", { w: width, h: height })}
        className={cn(
          "absolute inset-0 h-full w-full touch-none select-none",
          zoom >= 1 && "pixelated",
          selection && insideHover && insideSelection(selection, insideHover.x, insideHover.y)
            ? "cursor-move"
            : "cursor-crosshair"
        )}
        onPointerDown={(e) => {
          if (e.button === 1) e.preventDefault();
          e.currentTarget.setPointerCapture(e.pointerId);
          const { x, y } = cellAt(e);
          onDown(x, y, e);
        }}
        onPointerMove={(e) => {
          const { x, y } = cellAt(e);
          if (e.pointerType !== "touch" && (innerHover?.x !== x || innerHover?.y !== y)) {
            setInnerHover({ x, y });
            onHover?.({ x, y });
          }
          onMove(x, y, e);
        }}
        onPointerUp={() => onUp(false)}
        onPointerCancel={() => onUp(true)}
        onPointerLeave={() => {
          setInnerHover(null);
          onHover?.(null);
        }}
        onContextMenu={(e) => e.preventDefault()}
      />

      {highlight && (
        <canvas
          ref={markRef}
          width={width}
          height={height}
          aria-hidden
          className="pointer-events-none absolute inset-0 h-full w-full"
        />
      )}

      {thickness && (
        <canvas
          ref={veilRef}
          width={width}
          height={height}
          aria-hidden
          className="pointer-events-none absolute inset-0 h-full w-full"
        />
      )}

      {note && insideHover && (
        <div
          className="pointer-events-none absolute whitespace-nowrap rounded bg-zinc-950/90 px-1 py-0.5 text-[10px] font-semibold tabular-nums text-lime-300 ring-1 ring-zinc-700"
          style={{
            left: Math.min(insideHover.x * zoom + zoom, width * zoom - 96),
            top: Math.max(0, insideHover.y * zoom - 16),
          }}
        >
          {note}
        </div>
      )}

      {thickness && insideHover && zoom >= 2 && (
        <div
          className="pointer-events-none absolute whitespace-nowrap rounded bg-zinc-950/90 px-1 py-0.5 text-[10px] font-semibold tabular-nums text-lime-300 ring-1 ring-zinc-700"
          style={{
            left: Math.min(insideHover.x * zoom, width * zoom - 46),
            top: Math.max(0, insideHover.y * zoom - 16),
          }}
        >
          {thickness[insideHover.y * width + insideHover.x] > 0
            ? t("ép. {n}", { n: thickness[insideHover.y * width + insideHover.x] })
            : t("1 px")}
        </div>
      )}

      {showGrid && zoom >= MIN_GRID_ZOOM && (
        <>
          <div
            className="pointer-events-none absolute inset-0"
            style={gridLines(zoom, "rgba(120,120,130,0.3)")}
          />
          {Math.max(width, height) > 8 && (
            <div
              className="pointer-events-none absolute inset-0"
              style={gridLines(zoom * 8, "rgba(120,120,130,0.55)")}
            />
          )}
        </>
      )}

      {protectedCells && (
        <canvas
          ref={protectRef}
          width={width}
          height={height}
          aria-hidden
          className="pointer-events-none absolute inset-0 h-full w-full"
        />
      )}

      {selection && (
        <canvas
          ref={selectionRef}
          width={width}
          height={height}
          aria-hidden
          className={cn(
            "pointer-events-none absolute inset-0 h-full w-full",
            zoom >= 1 && "pixelated"
          )}
        />
      )}

      {hover && showBrush && zoom * brush >= 4 && (
        <div
          className="pointer-events-none absolute border border-zinc-950 outline outline-white"
          style={{
            left: (hover.x - offset) * zoom,
            top: (hover.y - offset) * zoom,
            width: brush * zoom,
            height: brush * zoom,
          }}
        />
      )}
    </div>
  );
}
