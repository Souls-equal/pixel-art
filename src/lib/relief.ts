import type { Snapshot } from "./art";
import { MAX_THICKNESS, type Thickness } from "./model3d";

/**
 * Relief automatique : donne du volume aux pixels selon la forme de l'objet
 * (épaisseur du corps) et la couleur de chaque pixel (contour, reflet, gemme).
 *
 * - le corps est bombé : plus une zone est large, plus elle est épaisse ;
 * - le contour sombre reste mince, ce qui dessine la silhouette ;
 * - les reflets clairs et les accents saturés (gemmes, dorures) ressortent ;
 * - le pommeau, plus large que la poignée, devient donc plus épais tout seul.
 */
export interface ReliefOptions {
  /** Épaisseur minimale, sur les bords */
  min?: number;
  /** Épaisseur maximale, au cœur des volumes */
  max?: number;
  /** Relief ajouté aux petits accents saturés (gemmes) */
  accent?: number;
}

const clampInt = (v: number, min: number, max: number) =>
  Math.min(max, Math.max(min, Math.round(v)));

/** Distance (approchée) de chaque pixel au bord de la silhouette, en pixels */
function distanceToEdge(solid: Uint8Array, width: number, height: number): Float32Array {
  const dist = new Float32Array(width * height);
  const BIG = 1e6;
  for (let i = 0; i < dist.length; i++) dist[i] = solid[i] ? BIG : 0;

  // Chamfer 3-4 : deux passes suffisent pour une distance approchée de qualité
  const at = (x: number, y: number) =>
    x < 0 || y < 0 || x >= width || y >= height ? 0 : dist[y * width + x];

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      if (dist[i] === 0) continue;
      const v = Math.min(
        at(x - 1, y) + 3,
        at(x, y - 1) + 3,
        at(x - 1, y - 1) + 4,
        at(x + 1, y - 1) + 4,
        dist[i]
      );
      dist[i] = v;
    }
  }
  for (let y = height - 1; y >= 0; y--) {
    for (let x = width - 1; x >= 0; x--) {
      const i = y * width + x;
      if (dist[i] === 0) continue;
      const v = Math.min(
        at(x + 1, y) + 3,
        at(x, y + 1) + 3,
        at(x + 1, y + 1) + 4,
        at(x - 1, y + 1) + 4,
        dist[i]
      );
      dist[i] = v;
    }
  }
  for (let i = 0; i < dist.length; i++) dist[i] /= 3;
  return dist;
}

export function autoThickness(doc: Snapshot, options: ReliefOptions = {}): Thickness {
  const { width, height, pixels } = doc;
  const count = width * height;
  const min = clampInt(options.min ?? 1, 1, MAX_THICKNESS);
  const max = clampInt(options.max ?? 5, min, MAX_THICKNESS);
  const accent = clampInt(options.accent ?? 2, 0, 4);

  const solid = new Uint8Array(count);
  for (let i = 0; i < count; i++) solid[i] = pixels[i] ? 1 : 0;
  const dist = distanceToEdge(solid, width, height);

  const out = new Uint8Array(count);
  const span = Math.max(1, max - min);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      if (!solid[i]) continue;

      const rgb = pixels[i];
      const r = rgb & 255;
      const g = (rgb >> 8) & 255;
      const b = (rgb >> 16) & 255;
      const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
      const hi = Math.max(r, g, b);
      const lo = Math.min(r, g, b);
      const sat = hi === 0 ? 0 : (hi - lo) / hi;

      // Corps : mince au bord, plein au cœur (≈ 5 px d'écart suffisent)
      const bulk = Math.min(1, Math.max(0, (dist[i] - 1) / 4));
      let t = min + span * bulk;

      // Contour sombre : il reste en retrait, la silhouette se lit
      if (lum < 0.22) t -= 1;
      // Reflet métallique clair : il bombe légèrement
      else if (lum > 0.84 && sat < 0.3) t += 0.6;

      // Petit accent saturé (gemme, cabochon, dorure isolée) : il jaillit
      if (accent > 0 && sat > 0.4) {
        let alike = 0;
        for (let dy = -2; dy <= 2; dy++) {
          for (let dx = -2; dx <= 2; dx++) {
            const nx = x + dx;
            const ny = y + dy;
            if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
            const j = ny * width + nx;
            if (!solid[j]) continue;
            const rgb2 = pixels[j];
            const d =
              Math.abs((rgb2 & 255) - r) +
              Math.abs(((rgb2 >> 8) & 255) - g) +
              Math.abs(((rgb2 >> 16) & 255) - b);
            if (d < 60) alike++;
          }
        }
        if (alike <= 8) t += accent;
      }

      out[i] = clampInt(t, min, MAX_THICKNESS);
    }
  }
  return out;
}

/**
 * « Rajouter x partout » : décale l'épaisseur de toutes les cases du modèle du
 * même nombre de pixels — positif pour gonfler, négatif pour amincir.
 *
 * - les valeurs sont bornées entre 0 (plat) et `max` (16 px par défaut) ;
 * - `mask` limite l'opération aux cases qui comptent (les pixels colorés) :
 *   les cases vides du dessin restent à plat.
 */
export function offsetThickness(
  thickness: Thickness,
  delta: number,
  options: { min?: number; max?: number; mask?: ArrayLike<number> | null } = {}
): { thickness: Thickness; changed: number; clamped: number } {
  const min = Math.max(0, Math.round(options.min ?? 0));
  const max = options.max ?? MAX_THICKNESS;
  const mask = options.mask ?? null;
  const step = Math.round(delta);
  const next = thickness.slice() as Thickness;
  let changed = 0;
  let clamped = 0;
  if (step === 0) return { thickness: next, changed, clamped };
  for (let i = 0; i < next.length; i++) {
    if (mask && !mask[i]) continue;
    const before = next[i];
    const raw = before + step;
    // Case déjà à une limite : on la compte comme bloquée, sans la toucher
    if (raw < min || raw > max) clamped++;
    const after = Math.min(max, Math.max(min, raw));
    if (after === before) continue;
    next[i] = after;
    changed++;
  }
  return { thickness: next, changed, clamped };
}
