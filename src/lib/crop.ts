import { FULL_CROP, cropToSourceSize, type ImportCrop, type ImportSource } from "./importImage";

/** Taille minimale d'une sélection, en fraction de l'image */
export const MIN_CROP = 0.02;

export type CropEdge = "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w";
export type CropMode = CropEdge | "move" | "new";

export interface CropPoint {
  x: number;
  y: number;
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

/** Ramène une sélection dans l'image, avec une taille minimale */
export function insideCrop(c: ImportCrop): ImportCrop {
  const w = Math.min(1, Math.max(MIN_CROP, c.w));
  const h = Math.min(1, Math.max(MIN_CROP, c.h));
  return {
    w,
    h,
    x: clamp01(Math.min(1 - w, c.x)),
    y: clamp01(Math.min(1 - h, c.y)),
  };
}

/**
 * Redimensionne depuis `start` en suivant la poignée `mode`.
 * `k` est la contrainte de proportions exprimée en fractions : w = k × h.
 */
export function resizeCrop(
  start: ImportCrop,
  mode: CropMode,
  p: CropPoint,
  k: number | null
): ImportCrop {
  const right = start.x + start.w;
  const bottom = start.y + start.h;
  let w = start.w;
  let h = start.h;

  if (mode.includes("w")) w = Math.max(MIN_CROP, right - p.x);
  if (mode.includes("e")) w = Math.max(MIN_CROP, p.x - start.x);
  if (mode.includes("n")) h = Math.max(MIN_CROP, bottom - p.y);
  if (mode.includes("s")) h = Math.max(MIN_CROP, p.y - start.y);

  if (k) {
    // Le côté piloté par la poignée impose l'autre côté
    if (mode !== "n" && mode !== "s") h = w / k;
    else w = h * k;
  }

  // On garde fixes les bords opposés à la poignée
  const x = mode.includes("w") ? right - w : start.x;
  const y = mode.includes("n") ? bottom - h : start.y;
  return insideCrop({ x, y, w, h });
}

/** Rectangle tracé librement entre deux points */
export function cropFromDrag(anchor: CropPoint, p: CropPoint, k: number | null): ImportCrop {
  let w = Math.abs(p.x - anchor.x);
  let h = Math.abs(p.y - anchor.y);
  // L'axe dominant du geste impose la dimension contrainte
  if (k) {
    if (h > w) w = h * k;
    else h = w / k;
  }
  const x = p.x < anchor.x ? anchor.x - w : anchor.x;
  const y = p.y < anchor.y ? anchor.y - h : anchor.y;
  return insideCrop({ x, y, w: Math.max(MIN_CROP, w), h: Math.max(MIN_CROP, h) });
}

/** Déplace la sélection de (dx, dy) sans la faire sortir de l'image */
export function moveCrop(start: ImportCrop, dx: number, dy: number): ImportCrop {
  return insideCrop({ ...start, x: start.x + dx, y: start.y + dy });
}

/** Sélection carrée (en pixels de l'image), centrée sur la sélection actuelle */
export function squareCrop(src: Pick<ImportSource, "width" | "height">, crop: ImportCrop): ImportCrop {
  const side = Math.min(
    src.width,
    src.height,
    Math.max(crop.w * src.width, crop.h * src.height)
  );
  const w = side / src.width;
  const h = side / src.height;
  return insideCrop({ x: crop.x + crop.w / 2 - w / 2, y: crop.y + crop.h / 2 - h / 2, w, h });
}

export function centerCrop(crop: ImportCrop): ImportCrop {
  return { ...crop, x: (1 - crop.w) / 2, y: (1 - crop.h) / 2 };
}

/**
 * Aligne une sélection sur une grille donnée (en fractions de l'image).
 * Sert à garantir une réduction entière : chaque pixel du résultat couvre
 * exactement le même nombre de pixels source.
 */
export function snapCrop(c: ImportCrop, grid: { x: number; y: number } | null): ImportCrop {
  if (!grid || grid.x <= 0 || grid.y <= 0) return c;
  return insideCrop({
    x: Math.round(c.x / grid.x) * grid.x,
    y: Math.round(c.y / grid.y) * grid.y,
    w: Math.max(grid.x, Math.round(c.w / grid.x) * grid.x),
    h: Math.max(grid.y, Math.round(c.h / grid.y) * grid.y),
  });
}

/** Proportions de la sélection (ou de l'image entière), rotation comprise */
export function cropAspect(src: ImportSource, crop: ImportCrop | null, turns: number) {
  const { width, height } = cropToSourceSize(src, crop ?? FULL_CROP, turns);
  return width / height;
}

/** Taille de rendu dont la plus grande dimension vaut `longest`, dans les proportions données */
export function sizeForAspect(aspect: number, longest: number) {
  const l = Math.max(1, Math.round(longest));
  return aspect >= 1
    ? { width: l, height: Math.max(1, Math.round(l / aspect)) }
    : { width: Math.max(1, Math.round(l * aspect)), height: l };
}
