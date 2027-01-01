import type { Snapshot } from "./art";

/* ------------------------------------------------------------------ */
/*  Épaisseur par pixel                                                */
/* ------------------------------------------------------------------ */

export const MAX_THICKNESS = 16;
/** Au-delà, le maillage devient trop lourd pour l'aperçu */
export const MAX_BOXES = 20000;

/** Une valeur par pixel : 0 = aucun volume, n = bloc de n pixels d'épaisseur */
export type Thickness = Uint8Array<ArrayBuffer>;

/**
 * Épaisseur minimale : **0**, c'est-à-dire aucun volume. Un pixel coloré peut
 * donc être plat, et un modèle entièrement à 0 n'a pas de `.glb` dans le pack
 * (la texture suffit, Bloxd garde son modèle).
 */
export const MIN_THICKNESS = 0;
/** Valeur d'un pixel qui n'a pas encore d'épaisseur : 1 px partout */
export const DEFAULT_THICKNESS = 1;

/** Carte d'épaisseur neuve : tout le modèle à 1 px */
export const defaultThickness = (width: number, height: number): Thickness =>
  new Uint8Array(width * height).fill(DEFAULT_THICKNESS);

/** Alias historique */
export const emptyThickness = defaultThickness;

/**
 * Carte d'épaisseur utilisable pour un dessin : celle fournie dès qu'elle a la
 * bonne taille — **même entièrement à 0**, pour respecter un modèle volontairement
 * plat. Un dessin qui n'en a pas (anciennes sauvegardes) repart à 1 px partout.
 */
export function normalizeThickness(
  source: Thickness | null | undefined,
  width: number,
  height: number
): Thickness {
  if (source && source.length === width * height) return source;
  return defaultThickness(width, height);
}

export function sameThickness(a: Thickness, b: Thickness): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

/** Redimensionne la carte d'épaisseur comme le dessin (recadrage ou mise à l'échelle) */
export function resizeThickness(
  source: Thickness,
  width: number,
  height: number,
  nextWidth: number,
  nextHeight: number,
  mode: "crop" | "scale"
): Thickness {
  const next = defaultThickness(nextWidth, nextHeight);
  const ox = Math.floor((nextWidth - width) / 2);
  const oy = Math.floor((nextHeight - height) / 2);
  for (let y = 0; y < nextHeight; y++) {
    for (let x = 0; x < nextWidth; x++) {
      const sx = mode === "scale" ? Math.floor(((x + 0.5) * width) / nextWidth) : x - ox;
      const sy = mode === "scale" ? Math.floor(((y + 0.5) * height) / nextHeight) : y - oy;
      if (sx >= 0 && sy >= 0 && sx < width && sy < height) {
        next[y * nextWidth + x] = source[sy * width + sx];
      }
    }
  }
  return next;
}

/* ------------------------------------------------------------------ */
/*  Maillage                                                           */
/* ------------------------------------------------------------------ */

export interface ModelPrimitive {
  /** Couleur des faces, en hexadécimal */
  color: string;
  vertexStart: number;
  vertexCount: number;
  indexStart: number;
  indexCount: number;
}

export interface ModelMesh {
  positions: Float32Array;
  normals: Float32Array;
  /** Couleurs sRGB par sommet, pour l'aperçu */
  colors: Float32Array;
  /** Indices globaux (aperçu) ; l'export GLB les rend relatifs à chaque primitive */
  indices: Uint32Array;
  primitives: ModelPrimitive[];
  stats: {
    /** Pixels effectivement extrudés */
    boxes: number;
    triangles: number;
    /** Tous les pixels ne sont pas représentés (modèle trop dense) */
    truncated: boolean;
    /** Épaisseur maximale rencontrée */
    maxThickness: number;
  };
  bounds: { min: [number, number, number]; max: [number, number, number] };
}

type Vec3 = [number, number, number];

/** Les six faces d'un bloc : normale, puis coins dans le sens antihoraire vu de l'extérieur */
const FACES: Array<{ normal: Vec3; corners: Array<[number, number, number]> }> = [
  // +X
  { normal: [1, 0, 0], corners: [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]] },
  // -X
  { normal: [-1, 0, 0], corners: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]] },
  // +Y
  { normal: [0, 1, 0], corners: [[0, 1, 0], [0, 1, 1], [1, 1, 1], [1, 1, 0]] },
  // -Y
  { normal: [0, -1, 0], corners: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]] },
  // +Z
  { normal: [0, 0, 1], corners: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]] },
  // -Z
  { normal: [0, 0, -1], corners: [[0, 0, 0], [0, 1, 0], [1, 1, 0], [1, 0, 0]] },
];

