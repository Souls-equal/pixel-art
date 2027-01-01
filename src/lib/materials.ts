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
  /** Famille de la palette : matériau (bois, fer…) ou couleur classique */
  group?: PaletteGroup;
}

/** Deux familles de palettes, affichées séparément dans le panneau */
export type PaletteGroup = "material" | "color";

/**
 * Les seize couleurs classiques (teintures de Bloxd/Minecraft), chacune en
 * cinq tons du plus sombre au plus clair : ombre, ombre douce, teinture,
 * lumière, haute lumière. Elles se déclinent et s'éclaircissent comme les
 * matériaux — repasser la même couleur éclaircit la zone d'un cran.
 */
export const CLASSIC_COLORS: Material[] = [
  { id: "color-white", name: "Blanc", group: "color", colors: ["#5b5d5d", "#8f9291", "#c4c7c6", "#e5e7e6", "#f9fffe"] },
  { id: "color-orange", name: "Orange", group: "color", colors: ["#5f310b", "#a45413", "#f9801d", "#fba661", "#fcc699"] },
  { id: "color-magenta", name: "Magenta", group: "color", colors: ["#4c1e48", "#83337d", "#c74ebd", "#d883d1", "#e6afe1"] },
  { id: "color-light_blue", name: "Bleu clair", group: "color", colors: ["#164453", "#267690", "#3ab3da", "#75cae5", "#a6ddee"] },
  { id: "color-yellow", name: "Jaune", group: "color", colors: ["#615217", "#a88f28", "#fed83d", "#fee477", "#ffeda8"] },
  { id: "color-lime", name: "Lime", group: "color", colors: ["#314c0c", "#548314", "#80c71f", "#a6d862", "#c6e69a"] },
  { id: "color-pink", name: "Rose", group: "color", colors: ["#5c3541", "#a05c70", "#f38baa", "#f7aec4", "#facbd9"] },
  { id: "color-gray", name: "Gris", group: "color", colors: ["#1b1e1f", "#2f3436", "#474f52", "#7e8486", "#acb0b1"] },
  { id: "color-light_gray", name: "Gris clair", group: "color", colors: ["#3c3c39", "#686864", "#9d9d97", "#babab6", "#d3d3d0"] },
  { id: "color-cyan", name: "Cyan", group: "color", colors: ["#083b3b", "#0f6767", "#169c9c", "#5cbaba", "#96d2d2"] },
  { id: "color-purple", name: "Violet", group: "color", colors: ["#341346", "#5a2179", "#8932b8", "#ac70cd", "#caa3df"] },
  { id: "color-blue", name: "Bleu", group: "color", colors: ["#171a41", "#282d70", "#3c44aa", "#767cc4", "#a7abd9"] },
  { id: "color-brown", name: "Marron", group: "color", colors: ["#322013", "#563721", "#835432", "#a88770", "#c7b2a3"] },
  { id: "color-green", name: "Vert", group: "color", colors: ["#242f08", "#3e520f", "#5e7c16", "#8ea35c", "#b7c496"] },
  { id: "color-red", name: "Rouge", group: "color", colors: ["#43110e", "#741e19", "#b02e26", "#c86d67", "#dba19d"] },
  { id: "color-black", name: "Noir", group: "color", colors: ["#08080a", "#111114", "#1d1d21", "#616164", "#99999b"] },
];

/**
 * Les six matériaux livrés avec l'app, chacun en cinq tons : l'ombre la plus
 * profonde, deux tons de base et deux lumières. La pierre de lune est
 * **blanc / rose**, l'or tire vers le jaune, le diamant vers le cyan.
 */
export const DEFAULT_MATERIALS: Material[] = [
  {
    id: "wood",
    name: "Bois",
    group: "material",
    colors: ["#2f1b0c", "#5c3a1e", "#8b5a2b", "#b9814a", "#e0b183"],
  },
  {
    id: "stone",
    name: "Pierre",
    group: "material",
    colors: ["#26262b", "#45454d", "#6b6b74", "#93939d", "#c2c2ca"],
  },
  {
    id: "iron",
    name: "Fer",
    group: "material",
    colors: ["#55617a", "#7c89a3", "#a3b0c7", "#cbd5e4", "#f0f5fc"],
  },
  {
    id: "gold",
    name: "Or",
    group: "material",
    colors: ["#3a2a05", "#7a5a10", "#b8860b", "#e5b93c", "#f8e789"],
  },
  {
    id: "diamond",
    name: "Diamant",
    group: "material",
    colors: ["#0b3a4a", "#1c6d86", "#3fa7c0", "#8fd8e8", "#e8fcff"],
  },
  {
    id: "moonstone",
    name: "Pierre de lune",
    group: "material",
    colors: ["#5b4650", "#9a7a88", "#d3b3bf", "#f4dfe4", "#fff7f9"],
  },
];

/** Toutes les palettes livrées : les six matériaux puis les couleurs classiques */
export const BUILTIN_PALETTES: Material[] = [...DEFAULT_MATERIALS, ...CLASSIC_COLORS];

/** Palette livrée avec l'app (pour « Rétablir ») */
export const materialById = (id: MaterialId) => BUILTIN_PALETTES.find((m) => m.id === id);

/** Copie neuve des palettes livrées */
export const defaultMaterials = (): Material[] =>
  BUILTIN_PALETTES.map((m) => ({ ...m, colors: [...m.colors] }));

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
      group: raw.group === "color" ? "color" : "material",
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
    group: "material",
  };
}

/** Une couleur hexadécimale (`#rrggbb`) → couleur packée */
function hexToPixel(hex: string): number {
  const v = parseInt(hex.slice(1), 16);
  return packRgb((v >> 16) & 255, (v >> 8) & 255, v & 255);
}

