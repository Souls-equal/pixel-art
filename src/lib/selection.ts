import type { Snapshot } from "./art";
import type { Thickness } from "./model3d";

/**
 * Sélection rectangulaire de cases, en coordonnées de case.
 * `x`, `y` : coin supérieur gauche ; `w`, `h` : taille en cases.
 */
export interface SelectionRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/** La case (x, y) est-elle dans la sélection ? */
export function insideRect(rect: SelectionRect, x: number, y: number): boolean {
  return x >= rect.x && y >= rect.y && x < rect.x + rect.w && y < rect.y + rect.h;
}

/**
 * Rectangle tracé entre deux cases (glisser), ramené dans la toile.
 * Rend `null` si le tracé ne couvre aucune case (clic sans déplacement).
 */
export function rectFromPoints(
  a: { x: number; y: number },
  b: { x: number; y: number },
  width: number,
  height: number
): SelectionRect | null {
  const x0 = clamp(Math.min(a.x, b.x), 0, width);
  const x1 = clamp(Math.max(a.x, b.x) + 1, 0, width);
  const y0 = clamp(Math.min(a.y, b.y), 0, height);
  const y1 = clamp(Math.max(a.y, b.y) + 1, 0, height);
  const w = x1 - x0;
  const h = y1 - y0;
  if (w <= 0 || h <= 0) return null;
  return { x: x0, y: y0, w, h };
}

/** Même rectangle décalé, découpé à la toile (null s'il n'en reste rien) */
export function shiftRect(
  rect: SelectionRect,
  dx: number,
  dy: number,
  width: number,
  height: number
): SelectionRect | null {
  const x0 = clamp(rect.x + dx, 0, width);
  const x1 = clamp(rect.x + rect.w + dx, 0, width);
  const y0 = clamp(rect.y + dy, 0, height);
  const y1 = clamp(rect.y + rect.h + dy, 0, height);
  if (x1 - x0 <= 0 || y1 - y0 <= 0) return null;
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/**
 * Déplace le contenu de la sélection de (dx, dy) cases.
 *
 * Ce qui sort de la toile est perdu, et la zone d'origine est vidée (cases
 * transparentes). Les épaisseurs suivent les pixels pour que le relief reste
 * aligné sur le dessin.
 */
export function moveSelection(
  doc: Snapshot,
  thickness: Thickness,
  rect: SelectionRect,
  dx: number,
  dy: number
): { doc: Snapshot; thickness: Thickness } {
  if (dx === 0 && dy === 0) return { doc, thickness };
  const { width, height, pixels } = doc;
  const next = pixels.slice();
  const nextThickness = thickness.slice();

  // 1. Vider la zone d'origine
  for (let y = Math.max(0, rect.y); y < Math.min(height, rect.y + rect.h); y++) {
    for (let x = Math.max(0, rect.x); x < Math.min(width, rect.x + rect.w); x++) {
      const i = y * width + x;
      next[i] = 0;
      nextThickness[i] = 0;
    }
  }

  // 2. Réécrire le contenu décalé (les cases hors toile sont simplement perdues)
  for (let y = Math.max(0, rect.y); y < Math.min(height, rect.y + rect.h); y++) {
    const ty = y + dy;
    if (ty < 0 || ty >= height) continue;
    for (let x = Math.max(0, rect.x); x < Math.min(width, rect.x + rect.w); x++) {
      const tx = x + dx;
      if (tx < 0 || tx >= width) continue;
      const from = y * width + x;
      const to = ty * width + tx;
      next[to] = pixels[from];
      nextThickness[to] = thickness[from];
    }
  }

  return { doc: { width, height, pixels: next }, thickness: nextThickness };
}