const hexOf = (rgb: number) =>
  `#${[rgb & 255, (rgb >> 8) & 255, (rgb >> 16) & 255]
    .map((v) => v.toString(16).padStart(2, "0"))
    .join("")}`;

/**
 * Chaque pixel coloré ayant une épaisseur devient un bloc centré sur le plan
 * de l'image : l'épaisseur 3 donne un volume de 3 unités, de −1,5 à +1,5.
 */
export function buildModel(
  doc: Snapshot,
  thickness: Thickness,
  options: { cull?: boolean } = {}
): ModelMesh {
  const { width, height, pixels } = doc;
  const cull = options.cull ?? true;

  const thickAt = (i: number) => Math.min(MAX_THICKNESS, thickness[i] ?? 0);
  const solidAt = (i: number) => pixels[i] !== 0 && thickAt(i) > 0;
  const solidXY = (x: number, y: number) =>
    x >= 0 && y >= 0 && x < width && y < height && solidAt(y * width + x);
  const thickXY = (x: number, y: number) => thickAt(y * width + x);

  // Regroupe les pixels par couleur : une primitive (et un matériau) par couleur
  const groups = new Map<number, number[]>();
  let maxThickness = 0;
  let truncated = false;
  let boxes = 0;

  for (let i = 0; i < pixels.length; i++) {
    if (!solidAt(i)) continue;
    if (boxes >= MAX_BOXES) {
      truncated = true;
      break;
    }
    boxes++;
    const t = thickAt(i);
    if (t > maxThickness) maxThickness = t;
    const rgb = pixels[i] & 0xffffff;
    const group = groups.get(rgb);
    if (group) group.push(i);
    else groups.set(rgb, [i]);
  }

  /** Faces conservées d'un pixel, selon ses voisins */
  const visibleFaces = (i: number) => {
    const keep: boolean[] = [];
    const x = i % width;
    const y = (i - x) / width;
    const t = thickAt(i);
    const hidden = (nx: number, ny: number) =>
      cull && solidXY(nx, ny) && thickXY(nx, ny) >= t;
    keep[0] = !hidden(x + 1, y);
    keep[1] = !hidden(x - 1, y);
    keep[2] = !hidden(x, y - 1);
    keep[3] = !hidden(x, y + 1);
    keep[4] = true;
    keep[5] = true;
    return keep;
  };

  // Comptage pour allouer des tableaux exacts
  let faces = 0;
  for (const group of groups.values()) {
    for (const i of group) faces += visibleFaces(i).filter(Boolean).length;
  }

  const empty: ModelMesh = {
    positions: new Float32Array(0),
    normals: new Float32Array(0),
    colors: new Float32Array(0),
    indices: new Uint32Array(0),
    primitives: [],
    stats: { boxes: 0, triangles: 0, truncated, maxThickness: 0 },
    bounds: { min: [-width / 2, -height / 2, 0], max: [width / 2, height / 2, 0] },
  };
  if (faces === 0) return empty;

  const vertexCount = faces * 4;
  const positions = new Float32Array(vertexCount * 3);
  const normals = new Float32Array(vertexCount * 3);
  const colors = new Float32Array(vertexCount * 3);
  const indices = new Uint32Array(faces * 6);
  const primitives: ModelPrimitive[] = [];

  let vertex = 0;
  let index = 0;

  for (const [rgb, group] of groups) {
    const vertexStart = vertex;
    const indexStart = index;
    const r = (rgb & 255) / 255;
    const g = ((rgb >> 8) & 255) / 255;
    const b = ((rgb >> 16) & 255) / 255;

    for (const i of group) {
      const x = i % width;
      const y = (i - x) / width;
      const t = thickAt(i);
      const z0 = -t / 2;
      const z1 = t / 2;
      const x0 = x - width / 2;
      const y0 = height / 2 - y - 1;
      const point = (c: [number, number, number]): Vec3 => [
        x0 + c[0],
        y0 + c[1],
        c[2] === 0 ? z0 : z1,
      ];

      const keep = visibleFaces(i);
      FACES.forEach((face, f) => {
        if (!keep[f]) return;
        const base = vertex;
        for (const c of face.corners) {
          const p = point(c);
          positions[vertex * 3] = p[0];
          positions[vertex * 3 + 1] = p[1];
          positions[vertex * 3 + 2] = p[2];
          normals[vertex * 3] = face.normal[0];
          normals[vertex * 3 + 1] = face.normal[1];
          normals[vertex * 3 + 2] = face.normal[2];
          colors[vertex * 3] = r;
          colors[vertex * 3 + 1] = g;
          colors[vertex * 3 + 2] = b;
          vertex++;
        }
        indices[index++] = base;
        indices[index++] = base + 1;
        indices[index++] = base + 2;
        indices[index++] = base;
        indices[index++] = base + 2;
        indices[index++] = base + 3;
      });
    }

    primitives.push({
      color: hexOf(rgb),
      vertexStart,
      vertexCount: vertex - vertexStart,
      indexStart,
      indexCount: index - indexStart,
    });
  }

  return {
    positions,
    normals,
    colors,
    indices,
    primitives: primitives.filter((p) => p.indexCount > 0),
    stats: { boxes, triangles: indices.length / 3, truncated, maxThickness },
    bounds: boundsOf(positions, width, height, maxThickness),
  };
}

