import type { Snapshot } from "./art";
import type { Thickness } from "./model3d";

/**
 * Transformations globales du dessin : miroir et rotation d'un quart de tour.
 * Le pixel art **et** la carte d'épaisseur passent par la même transformation,
 * le modèle 3D reste donc aligné sur le dessin.
 */
export type TransformOp = "flip-h" | "flip-v" | "rotate-cw" | "rotate-ccw";

export const TRANSFORM_LABELS: Record<TransformOp, string> = {
  "flip-h": "Miroir horizontal",
  "flip-v": "Miroir vertical",
  "rotate-cw": "Rotation 90° horaire",
  "rotate-ccw": "Rotation 90° anti-horaire",
};

const isRotation = (op: TransformOp) => op === "rotate-cw" || op === "rotate-ccw";

/** Taille de l'image après transformation (les rotations échangent largeur et hauteur) */
export function transformSize(
  width: number,
  height: number,
  op: TransformOp
): { width: number; height: number } {
  return isRotation(op) ? { width: height, height: width } : { width, height };
}

/** Indice, dans l'image d'origine, de la case (x, y) de l'image transformée */
function sourceIndex(x: number, y: number, width: number, height: number, op: TransformOp): number {
  switch (op) {
    case "flip-h":
      // gauche ↔ droite
      return y * width + (width - 1 - x);
    case "flip-v":
      // haut ↔ bas
      return (height - 1 - y) * width + x;
    case "rotate-cw":
      return (height - 1 - x) * width + y;
    case "rotate-ccw":
      return x * width + (width - 1 - y);
  }
}

/** Ordre de lecture : pour chaque case de l'image finale, l'indice d'origine */
function sourceOrder(width: number, height: number, op: TransformOp): Uint32Array {
  const { width: nextWidth, height: nextHeight } = transformSize(width, height, op);
  const order = new Uint32Array(nextWidth * nextHeight);
  for (let y = 0; y < nextHeight; y++) {
    for (let x = 0; x < nextWidth; x++) {
      order[y * nextWidth + x] = sourceIndex(x, y, width, height, op);
    }
  }
  return order;
}

export function transformPixels(doc: Snapshot, op: TransformOp): Snapshot {
  const { width, height, pixels } = doc;
  const order = sourceOrder(width, height, op);
  const next = new Uint32Array(order.length) as Snapshot["pixels"];
  for (let i = 0; i < order.length; i++) next[i] = pixels[order[i]];
  const size = transformSize(width, height, op);
  return { width: size.width, height: size.height, pixels: next };
}

export function transformThickness(
  thickness: Thickness,
  width: number,
  height: number,
  op: TransformOp
): Thickness {
  const order = sourceOrder(width, height, op);
  const next = new Uint8Array(order.length) as Thickness;
  for (let i = 0; i < order.length; i++) next[i] = thickness[order[i]];
  return next;
}

/** Dessin + relief transformés ensemble */
export function transformScene(
  doc: Snapshot,
  thickness: Thickness,
  op: TransformOp
): { doc: Snapshot; thickness: Thickness } {
  return {
    doc: transformPixels(doc, op),
    thickness: transformThickness(thickness, doc.width, doc.height, op),
  };
}
