import type { Snapshot } from "./art";
import type { Thickness } from "./model3d";
import {
  copySelection,
  eraseSelection,
  fragmentCount,
  selectionOfFragment,
  type Fragment,
  type PasteMode,
  type Selection,
} from "./selection";
import type { TransformOp } from "./transform";

/**
 * Objet collé « flottant » : un morceau de dessin posé **au-dessus** du pixel
 * art, sans le modifier. On le déplace, on le retourne, on le pivote, puis on
 * valide (ou on l'abandonne) : le dessin d'origine reste intact tant qu'il
 * flotte, si bien qu'un collage ne recouvre jamais ce qu'il y a derrière.
 */
export interface FloatingObject {
  fragment: Fragment;
  /** Devant : l'objet recouvre le dessin ; derrière : il ne remplit que le vide */
  mode: PasteMode;
}

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/** Une case de l'objet est-elle pleine (pour attraper l'objet à la souris) ? */
export function insideFragment(fragment: Fragment, x: number, y: number): boolean {
  const i = x - fragment.x;
  const j = y - fragment.y;
  if (i < 0 || j < 0 || i >= fragment.w || j >= fragment.h) return false;
  return fragment.pixels[j * fragment.w + i] !== 0;
}

/** Objet déplacé de (dx, dy) cases — il peut déborder, la fusion rogne */
export function moveFragment(fragment: Fragment, dx: number, dy: number): Fragment {
  if (dx === 0 && dy === 0) return fragment;
  return { ...fragment, x: fragment.x + dx, y: fragment.y + dy };
}

/** Garde au moins une case de l'objet dans la toile, pour ne pas le perdre */
export function clampFragment(fragment: Fragment, width: number, height: number): Fragment {
  const x = clamp(fragment.x, -(fragment.w - 1), width - 1);
  const y = clamp(fragment.y, -(fragment.h - 1), height - 1);
  return x === fragment.x && y === fragment.y ? fragment : { ...fragment, x, y };
}

/**
 * Miroir ou quart de tour de l'objet — pixels **et** épaisseurs.
 *
 * Une rotation échange largeur et hauteur : le centre de l'objet reste au même
 * endroit, il tourne donc sur place.
 */
export function transformFragment(fragment: Fragment, op: TransformOp): Fragment {
  const rotated = op === "rotate-cw" || op === "rotate-ccw";
  const w = rotated ? fragment.h : fragment.w;
  const h = rotated ? fragment.w : fragment.h;
  const pixels = new Uint32Array(w * h);
  const thickness = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let sx: number;
      let sy: number;
      if (op === "flip-h") {
        sx = fragment.w - 1 - x;
        sy = y;
      } else if (op === "flip-v") {
        sx = x;
        sy = fragment.h - 1 - y;
      } else if (op === "rotate-cw") {
        sx = y;
        sy = fragment.h - 1 - x;
      } else {
        sx = fragment.w - 1 - y;
        sy = x;
      }
      const from = sy * fragment.w + sx;
      const to = y * w + x;
      pixels[to] = fragment.pixels[from];
      thickness[to] = fragment.thickness[from];
    }
  }
  return {
    x: fragment.x + Math.round((fragment.w - w) / 2),
    y: fragment.y + Math.round((fragment.h - h) / 2),
    w,
    h,
    pixels,
    thickness,
  };
}

/**
 * Fusionne l'objet dans le dessin.
 *
 * - `front` : ses cases pleines recouvrent le dessin ;
 * - `back` : elles ne remplissent que les cases encore vides.
 *
 * Ses cases transparentes ne changent rien dans les deux cas.
 */
export function mergeFragment(
  doc: Snapshot,
  thickness: Thickness,
  fragment: Fragment,
  mode: PasteMode = "front"
): { doc: Snapshot; thickness: Thickness; changed: boolean } {
  const { width, height, pixels } = doc;
  const next = pixels.slice();
  const nextThickness = thickness.slice();
  let changed = false;
  for (let j = 0; j < fragment.h; j++) {
    const ty = fragment.y + j;
    if (ty < 0 || ty >= height) continue;
    for (let i = 0; i < fragment.w; i++) {
      const tx = fragment.x + i;
      if (tx < 0 || tx >= width) continue;
      const from = j * fragment.w + i;
      const value = fragment.pixels[from];
      if (value === 0) continue;
      const to = ty * width + tx;
      if (mode === "back" && pixels[to] !== 0) continue;
      if (next[to] === value && nextThickness[to] === fragment.thickness[from]) continue;
      next[to] = value;
      nextThickness[to] = fragment.thickness[from];
      changed = true;
    }
  }
  if (!changed) return { doc, thickness, changed: false };
  return { doc: { width, height, pixels: next }, thickness: nextThickness, changed: true };
}

/** Sélection qui suit l'objet flottant (cases pleines) */
export function fragmentSelection(fragment: Fragment): Selection | null {
  return selectionOfFragment(fragment, fragment.x, fragment.y);
}

/**
 * Miroir ou rotation du **contenu de la sélection**, sur place : le reste du
 * dessin ne bouge pas. La sélection revient sur le contenu transformé.
 */
export function transformSelectionContent(
  doc: Snapshot,
  thickness: Thickness,
  selection: Selection,
  op: TransformOp
): { doc: Snapshot; thickness: Thickness; selection: Selection | null } | null {
  const fragment = copySelection(doc, thickness, selection);
  if (fragmentCount(fragment) === 0) return null;
  const erased = eraseSelection(doc, thickness, selection);
  const turned = transformFragment(fragment, op);
  // La sélection transformée reste **entièrement** dans la toile
  const moved = {
    ...turned,
    x: Math.min(Math.max(turned.x, 0), Math.max(0, doc.width - turned.w)),
    y: Math.min(Math.max(turned.y, 0), Math.max(0, doc.height - turned.h)),
  };
  const merged = mergeFragment(erased.doc, erased.thickness, moved, "front");
  return { doc: merged.doc, thickness: merged.thickness, selection: fragmentSelection(moved) };
}