function boundsOf(
  positions: Float32Array,
  width: number,
  height: number,
  maxThickness: number
): ModelMesh["bounds"] {
  if (positions.length === 0) {
    return { min: [-width / 2, -height / 2, 0], max: [width / 2, height / 2, 0] };
  }
  const min: Vec3 = [Infinity, Infinity, Infinity];
  const max: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < positions.length; i += 3) {
    for (let a = 0; a < 3; a++) {
      const v = positions[i + a];
      if (v < min[a]) min[a] = v;
      if (v > max[a]) max[a] = v;
    }
  }
  // Le volume est centré en Z : on garde la symétrie même si une face manque
  const half = Math.max(maxThickness / 2, Math.abs(min[2]), Math.abs(max[2]));
  min[2] = -half;
  max[2] = half;
  return { min, max };
}

/* ------------------------------------------------------------------ */
/*  Export glTF binaire (.glb)                                         */
/* ------------------------------------------------------------------ */

const srgbToLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);

const GLB_MAGIC = 0x46546c67;
const CHUNK_JSON = 0x4e4f534a;
const CHUNK_BIN = 0x004e4942;

/** Couleurs du modèle exporté */
export type ModelColorSource =
  /** Une seule texture (palette) intégrée : 1 matériau, compatible « 8 max » */
  | "texture"
  /** Une couleur par sommet : 1 matériau, aucun fichier image */
  | "vertex";

export interface GlbOptions {
  colors?: ModelColorSource;
}

/* ---------------- PNG minimal (blocs « stored », sans compression) ---------------- */

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function adler32(bytes: Uint8Array): number {
  let a = 1;
  let b = 0;
  for (let i = 0; i < bytes.length; i++) {
    a = (a + bytes[i]) % 65521;
    b = (b + a) % 65521;
  }
  return ((b << 16) | a) >>> 0;
}

/**
 * PNG RGBA 8 bits : les blocs zlib sont écrits sans compression (valide et
 * minuscule pour une palette de quelques dizaines de pixels).
 */
export function encodePng(width: number, height: number, rgba: Uint8Array): Uint8Array {
  const raw = new Uint8Array(height * (1 + width * 4));
  for (let y = 0; y < height; y++) {
    const row = y * (1 + width * 4);
    raw[row] = 0; // filtre « None »
    raw.set(rgba.subarray(y * width * 4, (y + 1) * width * 4), row + 1);
  }

  // Flux zlib : en-tête + blocs stored + Adler-32
  const blocks = Math.max(1, Math.ceil(raw.length / 65535));
  const zlib = new Uint8Array(2 + raw.length + blocks * 5 + 4);
  zlib[0] = 0x78;
  zlib[1] = 0x01;
  let at = 2;
  for (let b = 0; b < blocks; b++) {
    const from = b * 65535;
    const len = Math.min(65535, raw.length - from);
    zlib[at++] = b === blocks - 1 ? 1 : 0;
    zlib[at++] = len & 255;
    zlib[at++] = (len >> 8) & 255;
    zlib[at++] = ~len & 255;
    zlib[at++] = (~len >> 8) & 255;
    zlib.set(raw.subarray(from, from + len), at);
    at += len;
  }
  new DataView(zlib.buffer).setUint32(at, adler32(raw), false);
  at += 4;

  const chunk = (type: string, data: Uint8Array) => {
    const out = new Uint8Array(12 + data.length);
    const view = new DataView(out.buffer);
    view.setUint32(0, data.length, false);
    for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
    out.set(data, 8);
    view.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)), false);
    return out;
  };

  const ihdr = new Uint8Array(13);
  const ihdrView = new DataView(ihdr.buffer);
  ihdrView.setUint32(0, width, false);
  ihdrView.setUint32(4, height, false);
  ihdr[8] = 8; // 8 bits par canal
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const parts = [
    new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("IDAT", zlib.subarray(0, at)),
    chunk("IEND", new Uint8Array(0)),
  ];
  const total = parts.reduce((n, part) => n + part.length, 0);
  const png = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    png.set(part, offset);
    offset += part.length;
  }
  return png;
}

