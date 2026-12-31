import { hexToRgb, packRgb, type Pixels } from "./art";

/* ------------------------------------------------------------------ */
/*  Réglages d'import                                                  */
/* ------------------------------------------------------------------ */

export type FitMode = "contain" | "cover" | "stretch";
export type ColorMode = "all" | "reduce" | "palette";
/**
 * smooth : interpolation douce (photos)
 * nearest : pixel le plus proche (pixel art déjà à la bonne échelle)
 * block : couleur dominante du carré source (pixel art réduit, JPEG…) — aucun dégradé
 */
export type Sampling = "smooth" | "nearest" | "block";

/** Partie de l'image source à importer, exprimée en fractions (0 → 1) */
export interface ImportCrop {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const FULL_CROP: ImportCrop = { x: 0, y: 0, w: 1, h: 1 };

export interface ImportGeometry {
  /** Sélection dans l'image source ; `null` = image entière */
  crop: ImportCrop | null;
  fit: FitMode;
  /** Facteur appliqué après l'ajustement */
  zoom: number;
  /** Décalage en pixels de la zone, depuis le centre */
  offsetX: number;
  offsetY: number;
  /** Quarts de tour horaires */
  turns: number;
  flipX: boolean;
  flipY: boolean;
  /** Côté d'un bloc, en pixels de la zone */
  block: number;
  sampling: Sampling;
}

export interface ImportColors {
  brightness: number;
  contrast: number;
  saturation: number;
  mode: ColorMode;
  colorCount: number;
  palette: string[];
  dither: boolean;
  removeColor: string | null;
  tolerance: number;
}

export const DEFAULT_GEOMETRY: ImportGeometry = {
  crop: null,
  fit: "contain",
  zoom: 1,
  offsetX: 0,
  offsetY: 0,
  turns: 0,
  flipX: false,
  flipY: false,
  block: 1,
  sampling: "block",
};

/* ------------------------------------------------------------------ */
/*  Chargement                                                         */
/* ------------------------------------------------------------------ */

export interface ImportSource {
  name: string;
  width: number;
  height: number;
  /** Versions successivement réduites de moitié, pour un sous-échantillonnage propre */
  levels: HTMLCanvasElement[];
}

const MAX_WORKING_SIDE = 2048;

function scaledCanvas(img: CanvasImageSource, w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d")!;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, 0, 0, w, h);
  return c;
}

export async function loadImportSource(file: File): Promise<ImportSource> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    // Un SVG sans dimensions explicites annonce 0 × 0
    const width = img.naturalWidth || 512;
    const height = img.naturalHeight || 512;
    const k = Math.min(1, MAX_WORKING_SIDE / Math.max(width, height));
    const levels = [
      scaledCanvas(
        img,
        Math.max(1, Math.round(width * k)),
        Math.max(1, Math.round(height * k))
      ),
    ];
    for (;;) {
      const last = levels[levels.length - 1];
      if (last.width < 16 || last.height < 16) break;
      levels.push(scaledCanvas(last, last.width >> 1, last.height >> 1));
    }
    return { name: file.name, width, height, levels };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/* ------------------------------------------------------------------ */
/*  Étape 1 : cadrage                                                  */
/* ------------------------------------------------------------------ */

export interface Sampled {
  /** Dimensions en blocs */
  cols: number;
  rows: number;
  data: Uint8ClampedArray;
}

/** Dimensions de la sélection, en pixels de l'image source (rotation comprise) */
export function cropToSourceSize(src: ImportSource, crop: ImportCrop, turns = 0) {
  const width = Math.max(1, Math.round(crop.w * src.width));
  const height = Math.max(1, Math.round(crop.h * src.height));
  return turns % 2 === 1 ? { width: height, height: width } : { width, height };
}

/** Garde une sélection dans l'image et au-dessus d'une taille minimale */
export function normalizeCrop(crop: ImportCrop, min = 0.01): ImportCrop {
  const w = Math.min(1, Math.max(min, crop.w));
  const h = Math.min(1, Math.max(min, crop.h));
  return {
    x: Math.min(1 - w, Math.max(0, crop.x)),
    y: Math.min(1 - h, Math.max(0, crop.y)),
    w,
    h,
  };
}

/* ------------------------------------------------------------------ */
/*  Détection de la grille d'origine                                   */
/* ------------------------------------------------------------------ */

export interface ScaleGuess {
  /** Taille d'un pixel d'origine, en pixels de l'image (fractionnaire) */
  scale: number;
  /** 0 → 1 : netteté de la détection */
  confidence: number;
  /** Nombre de frontières analysées */
  edges: number;
}

/** Facteur de réduction maximal reconnu */
const MAX_SCALE = 24;

const clampInt = (v: number, min: number, max: number) =>
  Math.min(max, Math.max(min, Math.round(v)));

/** Colonnes/lignes où la couleur change nettement */
function edgePeaks(profile: Float64Array): number[] {
  const n = profile.length;
  if (n < 8) return [];
  let max = 0;
  let sum = 0;
  for (let i = 2; i < n - 2; i++) {
    max = Math.max(max, profile[i]);
    sum += profile[i];
  }
  const threshold = Math.max((sum / n) * 2.5, max * 0.12);
  const peaks: number[] = [];
  for (let i = 2; i < n - 2; i++) {
    if (profile[i] >= profile[i - 1] && profile[i] >= profile[i + 1] && profile[i] > threshold) {
      peaks.push(i);
    }
  }
  return peaks;
}

/** 1 = toutes les frontières tombent sur la même phase modulo `scale` */
function alignment(peaks: number[], scale: number): number {
  if (peaks.length === 0) return 0;
  let re = 0;
  let im = 0;
  for (const p of peaks) {
    const phase = ((p / scale) % 1) * Math.PI * 2;
    re += Math.cos(phase);
    im += Math.sin(phase);
  }
  return Math.hypot(re, im) / peaks.length;
}

/**
 * Estime la taille d'un pixel d'origine dans l'image (ex. une planche d'épées
 * 32 × 32 exportée en 208 px → ≈ 6,5).
 *
 * Les frontières de couleur d'un pixel art agrandi tombent toutes sur la même
 * grille : on repère les colonnes/lignes de frontière, puis on cherche la
 * période — non entière — qui les aligne le mieux. Un facteur entier pair est
 * écarté au profit de son double quand l'alignement tient (2 px valent alors
 * 1 pixel d'origine).
 */
export function detectPixelScale(
  data: Uint8ClampedArray,
  width: number,
  height: number
): ScaleGuess {
  const colEdges = new Float64Array(width);
  const rowEdges = new Float64Array(height);
  for (let y = 1; y < height; y++) {
    for (let x = 1; x < width; x++) {
      const i = (y * width + x) * 4;
      const l = i - 4;
      const u = i - width * 4;
      colEdges[x] +=
        Math.abs(data[i] - data[l]) +
        Math.abs(data[i + 1] - data[l + 1]) +
        Math.abs(data[i + 2] - data[l + 2]);
      rowEdges[y] +=
        Math.abs(data[i] - data[u]) +
        Math.abs(data[i + 1] - data[u + 1]) +
        Math.abs(data[i + 2] - data[u + 2]);
    }
  }

  const cols = edgePeaks(colEdges);
  const rows = edgePeaks(rowEdges);
  const edges = cols.length + rows.length;
  if (edges < 10) return { scale: 1, confidence: 0, edges };

  // Les deux axes doivent s'accorder : une grille est carrée
  const score = (s: number) => Math.min(alignment(cols, s), alignment(rows, s));
  let scale = 1.5;
  let confidence = 0;
  for (let s = 1.5; s <= MAX_SCALE + 0.001; s += 0.05) {
    const c = score(s);
    if (c > confidence) {
      confidence = c;
      scale = s;
    }
  }

  // Une échelle entière divise toujours la vraie : on double tant que ça tient
  const base = confidence;
  for (let s = scale * 2; s <= MAX_SCALE + 0.001; s *= 2) {
    const c = score(s);
    if (c < 0.82 * base) break;
    scale = s;
    confidence = c;
  }

  return { scale: Math.round(scale * 100) / 100, confidence, edges };
}

export interface NativeSize {
  width: number;
  height: number;
  /** Taille d'un pixel d'origine dans l'image */
  scale: number;
  confidence: number;
}

/**
 * Résolution d'origine du pixel art contenu dans la sélection, estimée sur
 * l'image à pleine échelle. `null` si la sélection ne ressemble pas à du
 * pixel art (photo, dégradé, bruit).
 */
export function guessNativeSize(
  src: ImportSource,
  crop: ImportCrop,
  turns = 0,
  max = 512
): NativeSize | null {
  const level = src.levels[0];
  const fx = level.width / src.width;
  const fy = level.height / src.height;
  const w = Math.max(1, Math.round(crop.w * src.width));
  const h = Math.max(1, Math.round(crop.h * src.height));
  const win = Math.min(1024, Math.round(w * fx), Math.round(h * fy));
  if (win < 16) return null;

  const x0 = clampInt(crop.x * src.width * fx + (w * fx - win) / 2, 0, level.width - win);
  const y0 = clampInt(crop.y * src.height * fy + (h * fy - win) / 2, 0, level.height - win);

  const canvas = document.createElement("canvas");
  canvas.width = win;
  canvas.height = win;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(level, x0, y0, win, win, 0, 0, win, win);
  const { scale, confidence, edges } = detectPixelScale(
    ctx.getImageData(0, 0, win, win).data,
    win,
    win
  );
  if (edges < 10 || confidence < 0.6 || scale < 1.2) return null;

  const width = clampInt(w / scale, 1, max);
  const height = clampInt(h / scale, 1, max);
  return turns % 2 === 1
    ? { width: height, height: width, scale, confidence }
    : { width, height, scale, confidence };
}

export function sampleImage(
  src: ImportSource,
  g: ImportGeometry,
  width: number,
  height: number
): Sampled {
  const cols = Math.ceil(width / g.block);
  const rows = Math.ceil(height / g.block);

  // La sélection remplace l'image : tout le reste du cadrage s'applique à l'intérieur
  const crop = g.crop ?? FULL_CROP;
  const cropW = Math.max(1, crop.w * src.width);
  const cropH = Math.max(1, crop.h * src.height);

  // En mode « bloc », on rend plus fin que la zone pour voter sur chaque carré source
  const detail =
    g.sampling === "block"
      ? Math.min(8, Math.max(1, Math.ceil(Math.max(cropW / cols, cropH / rows))))
      : 1;

  const canvas = document.createElement("canvas");
  canvas.width = cols * detail;
  canvas.height = rows * detail;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;

  const sideways = g.turns % 2 === 1;
  const iw = sideways ? cropH : cropW;
  const ih = sideways ? cropW : cropH;
  let kx = width / iw;
  let ky = height / ih;
  if (g.fit === "contain") kx = ky = Math.min(kx, ky);
  if (g.fit === "cover") kx = ky = Math.max(kx, ky);

  // Boîte alignée sur les pixels de la zone : une image à l'échelle 1 reste intacte
  const boxW = Math.max(1, Math.round(iw * kx * g.zoom));
  const boxH = Math.max(1, Math.round(ih * ky * g.zoom));
  const left = Math.round(width / 2 + g.offsetX - boxW / 2);
  const top = Math.round(height / 2 + g.offsetY - boxH / 2);
  const drawW = sideways ? boxH : boxW;
  const drawH = sideways ? boxW : boxH;

  let level = src.levels[0];
  if (g.sampling === "smooth") {
    // Sous-échantillonner depuis une version déjà réduite évite l'aliasing
    for (const l of src.levels) {
      if (l.width >= drawW / g.block && l.height >= drawH / g.block) level = l;
    }
  }

  ctx.imageSmoothingEnabled = g.sampling === "smooth";
  ctx.imageSmoothingQuality = "high";
  ctx.scale(detail / g.block, detail / g.block);
  ctx.translate(left + boxW / 2, top + boxH / 2);
  ctx.scale(g.flipX ? -1 : 1, g.flipY ? -1 : 1);
  ctx.rotate((g.turns * Math.PI) / 2);
  ctx.drawImage(
    level,
    crop.x * level.width,
    crop.y * level.height,
    Math.max(0.5, crop.w * level.width),
    Math.max(0.5, crop.h * level.height),
    -drawW / 2,
    -drawH / 2,
    drawW,
    drawH
  );

  const fine = ctx.getImageData(0, 0, cols * detail, rows * detail).data;
  if (detail === 1) return { cols, rows, data: fine };
  return { cols, rows, data: dominantColors(fine, cols, rows, detail) };
}

const BUCKETS = 16;

/**
 * Une couleur par case : celle du plus grand groupe de pixels du carré source.
 * Les couleurs proches sont regroupées (3 bits perdus par canal) pour absorber
 * le bruit d'un JPEG sans jamais mélanger deux teintes distinctes.
 */
function dominantColors(
  data: Uint8ClampedArray,
  cols: number,
  rows: number,
  detail: number
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(cols * rows * 4);
  const stride = cols * detail;
  const keys = new Int32Array(BUCKETS);
  const counts = new Int32Array(BUCKETS);
  const sums = new Float32Array(BUCKETS * 3);

  for (let cy = 0; cy < rows; cy++) {
    for (let cx = 0; cx < cols; cx++) {
      let used = 0;
      let opaque = 0;
      for (let y = 0; y < detail; y++) {
        const row = (cy * detail + y) * stride;
        for (let x = 0; x < detail; x++) {
          const i = (row + cx * detail + x) * 4;
          if (data[i + 3] < 128) continue;
          opaque++;
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
          let k = -1;
          for (let c = 0; c < used; c++) {
            if (keys[c] === key) {
              k = c;
              break;
            }
          }
          if (k < 0) {
            if (used === BUCKETS) continue;
            k = used++;
            keys[k] = key;
            counts[k] = 0;
            sums[k * 3] = sums[k * 3 + 1] = sums[k * 3 + 2] = 0;
          }
          counts[k]++;
          sums[k * 3] += r;
          sums[k * 3 + 1] += g;
          sums[k * 3 + 2] += b;
        }
      }

      const o = (cy * cols + cx) * 4;
      // Une case majoritairement transparente reste transparente
      if (!used || opaque * 2 < detail * detail) continue;
      let best = 0;
      for (let c = 1; c < used; c++) if (counts[c] > counts[best]) best = c;
      const n = counts[best];
      out[o] = Math.round(sums[best * 3] / n);
      out[o + 1] = Math.round(sums[best * 3 + 1] / n);
      out[o + 2] = Math.round(sums[best * 3 + 2] / n);
      out[o + 3] = 255;
    }
  }
  return out;
}

/* ------------------------------------------------------------------ */
/*  Étape 2 : couleurs                                                 */
/* ------------------------------------------------------------------ */

type Rgb = [number, number, number];

const distance = (r: number, g: number, b: number, c: Rgb) =>
  2 * (r - c[0]) ** 2 + 4 * (g - c[1]) ** 2 + 3 * (b - c[2]) ** 2;

function nearestIndex(r: number, g: number, b: number, colors: Rgb[]) {
  let best = 0;
  let bestD = Infinity;
  for (let i = 0; i < colors.length; i++) {
    const d = distance(r, g, b, colors[i]);
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  return best;
}

interface Bin {
  r: number;
  g: number;
  b: number;
  n: number;
}

const mean = (bins: Bin[]): Rgb => {
  let r = 0;
  let g = 0;
  let b = 0;
  let n = 0;
  for (const x of bins) {
    r += x.r * x.n;
    g += x.g * x.n;
    b += x.b * x.n;
    n += x.n;
  }
  return [r / n, g / n, b / n];
};

/** Choisit les `count` couleurs les plus représentatives (coupe médiane + k-means) */
function buildPalette(rgb: Float32Array, opaque: Uint8Array, count: number): Rgb[] {
  const sums = new Map<number, Bin>();
  for (let i = 0; i < opaque.length; i++) {
    if (!opaque[i]) continue;
    const r = rgb[i * 3];
    const g = rgb[i * 3 + 1];
    const b = rgb[i * 3 + 2];
    const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
    const bin = sums.get(key);
    if (bin) {
      bin.r += r;
      bin.g += g;
      bin.b += b;
      bin.n++;
    } else sums.set(key, { r, g, b, n: 1 });
  }
  const bins = [...sums.values()].map((s) => ({
    r: s.r / s.n,
    g: s.g / s.n,
    b: s.b / s.n,
    n: s.n,
  }));
  if (bins.length <= count) return bins.map((s) => [s.r, s.g, s.b]);

  const channels = ["r", "g", "b"] as const;
  const boxes: Bin[][] = [bins];
  while (boxes.length < count) {
    let pick = -1;
    let axis: (typeof channels)[number] = "r";
    let bestScore = 0;
    boxes.forEach((box, i) => {
      if (box.length < 2) return;
      const weight = Math.sqrt(box.reduce((a, x) => a + x.n, 0));
      for (const ch of channels) {
        let lo = 255;
        let hi = 0;
        for (const x of box) {
          lo = Math.min(lo, x[ch]);
          hi = Math.max(hi, x[ch]);
        }
        const score = (hi - lo) * weight;
        if (score > bestScore) {
          bestScore = score;
          pick = i;
          axis = ch;
        }
      }
    });
    if (pick < 0) break;
    const box = boxes[pick].sort((a, b) => a[axis] - b[axis]);
    const half = box.reduce((a, x) => a + x.n, 0) / 2;
    let seen = 0;
    let cut = 1;
    for (let i = 0; i < box.length - 1; i++) {
      seen += box[i].n;
      cut = i + 1;
      if (seen >= half) break;
    }
    boxes.splice(pick, 1, box.slice(0, cut), box.slice(cut));
  }

  let colors = boxes.map(mean);
  for (let pass = 0; pass < 4; pass++) {
    const groups: Bin[][] = colors.map(() => []);
    for (const x of bins) groups[nearestIndex(x.r, x.g, x.b, colors)].push(x);
    colors = groups.map((group, i) => (group.length ? mean(group) : colors[i]));
  }
  return colors;
}

const clamp255 = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : v);

/** Applique les réglages de couleur puis agrandit les blocs à la taille de la zone */
export function colorize(
  s: Sampled,
  c: ImportColors,
  block: number,
  width: number,
  height: number
): Pixels {
  const n = s.cols * s.rows;
  const rgb = new Float32Array(n * 3);
  const opaque = new Uint8Array(n);

  const light = c.brightness * 1.28;
  const contrast = c.contrast >= 0 ? 1 + c.contrast / 50 : 1 + c.contrast / 100;
  const saturation = c.saturation >= 0 ? 1 + c.saturation / 50 : 1 + c.saturation / 100;
  const removed = c.removeColor ? hexToRgb(c.removeColor) : null;
  const limit = ((c.tolerance / 100) * 441.7) ** 2;

  for (let i = 0; i < n; i++) {
    const r = s.data[i * 4];
    const g = s.data[i * 4 + 1];
    const b = s.data[i * 4 + 2];
    if (s.data[i * 4 + 3] < 128) continue;
    if (
      removed &&
      (r - removed[0]) ** 2 + (g - removed[1]) ** 2 + (b - removed[2]) ** 2 <= limit
    ) {
      continue;
    }
    opaque[i] = 1;
    const gray = 0.299 * r + 0.587 * g + 0.114 * b;
    const tune = (v: number) =>
      clamp255((gray + (v - gray) * saturation - 128) * contrast + 128 + light);
    rgb[i * 3] = tune(r);
    rgb[i * 3 + 1] = tune(g);
    rgb[i * 3 + 2] = tune(b);
  }

  const small = new Uint32Array(n);
  const colors: Rgb[] =
    c.mode === "reduce"
      ? buildPalette(rgb, opaque, c.colorCount)
      : c.mode === "palette"
        ? c.palette.map(hexToRgb)
        : [];

  if (colors.length === 0) {
    for (let i = 0; i < n; i++) {
      if (!opaque[i]) continue;
      small[i] = packRgb(
        Math.round(rgb[i * 3]),
        Math.round(rgb[i * 3 + 1]),
        Math.round(rgb[i * 3 + 2])
      );
    }
  } else {
    const packed = colors.map(([r, g, b]) =>
      packRgb(Math.round(r), Math.round(g), Math.round(b))
    );
    const cache = new Int16Array(1 << 18).fill(-1);
    for (let y = 0; y < s.rows; y++) {
      for (let x = 0; x < s.cols; x++) {
        const i = y * s.cols + x;
        if (!opaque[i]) continue;
        const r = clamp255(rgb[i * 3]);
        const g = clamp255(rgb[i * 3 + 1]);
        const b = clamp255(rgb[i * 3 + 2]);
        const key = ((r >> 2) << 12) | ((g >> 2) << 6) | (b >> 2);
        let k = cache[key];
        if (k < 0) k = cache[key] = nearestIndex(r, g, b, colors);
        small[i] = packed[k];
        if (!c.dither) continue;
        // Floyd–Steinberg : l'erreur est répartie sur les voisins à venir
        const er = r - colors[k][0];
        const eg = g - colors[k][1];
        const eb = b - colors[k][2];
        const spread = (j: number, f: number) => {
          rgb[j * 3] += er * f;
          rgb[j * 3 + 1] += eg * f;
          rgb[j * 3 + 2] += eb * f;
        };
        if (x + 1 < s.cols) spread(i + 1, 7 / 16);
        if (y + 1 < s.rows) {
          if (x > 0) spread(i + s.cols - 1, 3 / 16);
          spread(i + s.cols, 5 / 16);
          if (x + 1 < s.cols) spread(i + s.cols + 1, 1 / 16);
        }
      }
    }
  }

  if (block === 1) return small;
  const out = new Uint32Array(width * height);
  for (let y = 0; y < height; y++) {
    const row = Math.floor(y / block) * s.cols;
    for (let x = 0; x < width; x++) {
      out[y * width + x] = small[row + Math.floor(x / block)];
    }
  }
  return out;
}
