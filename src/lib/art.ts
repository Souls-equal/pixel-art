/* ------------------------------------------------------------------ */
/*  Types & constantes                                                 */
/* ------------------------------------------------------------------ */

export type Tool =
  | "pencil"
  | "eraser"
  | "fill"
  | "picker"
  | "line"
  | "rectangle"
  | "circle"
  | "replace"
  | "outline"
  | "pan"
  | "wand";

/**
 * Une valeur par pixel, dans l'ordre mémoire RGBA attendu par ImageData.
 * 0 = transparent ; toute autre valeur est une couleur opaque.
 */
export type Pixels = Uint32Array<ArrayBuffer>;

/** Le dessin et la carte d'épaisseur se peignent avec les mêmes outils */
export type Paintable = Uint32Array<ArrayBuffer> | Uint8Array<ArrayBuffer>;

export interface Snapshot {
  width: number;
  height: number;
  pixels: Pixels;
}

export const MIN_SIZE = 1;
export const MAX_SIZE = 1024;
export const MAX_BRUSH = 32;

export const SIZE_PRESETS: Array<[number, number]> = [
  [16, 16],
  [32, 32],
  [64, 64],
  [128, 128],
  [256, 256],
  [512, 512],
];

export const clamp = (v: number, min: number, max: number) =>
  Math.min(max, Math.max(min, v));

/* ------------------------------------------------------------------ */
/*  Couleurs                                                           */
/* ------------------------------------------------------------------ */

export const packRgb = (r: number, g: number, b: number) =>
  ((255 << 24) | (b << 16) | (g << 8) | r) >>> 0;

