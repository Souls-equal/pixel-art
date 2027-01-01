import type { Snapshot } from "./art";
import type { Thickness } from "./model3d";

/**
 * Sélection : une boîte englobante (`x`, `y`, `w`, `h`) et un masque de cases.
 *
 * Le masque permet les sélections qui ne sont pas rectangulaires, comme « toutes
 * les cases d'une couleur ». Un rectangle est simplement un masque plein.
 */
export interface Selection {
  x: number;
  y: number;
  w: number;
  h: number;
  /** 1 = case sélectionnée, indexé dans la boîte (`indice = y * w + x`) */
  mask: Uint8Array;
  /** Nombre de cases sélectionnées */
  count: number;
}

/** Morceau de dessin copié : il garde sa position d'origine pour le collage */
export interface Fragment {
  x: number;
  y: number;
  w: number;
  h: number;
  pixels: Uint32Array;
  thickness: Uint8Array;
}

/** Le collage se fait devant (il recouvre) ou derrière (il remplit les vides) */
export type PasteMode = "front" | "back";

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/** Rectangle tracé entre deux cases, à partir d'une sélection pleine */
export function selectionFromRect(
  a: { x: number; y: number },
  b: { x: number; y: number },
  width: number,
  height: number
): Selection | null {
  const x = clamp(Math.min(a.x, b.x), 0, width);
  const y = clamp(Math.min(a.y, b.y), 0, height);
  const w = clamp(Math.max(a.x, b.x) + 1, 0, width) - x;
  const h = clamp(Math.max(a.y, b.y) + 1, 0, height) - y;
  if (w <= 0 || h <= 0) return null;
  return { x, y, w, h, mask: new Uint8Array(w * h).fill(1), count: w * h };
}

/** Sélection construite à partir d'un masque : rognée à son contenu utile */
export function selectionFromMask(
  x: number,
  y: number,
  w: number,
  h: number,
  mask: Uint8Array
): Selection | null {
  let minX = w;
  let minY = h;
  let maxX = -1;
  let maxY = -1;
  let count = 0;
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      if (!mask[j * w + i]) continue;
      count++;
      if (i < minX) minX = i;
      if (i > maxX) maxX = i;
      if (j < minY) minY = j;
      if (j > maxY) maxY = j;
    }
  }
  if (count === 0) return null;
  const nw = maxX - minX + 1;
  const nh = maxY - minY + 1;
  const trimmed = new Uint8Array(nw * nh);
  for (let j = 0; j < nh; j++) {
    for (let i = 0; i < nw; i++) {
      trimmed[j * nw + i] = mask[(j + minY) * w + (i + minX)];
    }
  }
  return { x: x + minX, y: y + minY, w: nw, h: nh, mask: trimmed, count };
}

/** Toutes les cases d'une couleur (la couleur 0 = transparent : renvoie null) */
export function selectionFromColor(
  pixels: Uint32Array,
  width: number,
  height: number,
  color: number
): Selection | null {
  if (color === 0) return null;
  const mask = new Uint8Array(width * height);
  for (let i = 0; i < pixels.length; i++) {
    if (pixels[i] === color) mask[i] = 1;
  }
  return selectionFromMask(0, 0, width, height, mask);
}

/** La case (x, y) est-elle sélectionnée ? */
export function insideSelection(sel: Selection, x: number, y: number): boolean {
  const i = x - sel.x;
  const j = y - sel.y;
  if (i < 0 || j < 0 || i >= sel.w || j >= sel.h) return false;
  return sel.mask[j * sel.w + i] === 1;
}

/** Sélection décalée et découpée à la toile */
export function shiftSelection(
  sel: Selection,
  dx: number,
  dy: number,
  width: number,
  height: number
): Selection | null {
  const mask = new Uint8Array(sel.w * sel.h);
  for (let j = 0; j < sel.h; j++) {
    const ty = sel.y + j + dy;
    if (ty < 0 || ty >= height) continue;
    for (let i = 0; i < sel.w; i++) {
      if (!sel.mask[j * sel.w + i]) continue;
      const tx = sel.x + i + dx;
      if (tx < 0 || tx >= width) continue;
      mask[j * sel.w + i] = 1;
    }
  }
  const next = selectionFromMask(sel.x + dx, sel.y + dy, sel.w, sel.h, mask);
  return next;
}

/**
 * Déplace le contenu de la sélection de (dx, dy) cases.
 *
 * La zone d'origine est vidée, ce qui sort de la toile est perdu, et les
 * épaisseurs suivent les pixels pour que le relief reste aligné.
 */