/* ---------------- Assemblage du GLB ---------------- */

const nextPowerOfTwo = (v: number) => {
  let n = 1;
  while (n < v) n *= 2;
  return n;
};

interface BufferView {
  buffer: number;
  byteOffset: number;
  byteLength: number;
  target?: number;
  name?: string;
}

/** Assemble un GLB autonome : un maillage, **un seul matériau** */
export function encodeGlb(
  mesh: ModelMesh,
  name = "modele",
  options: GlbOptions = {}
): ArrayBuffer {
  const mode = options.colors ?? "texture";
  const views: BufferView[] = [];
  const accessors: Array<Record<string, unknown>> = [];

  const vertexCount = mesh.positions.length / 3;
  const chunks: Uint8Array[] = [];
  let offset = 0;

  const push = (bytes: Uint8Array, target?: number) => {
    // Chaque vue commence sur 4 octets : aligne aussi les index 16 bits
    const pad = (4 - (offset % 4)) % 4;
    if (pad) {
      chunks.push(new Uint8Array(pad));
      offset += pad;
    }
    chunks.push(bytes);
    views.push({ buffer: 0, byteOffset: offset, byteLength: bytes.byteLength, target });
    offset += bytes.byteLength;
    return views.length - 1;
  };

  const bytesOf = (data: Float32Array | Uint32Array | Uint16Array | Uint8Array) =>
    new Uint8Array(data.buffer, data.byteOffset, data.byteLength);

  const json: Record<string, unknown> = {
    asset: { version: "2.0", generator: "Pixel Studio" },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ name, ...(vertexCount > 0 ? { mesh: 0 } : {}) }],
  };

  if (vertexCount > 0) {
    const min: Vec3 = [Infinity, Infinity, Infinity];
    const max: Vec3 = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < mesh.positions.length; i += 3) {
      for (let a = 0; a < 3; a++) {
        const v = mesh.positions[i + a];
        if (v < min[a]) min[a] = v;
        if (v > max[a]) max[a] = v;
      }
    }

    const positionView = push(bytesOf(mesh.positions), 34962);
    const normalView = push(bytesOf(mesh.normals), 34962);
    const attributes: Record<string, number> = {
      POSITION: 0,
      NORMAL: 1,
    };
    accessors.push({
      bufferView: positionView,
      componentType: 5126,
      count: vertexCount,
      type: "VEC3",
      min,
      max,
    });
    accessors.push({
      bufferView: normalView,
      componentType: 5126,
      count: vertexCount,
      type: "VEC3",
    });

    const materials: Array<Record<string, unknown>> = [];
    const images: Array<Record<string, unknown>> = [];
    const textures: Array<Record<string, unknown>> = [];
    const samplers: Array<Record<string, unknown>> = [];

    if (mode === "vertex") {
      // Couleurs par sommet (linéaires, comme l'exige glTF)
      const colors = new Float32Array(mesh.colors.length);
      for (let i = 0; i < colors.length; i++) colors[i] = srgbToLinear(mesh.colors[i]);
      const view = push(bytesOf(colors), 34962);
      attributes.COLOR_0 = accessors.length;
      accessors.push({ bufferView: view, componentType: 5126, count: vertexCount, type: "VEC3" });
      materials.push({
        name,
        pbrMetallicRoughness: {
          baseColorFactor: [1, 1, 1, 1],
          metallicFactor: 0,
          roughnessFactor: 0.9,
        },
      });
    } else {
      // Une palette dans une texture : un seul matériau, couleurs exactes
      const palette = mesh.primitives.map((p) => parseInt(p.color.slice(1), 16));
      const side = Math.max(4, nextPowerOfTwo(Math.ceil(Math.sqrt(palette.length))));
      const rgba = new Uint8Array(side * side * 4).fill(255);
      for (let y = 0; y < side; y++) {
        for (let x = 0; x < side; x++) {
          const index = y * side + x;
          const rgb = palette[Math.min(index, palette.length - 1)] ?? 0;
          const o = (y * side + x) * 4;
          rgba[o] = (rgb >> 16) & 255;
          rgba[o + 1] = (rgb >> 8) & 255;
          rgba[o + 2] = rgb & 255;
          rgba[o + 3] = 255;
        }
      }

      // Chaque sommet pointe au centre de la case de sa couleur
      const uv = new Float32Array(vertexCount * 2);
      mesh.primitives.forEach((p, index) => {
        const cellX = index % side;
        const cellY = Math.floor(index / side);
        const u = (cellX + 0.5) / side;
        const v = (cellY + 0.5) / side;
        const end = Math.min(vertexCount, p.vertexStart + p.vertexCount);
        for (let i = p.vertexStart; i < end; i++) {
          uv[i * 2] = u;
          uv[i * 2 + 1] = v;
        }
      });

      const uvView = push(bytesOf(uv), 34962);
      attributes.TEXCOORD_0 = accessors.length;
      accessors.push({ bufferView: uvView, componentType: 5126, count: vertexCount, type: "VEC2" });

      const png = encodePng(side, side, rgba);
      const imageView = push(png, undefined);
      images.push({ bufferView: imageView, mimeType: "image/png", name: `${name}-palette` });
      // Filtrage au plus proche : une case = une couleur, aucun mélange
      samplers.push({ magFilter: 9728, minFilter: 9728, wrapS: 33071, wrapT: 33071 });
      textures.push({ sampler: 0, source: 0, name: `${name}-palette` });
      materials.push({
        name,
        pbrMetallicRoughness: {
          baseColorFactor: [1, 1, 1, 1],
          baseColorTexture: { index: 0 },
          metallicFactor: 0,
          roughnessFactor: 0.9,
        },
      });
    }

    const wide = vertexCount > 65535;
    const indices = wide ? mesh.indices : Uint16Array.from(mesh.indices);
    const indexView = push(bytesOf(indices), 34963);
    const indexAccessor = accessors.length;
    accessors.push({
      bufferView: indexView,
      componentType: wide ? 5125 : 5123,
      count: indices.length,
      type: "SCALAR",
    });

    json.meshes = [
      {
        name,
        primitives: [
          {
            attributes,
            indices: indexAccessor,
            material: 0,
            mode: 4,
          },
        ],
      },
    ];
    json.materials = materials;
    if (images.length) {
      json.images = images;
      json.textures = textures;
      json.samplers = samplers;
    }
  }

  const binLength = offset;
  const binPadded = Math.ceil(binLength / 4) * 4;

  const body: Record<string, unknown> = {
    ...json,
    accessors,
    bufferViews: views,
    buffers: [{ byteLength: binPadded }],
  };
  const jsonBytes = new TextEncoder().encode(JSON.stringify(body));
  const jsonPadded = Math.ceil(jsonBytes.length / 4) * 4;
  const total = 12 + 8 + jsonPadded + (binLength > 0 ? 8 + binPadded : 0);

  const out = new ArrayBuffer(total);
  const view = new DataView(out);
  const bytes = new Uint8Array(out);

  view.setUint32(0, GLB_MAGIC, true);
  view.setUint32(4, 2, true);
  view.setUint32(8, total, true);

  view.setUint32(12, jsonPadded, true);
  view.setUint32(16, CHUNK_JSON, true);
  bytes.set(jsonBytes, 20);
  bytes.fill(0x20, 20 + jsonBytes.length, 20 + jsonPadded);

  if (binLength > 0) {
    const binStart = 20 + jsonPadded;
    view.setUint32(binStart, binPadded, true);
    view.setUint32(binStart + 4, CHUNK_BIN, true);
    let at = binStart + 8;
    for (const chunk of chunks) {
      bytes.set(chunk, at);
      at += chunk.length;
    }
  }

  return out;
}