export function hexToRgb(hex: string): [number, number, number] {
  const v = parseInt(hex.slice(1), 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}

export const hexToPixel = (hex: string) => packRgb(...hexToRgb(hex));

export function rgbToHex(r: number, g: number, b: number): string {
  return `#${[r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

export const pixelToHex = (p: number) =>
  rgbToHex(p & 255, (p >> 8) & 255, (p >> 16) & 255);

export const isValidHex = (v: string) => /^#[0-9a-fA-F]{6}$/.test(v);

export interface Palette {
  name: string;
  colors: string[];
}

export const PALETTES: Palette[] = [
  {
    name: "Essentiel",
    colors: [
      "#000000", "#3f3f46", "#71717a", "#ffffff",
      "#e03131", "#f76707", "#ffd43b", "#69db7c",
      "#22b8cf", "#4dabf7", "#9775fa", "#f783ac",
      "#a6784a", "#5c3d24", "#2b8a3e", "#1864ab",
    ],
  },
  {
    name: "Rétro 16-bit",
    colors: [
      "#1a1c2c", "#5d275d", "#b13e53", "#ef7d57",
      "#ffcd75", "#a7f070", "#38b764", "#257179",
      "#29366f", "#3b5dc9", "#41a6f6", "#73eff7",
      "#f4f4f4", "#94b0c2", "#566c86", "#333c57",
    ],
  },
  {
    name: "Game Boy",
    colors: ["#0f380f", "#306230", "#8bac0f", "#9bbc0f"],
  },
  {
    name: "Pastel",
    colors: [
      "#ffc7d1", "#ffe5b4", "#fff3b0", "#d8f3dc",
      "#bde0fe", "#a2d2ff", "#cdb4db", "#ffc8dd",
      "#ffafcc", "#f9f6f0", "#e2eafc", "#ccdbfd",
      "#d7d7f0", "#f1c0e8", "#cfbaf0", "#b9fbc0",
    ],
  },
  {
    name: "Néon",
    colors: [
      "#00fff5", "#ff2e88", "#ffe600", "#39ff14",
      "#ff7300", "#00b0ff", "#ff004c", "#ccff00",
      "#f5f5f5", "#9d00ff", "#00ffa3", "#ff9f1c",
    ],
  },
  {
    name: "Monochrome",
    colors: [
      "#000000", "#1c1c1e", "#3a3a3c", "#636366",
      "#8e8e93", "#c7c7cc", "#e5e5ea", "#ffffff",
    ],
  },
];

/* ------------------------------------------------------------------ */
/*  Modèles                                                            */
/* ------------------------------------------------------------------ */

export interface ArtTemplate {
  name: string;
  size: number;
  map: Record<string, string>;
  rows: string[];
}

export const TEMPLATES: ArtTemplate[] = [
  {
    name: "Cœur",
    size: 16,
    map: { K: "#3b2b35", R: "#e63946", D: "#a41623", W: "#ffc2d1" },
    rows: [
      "................",
      "..KKKK....KKKK..",
      ".KRRRRK..KRRRRK.",
      "KRWWRRRKKRRRRRRK",
      "KRWRRRRRRRRRRRRK",
      "KRRRRRRRRRRRRRRK",
      "KRRRRRRRRRRRRRDK",
      ".KRRRRRRRRRRRDK.",
      "..KRRRRRRRRRDK..",
      "...KRRRRRRRDK...",
      "....KRRRRRDK....",
      ".....KRRRDK.....",
      "......KRDK......",
      ".......KK.......",
      "................",
      "................",
    ],
  },
  {
    name: "Champignon",
    size: 16,
    map: { K: "#2f2430", R: "#e23b3b", W: "#ffffff", B: "#f2d5a0" },
    rows: [
      "................",
      ".....KKKKKK.....",
      "...KKRRRRRRKK...",
      "..KRRRRWWRRRRK..",
      ".KRWWRRWWRRWWRK.",
      ".KRWWRRRRRRWWRK.",
      "KRRRRRRRRRRRRRRK",
      "KRRWWRRRRRRWWRRK",
      "KRKKKKKKKKKKKKRK",
      ".KKBBBBBBBBBBKK.",
      "..KBBKBBBBKBBK..",
      "..KBBKBBBBKBBK..",
      "..KBBBBBBBBBBK..",
      "...KBBBBBBBBK...",
      "....KKKKKKKK....",
      "................",
    ],
  },
  {
    name: "Envahisseur",
    size: 11,
    map: { G: "#7dd956", K: "#14532d" },
    rows: [
      "...........",
      "..G.....G..",
      "...G...G...",
      "..GGGGGGG..",
      ".GGKGGGKGG.",
      "GGGGGGGGGGG",
      "G.GGGGGGG.G",
      "G.G.....G.G",
      "...GG.GG...",
      "...........",
      "...........",
    ],
  },
  {
    name: "Smiley",
    size: 16,
    map: { K: "#3a3238", Y: "#ffd23f" },
    rows: [
      "................",
      ".....KKKKKK.....",
      "...KKYYYYYYKK...",
      "..KYYYYYYYYYYK..",
      ".KYYKKYYYYKKYYK.",
      ".KYYKKYYYYKKYYK.",
      "KYYYYYYYYYYYYYYK",
      "KYYYYYYYYYYYYYYK",
      "KYYYYYYYYYYYYYYK",
      "KYYKYYYYYYYYKYYK",
      ".KYYKKKKKKKKYYK.",
      ".KYYYYYYYYYYYYK.",
      "..KYYYYYYYYYYK..",
      "...KKYYYYYYKK...",
      ".....KKKKKK.....",
      "................",
    ],
  },
];

/** Place un modèle au centre de la zone, au plus grand multiple entier possible */
export function templateToPixels(t: ArtTemplate, w: number, h: number): Pixels {
  const out = new Uint32Array(w * h);
  const scale = Math.max(1, Math.floor(Math.min(w, h) / t.size));
  const ox = Math.floor((w - t.size * scale) / 2);
  const oy = Math.floor((h - t.size * scale) / 2);
  for (let y = 0; y < t.size * scale; y++) {
    for (let x = 0; x < t.size * scale; x++) {
      const hex = t.map[t.rows[Math.floor(y / scale)]?.[Math.floor(x / scale)]];
      const px = x + ox;
      const py = y + oy;
      if (hex && px >= 0 && py >= 0 && px < w && py < h) {
        out[py * w + px] = hexToPixel(hex);
      }
    }
  }
  return out;
}

/* ------------------------------------------------------------------ */
/*  Dessin                                                             */
/* ------------------------------------------------------------------ */

type Plot = (x: number, y: number) => void;

const numbers = (buffer: Paintable) => buffer as unknown as Record<number, number>;

/** Copie `base` puis y applique un tracé, avec épaisseur et symétrie */
export function paint<T extends Paintable>(
  base: T,
  w: number,
  h: number,
  value: number,
  brush: number,
  mirror: boolean,
  trace: (plot: Plot) => void
): T {
  const next = base.slice() as T;
  const out = numbers(next);
  const offset = (brush - 1) >> 1;
  trace((x, y) => {
    for (let j = y - offset; j < y - offset + brush; j++) {
      if (j < 0 || j >= h) continue;
      for (let i = x - offset; i < x - offset + brush; i++) {
        if (i < 0 || i >= w) continue;
        out[j * w + i] = value;
        if (mirror) out[j * w + w - 1 - i] = value;
      }
    }
  });
  return next;
}

/** Ligne de Bresenham */
export function traceLine(x0: number, y0: number, x1: number, y1: number, plot: Plot) {
  const dx = Math.abs(x1 - x0);
  const dy = Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx - dy;
  let x = x0;
  let y = y0;
  for (;;) {
    plot(x, y);
    if (x === x1 && y === y1) return;
    const e2 = 2 * err;
    if (e2 > -dy) {
      err -= dy;
      x += sx;
    }
    if (e2 < dx) {
      err += dx;
      y += sy;
    }
  }
}

/** Rectangle ou ellipse inscrits entre deux coins, contour ou remplis */
export function traceShape(
  kind: "rectangle" | "circle",
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  filled: boolean,
  w: number,
  h: number,
  plot: Plot
) {
  const minX = Math.min(x0, x1);
  const maxX = Math.max(x0, x1);
  const minY = Math.min(y0, y1);
  const maxY = Math.max(y0, y1);
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  const rx = (maxX - minX + 1) / 2;
  const ry = (maxY - minY + 1) / 2;

  const inside = (x: number, y: number) => {
    if (x < minX || x > maxX || y < minY || y > maxY) return false;
    if (kind === "rectangle") return true;
    const nx = (x - cx) / rx;
    const ny = (y - cy) / ry;
    return nx * nx + ny * ny <= 1;
  };

  // Inutile de parcourir ce qui dépasse largement de la zone
  const fromX = Math.max(minX, -MAX_BRUSH);
  const toX = Math.min(maxX, w + MAX_BRUSH);
  const fromY = Math.max(minY, -MAX_BRUSH);
  const toY = Math.min(maxY, h + MAX_BRUSH);
  for (let y = fromY; y <= toY; y++) {
    for (let x = fromX; x <= toX; x++) {
      if (!inside(x, y)) continue;
      const edge =
        !inside(x - 1, y) || !inside(x + 1, y) || !inside(x, y - 1) || !inside(x, y + 1);
      if (filled || edge) plot(x, y);
    }
  }
}

/** Pot de peinture */
/**
 * Remplace partout une valeur exacte par une autre (couleur ou épaisseur).
 * Renvoie la carte d'origine — donc sans copie — si rien ne change.
 */
export function replaceValue<T extends Paintable>(map: T, from: number, to: number): T {
  if (from === to) return map;
  const next = map.slice() as Paintable;
  let hits = 0;
  for (let i = 0; i < next.length; i++) {
    if (next[i] === from) {
      next[i] = to;
      hits++;
    }
  }
  return hits === 0 ? map : (next as T);
}

/**
 * Écart maximal par canal entre deux couleurs (0 → 255).
 * Le transparent (0) est une couleur à part : il ne « ressemble » à rien.
 */
export function colorDistance(a: number, b: number): number {
  if (a === b) return 0;
  if (a === 0 || b === 0) return 255;
  const dr = Math.abs((a & 255) - (b & 255));
  const dg = Math.abs(((a >> 8) & 255) - ((b >> 8) & 255));
  const db = Math.abs(((a >> 16) & 255) - ((b >> 16) & 255));
  return Math.max(dr, dg, db);
}

/** Cases dont la couleur est proche de `reference` (tolérance = écart par canal) */
export function similarColorMask(
  pixels: Pixels,
  reference: number,
  tolerance: number
): { mask: Uint8Array; count: number } {
  const tol = Math.max(0, Math.round(tolerance));
  const mask = new Uint8Array(pixels.length);
  let count = 0;
  for (let i = 0; i < pixels.length; i++) {
    if (colorDistance(pixels[i], reference) <= tol) {
      mask[i] = 1;
      count++;
    }
  }
  return { mask, count };
}

/**
 * Remplace toutes les cases dont la couleur ressemble à `reference`.
 * Renvoie la carte d'origine — donc sans copie — si aucune case ne correspond.
 */
export function replaceSimilarColors(
  pixels: Pixels,
  reference: number,
  to: number,
  tolerance: number
): { pixels: Pixels; count: number } {
  const tol = Math.max(0, Math.round(tolerance));
  let count = 0;
  let change = false;
  for (let i = 0; i < pixels.length; i++) {
    if (colorDistance(pixels[i], reference) > tol) continue;
    count++;
    if (pixels[i] !== to) change = true;
  }
  // Aucune case ne change vraiment : pas de copie, pas d'entrée d'historique
  if (!change) return { pixels, count };
  const next = pixels.slice() as Pixels;
  for (let i = 0; i < next.length; i++) {
    if (colorDistance(next[i], reference) <= tol) next[i] = to;
  }
  return { pixels: next, count };
}

/**
 * Ajoute un contour autour de la silhouette, dans une couleur donnée.
 *
 * - `inside: false` : le contour pousse vers l'extérieur (cases transparentes
 *   collées au dessin) ;
 * - `inside: true` : il mange le bord du dessin (cases colorées collées au vide).
 *
 * `thickness` répète l'opération, une passe par pixel d'épaisseur. Le contour
 * s'arrête au bord de la toile. Renvoie la carte d'origine si rien ne change.
 */
export function outlinePixels(
  doc: Snapshot,
  color: number,
  options: { inside?: boolean; thickness?: number } = {}
): { pixels: Pixels; count: number } {
  const inside = options.inside ?? false;
  const passes = Math.max(1, Math.min(8, Math.round(options.thickness ?? 1)));
  const { width, height, pixels } = doc;

  let current = pixels;
  let painted = 0;
  for (let pass = 0; pass < passes; pass++) {
    // Les voisins sont lus sur l'état d'avant la passe : le contour ne s'épaissit pas de biais
    const source = current;
    const next = current.slice() as Pixels;
    let changed = 0;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = y * width + x;
        const solid = source[i] !== 0;
        if (inside ? !solid : solid) continue;
        // Un voisin (8 directions) du côté opposé : le dessin pour l'extérieur, le vide pour l'intérieur
        let touches = false;
        for (let dy = -1; dy <= 1 && !touches; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            if (!dx && !dy) continue;
            const nx = x + dx;
            const ny = y + dy;
            if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
            if (inside ? source[ny * width + nx] === 0 : source[ny * width + nx] !== 0) {
              touches = true;
              break;
            }
          }
        }
        if (!touches) continue;
        next[i] = color;
        changed++;
      }
    }
    if (changed === 0) break;
    current = next;
    painted += changed;
  }

  return painted === 0 ? { pixels, count: 0 } : { pixels: current, count: painted };
}

/** Nombre de cases d'une valeur exacte */
export function countValue(map: Paintable, value: number): number {
  let n = 0;
  for (let i = 0; i < map.length; i++) if (map[i] === value) n++;
  return n;
}

export function floodFill<T extends Paintable>(
  pixels: T,
  w: number,
  h: number,
  x: number,
  y: number,
  value: number
): T {
  // Départ hors de la toile (clic sur le fond du workspace) : rien à remplir
  if (x < 0 || y < 0 || x >= w || y >= h) return pixels;
  const start = y * w + x;
  const source = numbers(pixels);
  const target = source[start];
  if (target === value) return pixels;
  const next = pixels.slice() as T;
  const out = numbers(next);
  const stack = [start];
  out[start] = value;
  const visit = (i: number) => {
    if (out[i] === target) {
      out[i] = value;
      stack.push(i);
    }
  };
  while (stack.length) {
    const i = stack.pop()!;
    const col = i % w;
    if (col > 0) visit(i - 1);
    if (col < w - 1) visit(i + 1);
    if (i >= w) visit(i - w);
    if (i < w * (h - 1)) visit(i + w);
  }
  return next;
}

/* ------------------------------------------------------------------ */
/*  Zone                                                               */
/* ------------------------------------------------------------------ */

export type ResizeMode = "crop" | "scale";

/** crop : le dessin garde sa taille, centré. scale : il est mis à l'échelle. */
export function resizeSnapshot(
  s: Snapshot,
  width: number,
  height: number,
  mode: ResizeMode
): Snapshot {
  const pixels = new Uint32Array(width * height);
  const ox = Math.floor((width - s.width) / 2);
  const oy = Math.floor((height - s.height) / 2);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const sx = mode === "scale" ? Math.floor(((x + 0.5) * s.width) / width) : x - ox;
      const sy = mode === "scale" ? Math.floor(((y + 0.5) * s.height) / height) : y - oy;
      if (sx >= 0 && sy >= 0 && sx < s.width && sy < s.height) {
        pixels[y * width + x] = s.pixels[sy * s.width + sx];
      }
    }
  }
  return { width, height, pixels };
}

export function samePixels(a: Paintable, b: Paintable): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

/** Superpose `top` à `base` (mêmes dimensions) */
export function overlay(base: Pixels, top: Pixels): Pixels {
  const out = base.slice();
  for (let i = 0; i < out.length; i++) if (top[i] !== 0) out[i] = top[i];
  return out;
}

export function drawPixels(
  ctx: CanvasRenderingContext2D,
  pixels: Pixels,
  width: number,
  height: number
) {
  ctx.putImageData(
    new ImageData(new Uint8ClampedArray(pixels.buffer), width, height),
    0,
    0
  );
}

/** PNG aux dimensions exactes de la zone : 1 case = 1 pixel */
export function exportPng(s: Snapshot, background: string | null): Promise<Blob | null> {
  const canvas = document.createElement("canvas");
  canvas.width = s.width;
  canvas.height = s.height;
  const pixels = s.pixels.slice();
  if (background) {
    const bg = hexToPixel(background);
    for (let i = 0; i < pixels.length; i++) if (pixels[i] === 0) pixels[i] = bg;
  }
  drawPixels(canvas.getContext("2d")!, pixels, s.width, s.height);
  return new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
}
