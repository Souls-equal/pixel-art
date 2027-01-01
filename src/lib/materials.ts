import { packRgb } from "./art";
import type { Fragment } from "./selection";

/**
 * Variantes de matériau : une copie de la sélection dont les couleurs sont
 * réécrites avec le dégradé d'un autre matériau (bois, pierre, fer, or…).
 *
 * Le dessin d'origine n'est pas touché : la copie flotte au-dessus de la toile,
 * on la déplace puis on la valide — comme n'importe quel collage.
 */
export type MaterialId = string;

export interface Material {
  id: MaterialId;
  /** Nom affiché (traduit avec `t()`) */
  name: string;
  /** Dégradé du plus sombre au plus clair — l'ordre compte */
  colors: string[];
  /** Matériau créé par le joueur : il peut être supprimé */
  custom?: boolean;
}

/**
 * Les six matériaux livrés avec l'app, chacun en cinq tons : l'ombre la plus
 * profonde, deux tons de base et deux lumières. La pierre de lune est
 * **blanc / rose**, l'or tire vers le jaune, le diamant vers le cyan.
 */
export const DEFAULT_MATERIALS: Material[] = [
  {
    id: "wood",
    name: "Bois",
    colors: ["#2f1b0c", "#5c3a1e", "#8b5a2b", "#b9814a", "#e0b183"],
  },
  {
    id: "stone",
    name: "Pierre",
    colors: ["#26262b", "#45454d", "#6b6b74", "#93939d", "#c2c2ca"],
  },
  {
    id: "iron",
    name: "Fer",
    colors: ["#55617a", "#7c89a3", "#a3b0c7", "#cbd5e4", "#f0f5fc"],
  },
  {
    id: "gold",
    name: "Or",
    colors: ["#3a2a05", "#7a5a10", "#b8860b", "#e5b93c", "#f8e789"],
  },
  {
    id: "diamond",
    name: "Diamant",
    colors: ["#0b3a4a", "#1c6d86", "#3fa7c0", "#8fd8e8", "#e8fcff"],
  },
  {
    id: "moonstone",
    name: "Pierre de lune",
    colors: ["#5b4650", "#9a7a88", "#d3b3bf", "#f4dfe4", "#fff7f9"],
  },
];

/** Matériau livré avec l'app (pour « Rétablir ») */
export const materialById = (id: MaterialId) => DEFAULT_MATERIALS.find((m) => m.id === id);

const HEX = /^#[0-9a-fA-F]{6}$/;
export const isHex = (value: unknown): value is string => typeof value === "string" && HEX.test(value);

/** Matériaux valides : identifiant, nom et cinq tons */
export function normalizeMaterials(value: unknown): Material[] | null {
  if (!Array.isArray(value) || value.length === 0) return null;
  const list: Material[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const raw = item as Record<string, unknown>;
    if (typeof raw.id !== "string" || !raw.id) continue;
    if (typeof raw.name !== "string" || !raw.name.trim()) continue;
    if (!Array.isArray(raw.colors) || raw.colors.length < 2) continue;
    if (!raw.colors.every(isHex)) continue;
    list.push({
      id: raw.id,
      name: raw.name.trim().slice(0, 24),
      colors: raw.colors.map((c) => String(c).toLowerCase()),
      custom: raw.custom === true,
    });
  }
  return list.length > 0 ? list : null;
}

/** Nouveau matériau vierge : cinq gris, prêt à être modifié */
export function newMaterial(existing: Material[]): Material {
  let n = existing.length + 1;
  while (existing.some((m) => m.name === `Matériau ${n}`)) n++;
  return {
    id: `custom-${Date.now().toString(36)}-${Math.round(Math.random() * 1e4)}`,
    name: `Matériau ${n}`,
    colors: ["#2b2b31", "#4a4a52", "#6b6b74", "#9a9aa4", "#d6d6de"],
    custom: true,
  };
}

/** Luminance perçue d'une couleur packée (0 = transparent) */
function luminance(pixel: number): number {
  const r = pixel & 255;
  const g = (pixel >>> 8) & 255;
  const b = (pixel >>> 16) & 255;
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

/** Une couleur packée → son équivalent dans le matériau, classé par niveau d'ombre */
export function materialScale(source: number[], material: Material): Map<number, number> {
  const palette = material.colors.map((hex) => {
    const v = parseInt(hex.slice(1), 16);
    return packRgb((v >> 16) & 255, (v >> 8) & 255, v & 255);
  });
  const shades = [...new Set(source.filter((p) => p !== 0))].sort(
    (a, b) => luminance(a) - luminance(b) || a - b
  );
  const map = new Map<number, number>();
  const n = shades.length;
  if (n === 0) return map;
  shades.forEach((pixel, i) => {
    // Une seule couleur : on prend le ton du milieu. Sinon, chaque couleur prend
    // le ton du matériau au même niveau d'ombre, du plus sombre au plus clair.
    const at = n === 1 ? Math.floor((palette.length - 1) / 2) : Math.round((i / (n - 1)) * (palette.length - 1));
    map.set(pixel, palette[at]);
  });
  return map;
}

/** Masque de protection : une case par pixel de la toile (1 = jamais recolorée) */
export interface ProtectMask {
  width: number;
  height: number;
  cells: Uint8Array;
}

export interface RecolorOptions {
  /** Couleurs qui ne changent **jamais**, quel que soit l'endroit (contour noir, gemme…) */
  locked?: Set<number>;
  /** Zone de la toile exclue de la recoloration */
  protect?: ProtectMask | null;
}

/**
 * Copie d'un morceau (pixels **et** épaisseurs) aux couleurs d'un matériau.
 *
 * Les cases transparentes le restent, le relief est conservé tel quel. Les
 * **couleurs conservées** et les cases de la **zone non affectée** gardent leur
 * teinte d'origine — et ne comptent pas dans le classement des ombres, sinon
 * elles voleraient un ton du matériau.
 */
export function recolorFragment(
  fragment: Fragment,
  material: Material,
  options: RecolorOptions = {}
): { fragment: Fragment; shades: number; kept: number } {
  const locked = options.locked ?? new Set<number>();
  const protect = options.protect ?? null;
  const keep = new Uint8Array(fragment.pixels.length);
  const source: number[] = [];
  let kept = 0;
  for (let j = 0; j < fragment.h; j++) {
    for (let i = 0; i < fragment.w; i++) {
      const index = j * fragment.w + i;
      const pixel = fragment.pixels[index];
      if (pixel === 0) continue;
      const x = fragment.x + i;
      const y = fragment.y + j;
      const excluded =
        locked.has(pixel) ||
        (protect !== null &&
          x >= 0 &&
          y >= 0 &&
          x < protect.width &&
          y < protect.height &&
          protect.cells[y * protect.width + x] === 1);
      if (excluded) {
        keep[index] = 1;
        kept++;
        continue;
      }
      source.push(pixel);
    }
  }
  const map = materialScale(source, material);
  const pixels = new Uint32Array(fragment.pixels.length);
  for (let i = 0; i < fragment.pixels.length; i++) {
    const pixel = fragment.pixels[i];
    pixels[i] = pixel === 0 ? 0 : keep[i] ? pixel : (map.get(pixel) ?? pixel);
  }
  return {
    fragment: { ...fragment, pixels, thickness: fragment.thickness.slice() },
    shades: map.size,
    kept,
  };
}

/** Nombre de cases à 1 dans un masque (compteur de la zone non affectée) */
export function countMask(cells: Uint8Array): number {
  let count = 0;
  for (let i = 0; i < cells.length; i++) if (cells[i]) count++;
  return count;
}