export function moveSelection(
  doc: Snapshot,
  thickness: Thickness,
  sel: Selection,
  dx: number,
  dy: number
): { doc: Snapshot; thickness: Thickness } {
  if (dx === 0 && dy === 0) return { doc, thickness };
  const { width, height, pixels } = doc;
  const next = pixels.slice();
  const nextThickness = thickness.slice();

  const forEachCell = (fn: (from: number, x: number, y: number) => void) => {
    for (let j = 0; j < sel.h; j++) {
      const y = sel.y + j;
      if (y < 0 || y >= height) continue;
      for (let i = 0; i < sel.w; i++) {
        if (!sel.mask[j * sel.w + i]) continue;
        const x = sel.x + i;
        if (x < 0 || x >= width) continue;
        fn(y * width + x, x, y);
      }
    }
  };

  // 1. vider la sélection d'origine
  forEachCell((from) => {
    next[from] = 0;
    nextThickness[from] = 0;
  });

  // 2. réécrire le contenu décalé (les cases hors toile sont perdues)
  forEachCell((from, x, y) => {
    const tx = x + dx;
    const ty = y + dy;
    if (tx < 0 || ty < 0 || tx >= width || ty >= height) return;
    const to = ty * width + tx;
    next[to] = pixels[from];
    nextThickness[to] = thickness[from];
  });

  return { doc: { width, height, pixels: next }, thickness: nextThickness };
}

/** Vide les cases sélectionnées (Supprimer / Couper) */
export function eraseSelection(
  doc: Snapshot,
  thickness: Thickness,
  sel: Selection
): { doc: Snapshot; thickness: Thickness } {
  const { width, height, pixels } = doc;
  const next = pixels.slice();
  const nextThickness = thickness.slice();
  let touched = false;
  for (let j = 0; j < sel.h; j++) {
    const y = sel.y + j;
    if (y < 0 || y >= height) continue;
    for (let i = 0; i < sel.w; i++) {
      if (!sel.mask[j * sel.w + i]) continue;
      const x = sel.x + i;
      if (x < 0 || x >= width) continue;
      const at = y * width + x;
      if (next[at] !== 0 || nextThickness[at] !== 0) touched = true;
      next[at] = 0;
      nextThickness[at] = 0;
    }
  }
  if (!touched) return { doc, thickness };
  return { doc: { width, height, pixels: next }, thickness: nextThickness };
}

/** Copie le contenu des cases sélectionnées dans un morceau réutilisable */
export function copySelection(
  doc: Snapshot,
  thickness: Thickness,
  sel: Selection
): Fragment {
  const { width, height, pixels } = doc;
  const fragment: Fragment = {
    x: sel.x,
    y: sel.y,
    w: sel.w,
    h: sel.h,
    pixels: new Uint32Array(sel.w * sel.h),
    thickness: new Uint8Array(sel.w * sel.h),
  };
  for (let j = 0; j < sel.h; j++) {
    const y = sel.y + j;
    if (y < 0 || y >= height) continue;
    for (let i = 0; i < sel.w; i++) {
      if (!sel.mask[j * sel.w + i]) continue;
      const x = sel.x + i;
      if (x < 0 || x >= width) continue;
      const from = y * width + x;
      fragment.pixels[j * sel.w + i] = pixels[from];
      fragment.thickness[j * sel.w + i] = thickness[from];
    }
  }
  return fragment;
}

/** Cases opaques d'un morceau (ce qui sera réellement collé) */
export function fragmentCount(fragment: Fragment): number {
  let count = 0;
  for (let i = 0; i < fragment.pixels.length; i++) if (fragment.pixels[i] !== 0) count++;
  return count;
}

/**
 * Colle un morceau à la position (x, y) de la toile.
 *
 * - `front` : les cases opaques du morceau recouvrent le dessin ;
 * - `back` : elles ne remplissent que les cases encore vides.
 *
 * Les cases transparentes du morceau ne changent rien dans les deux cas.
 */
export function pasteFragment(
  doc: Snapshot,
  thickness: Thickness,
  fragment: Fragment,
  x: number,
  y: number,
  mode: PasteMode
): { doc: Snapshot; thickness: Thickness } {
  const { width, height, pixels } = doc;
  const next = pixels.slice();
  const nextThickness = thickness.slice();
  let touched = false;
  for (let j = 0; j < fragment.h; j++) {
    const ty = y + j;
    if (ty < 0 || ty >= height) continue;
    for (let i = 0; i < fragment.w; i++) {
      const tx = x + i;
      if (tx < 0 || tx >= width) continue;
      const from = j * fragment.w + i;
      const value = fragment.pixels[from];
      if (value === 0) continue;
      const to = ty * width + tx;
      if (mode === "back" && pixels[to] !== 0) continue;
      next[to] = value;
      nextThickness[to] = fragment.thickness[from];
      touched = true;
    }
  }
  if (!touched) return { doc, thickness };
  return { doc: { width, height, pixels: next }, thickness: nextThickness };
}

/** Sélection correspondant aux cases collées (pour pouvoir la déplacer ensuite) */
export function selectionOfFragment(fragment: Fragment, x: number, y: number): Selection | null {
  const mask = new Uint8Array(fragment.w * fragment.h);
  for (let i = 0; i < fragment.pixels.length; i++) {
    if (fragment.pixels[i] !== 0) mask[i] = 1;
  }
  return selectionFromMask(x, y, fragment.w, fragment.h, mask);
}
