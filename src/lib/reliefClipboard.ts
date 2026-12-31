import type { Thickness } from "./model3d";

/**
 * Presse-papiers du relief : on copie le volume d'un modèle (indépendamment de
 * ses couleurs) pour le recoller sur un autre dessin, même d'une autre taille.
 */
export interface ReliefStamp {
  width: number;
  height: number;
  thickness: Thickness;
  /** Position du relief recadré dans son dessin d'origine */
  ox: number;
  oy: number;
  /** Taille de la toile d'origine : à taille égale, on recolle au même endroit */
  sourceWidth: number;
  sourceHeight: number;
}

export interface ReliefRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Zone utile d'une carte de valeurs : la plus petite qui contient tout */
export function contentBox(
  values: ArrayLike<number>,
  width: number,
  height: number
): ReliefRect | null {
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = 0; x < width; x++) {
      if (!values[row + x]) continue;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  if (maxX < 0) return null;
  return { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
}

/**
 * Recadre le relief sur son contenu : les marges vides du dessin d'origine ne
 * sont pas copiées, le collage se cale donc sur la forme et pas sur la toile.
 */
export function cutRelief(
  thickness: Thickness,
  width: number,
  height: number
): ReliefStamp | null {
  const box = contentBox(thickness, width, height);
  if (!box) return null;
  const out = new Uint8Array(box.w * box.h) as Thickness;
  for (let y = 0; y < box.h; y++) {
    const from = (box.y + y) * width + box.x;
    out.set(thickness.subarray(from, from + box.w), y * box.w);
  }
  return {
    width: box.w,
    height: box.h,
    thickness: out,
    ox: box.x,
    oy: box.y,
    sourceWidth: width,
    sourceHeight: height,
  };
}

/**
 * Colle un relief sur la toile.
 *
 * - même taille que la toile d'origine : on recolle au même endroit, au pixel
 *   près (copier puis coller sur une autre version du même dessin) ;
 * - taille différente : le relief est centré sur `anchor` (la forme du dessin
 *   cible), à défaut sur la toile.
 *
 * Les cases hors de la toile sont ignorées : si les tailles ne correspondent
 * pas, on garde simplement ce qui tombe dans le dessin.
 *
 * Renvoie la nouvelle carte (l'originale n'est pas modifiée), le nombre de
 * cases changées et la zone réellement écrite.
 */
export function stickRelief(
  target: Thickness,
  width: number,
  height: number,
  stamp: ReliefStamp,
  anchor: ReliefRect | null = null
): { thickness: Thickness; changed: number; placed: ReliefRect | null } {
  const next = target.slice() as Thickness;
  const sameSize = stamp.sourceWidth === width && stamp.sourceHeight === height;
  const centerX = anchor ? anchor.x + anchor.w / 2 : width / 2;
  const centerY = anchor ? anchor.y + anchor.h / 2 : height / 2;
  const left = sameSize ? stamp.ox : Math.round(centerX - stamp.width / 2);
  const top = sameSize ? stamp.oy : Math.round(centerY - stamp.height / 2);

  let changed = 0;
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < stamp.height; y++) {
    const ty = top + y;
    if (ty < 0 || ty >= height) continue;
    for (let x = 0; x < stamp.width; x++) {
      const tx = left + x;
      if (tx < 0 || tx >= width) continue;
      const i = ty * width + tx;
      const value = stamp.thickness[y * stamp.width + x];
      if (value === next[i]) continue;
      next[i] = value;
      changed++;
      if (tx < minX) minX = tx;
      if (tx > maxX) maxX = tx;
      if (ty < minY) minY = ty;
      if (ty > maxY) maxY = ty;
    }
  }

  const placed =
    maxX < 0 ? null : { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
  return { thickness: next, changed, placed };
}