/** Les tons d'un matériau, du plus sombre au plus clair */
export function materialTones(material: Material): number[] {
  return material.colors.map(hexToPixel);
}

/** Luminance perçue d'une couleur packée (0 = transparent) */
function luminance(pixel: number): number {
  const r = pixel & 255;
  const g = (pixel >>> 8) & 255;
  const b = (pixel >>> 16) & 255;
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

/**
 * Une couleur packée → son équivalent dans le matériau, classé par niveau d'ombre.
 *
 * `lift` décale les tons vers le haut : à chaque nouveau passage du même matériau
 * sur la même zone, tout s'éclaircit d'un cran (sans dépasser le ton le plus
 * clair) — comme une deuxième couche de peinture qui éclaircit le bois.
 */
export function materialScale(source: number[], material: Material, lift = 0): Map<number, number> {
  const palette = materialTones(material);
  const shades = [...new Set(source.filter((p) => p !== 0))].sort(
    (a, b) => luminance(a) - luminance(b) || a - b
  );
  const map = new Map<number, number>();
  const n = shades.length;
  if (n === 0) return map;
  const last = palette.length - 1;
  // Un ton déjà présent dans le matériau garde son rang : repasser le matériau
  // éclaircit alors chaque case d'un cran, sans redistribuer les ombres.
  const rank = new Map(palette.map((tone, i) => [tone, i]));
  shades.forEach((pixel, i) => {
    // Une seule couleur : on prend le ton du milieu. Sinon, chaque couleur prend
    // le ton du matériau au même niveau d'ombre, du plus sombre au plus clair.
    const known = rank.get(pixel);
    const at =
      known !== undefined
        ? known
        : n === 1
          ? Math.floor(last / 2)
          : Math.round((i / (n - 1)) * last);
    map.set(pixel, palette[Math.min(last, at + lift)]);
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

/** Couleurs réellement recolorées d'un morceau, et cases laissées telles quelles */
interface SourceScan {
  source: number[];
  /** 1 = la case garde sa couleur (couleur conservée ou zone protégée) */
  keep: Uint8Array;
  kept: number;
}

function scanSource(fragment: Fragment, options: RecolorOptions): SourceScan {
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
  return { source, keep, kept };
}

/** Part des tons de la zone qui font déjà partie du matériau (0 → 1) */
function paletteShare(source: number[], material: Material): number {
  const shades = new Set(source);
  if (shades.size === 0) return 0;
  const tones = new Set(materialTones(material));
  let hit = 0;
  for (const pixel of shades) if (tones.has(pixel)) hit++;
  return hit / shades.size;
}

/** Au-delà de cette part, la zone est considérée comme déjà peinte au matériau */
const ALREADY_SHARE = 0.75;

/**
 * Matériaux déjà présents dans la zone (les couleurs conservées et la zone non
 * affectée ne comptent pas). Les appliquer à nouveau l'éclaircit.
 */
export function appliedMaterials(
  fragment: Fragment,
  materials: Material[],
  options: RecolorOptions = {}
): Set<MaterialId> {
  const { source } = scanSource(fragment, options);
  const shades = new Set(source);
  const found = new Set<MaterialId>();
  if (shades.size === 0) return found;
  for (const material of materials) {
    if (paletteShare(source, material) >= ALREADY_SHARE) found.add(material.id);
  }
  return found;
}

/**
 * La zone est-elle **déjà** dans ce matériau ? (les couleurs conservées et la
 * zone non affectée ne comptent pas). Si oui, un nouveau passage l'éclaircit.
 */
export function alreadyMaterial(
  fragment: Fragment,
  material: Material,
  options: RecolorOptions = {}
): boolean {
  return paletteShare(scanSource(fragment, options).source, material) >= ALREADY_SHARE;
}

export interface RecolorResult {
  fragment: Fragment;
  /** Nombre de tons du matériau utilisés */
  shades: number;
  /** Cases qui gardent leur couleur */
  kept: number;
  /** Tons décalés vers la lumière : 0 = premier passage, 1 = éclaircissement */
  lift: number;
  /** Cases dont la couleur change */
  changed: number;
}

/**
 * Copie d'un morceau (pixels **et** épaisseurs) aux couleurs d'un matériau.
 *
 * Les cases transparentes le restent, le relief est conservé tel quel. Les
 * **couleurs conservées** et les cases de la **zone non affectée** gardent leur
 * teinte d'origine — et ne comptent pas dans le classement des ombres, sinon
 * elles voleraient un ton du matériau.
 *
 * Repasser le même matériau sur une zone déjà peinte à ses tons la **rend plus
 * claire** : les tons montent d'un cran, jusqu'au plus clair.
 */
export function recolorFragment(
  fragment: Fragment,
  material: Material,
  options: RecolorOptions = {}
): RecolorResult {
  const { source, keep, kept } = scanSource(fragment, options);
  const lift = paletteShare(source, material) >= ALREADY_SHARE ? 1 : 0;
  const map = materialScale(source, material, lift);
  const pixels = new Uint32Array(fragment.pixels.length);
  let changed = 0;
  for (let i = 0; i < fragment.pixels.length; i++) {
    const pixel = fragment.pixels[i];
    const next = pixel === 0 ? 0 : keep[i] ? pixel : (map.get(pixel) ?? pixel);
    if (next !== pixel) changed++;
    pixels[i] = next;
  }
  return {
    fragment: { ...fragment, pixels, thickness: fragment.thickness.slice() },
    shades: map.size,
    kept,
    lift,
    changed,
  };
}

/** Nombre de cases à 1 dans un masque (compteur de la zone non affectée) */
export function countMask(cells: Uint8Array): number {
  let count = 0;
  for (let i = 0; i < cells.length; i++) if (cells[i]) count++;
  return count;
}
