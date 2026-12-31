import type { Snapshot } from "./art";

/* ------------------------------------------------------------------ */
/*  Épaisseur par pixel                                                */
/* ------------------------------------------------------------------ */

export const MAX_THICKNESS = 16;
/** Au-delà, le maillage devient trop lourd pour l'aperçu */
export const MAX_BOXES = 20000;

/** Une valeur par pixel : 0 = plat, n = bloc de n pixels d'épaisseur */
export type Thickness = Uint8Array<ArrayBuffer>;

export const emptyThickness = (width: number, height: number): Thickness =>
  new Uint8Array(width * height);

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
  const next = emptyThickness(nextWidth, nextHeight);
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

const srgbToLinear = (c: number) =>
  c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;

const GLB_MAGIC = 0x46546c67;
const CHUNK_JSON = 0x4e4f534a;
const CHUNK_BIN = 0x004e4942;

/** Assemble un GLB autonome : un maillage, une primitive par couleur */
export function encodeGlb(mesh: ModelMesh, name = "modele"): ArrayBuffer {
  const views: Array<{
    buffer: number;
    byteOffset: number;
    byteLength: number;
    target?: number;
  }> = [];
  const accessors: Array<Record<string, unknown>> = [];
  const primitives: Array<Record<string, unknown>> = [];
  const materials: Array<Record<string, unknown>> = [];

  const size =
    mesh.positions.byteLength * 2 /* positions + normales */ + mesh.indices.byteLength;
  const bin = new Uint8Array(size);
  let offset = 0;

  const push = (data: Float32Array | Uint32Array, target: number) => {
    const bytes = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
    const byteOffset = offset;
    bin.set(bytes, offset);
    offset += bytes.byteLength;
    views.push({ buffer: 0, byteOffset, byteLength: bytes.byteLength, target });
    return views.length - 1;
  };

  mesh.primitives.forEach((p, material) => {
    const positions = mesh.positions.subarray(
      p.vertexStart * 3,
      (p.vertexStart + p.vertexCount) * 3
    );
    const normals = mesh.normals.subarray(
      p.vertexStart * 3,
      (p.vertexStart + p.vertexCount) * 3
    );
    const indices = new Uint32Array(p.indexCount);
    for (let i = 0; i < p.indexCount; i++) {
      indices[i] = mesh.indices[p.indexStart + i] - p.vertexStart;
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

    const positionView = push(positions, 34962 /* ARRAY_BUFFER */);
    const normalView = push(normals, 34962);
    const indexView = push(indices, 34963 /* ELEMENT_ARRAY_BUFFER */);

    accessors.push({
      bufferView: positionView,
      componentType: 5126 /* FLOAT */,
      count: p.vertexCount,
      type: "VEC3",
      min,
      max,
    });
    accessors.push({
      bufferView: normalView,
      componentType: 5126,
      count: p.vertexCount,
      type: "VEC3",
    });
    accessors.push({
      bufferView: indexView,
      componentType: 5125 /* UNSIGNED_INT */,
      count: p.indexCount,
      type: "SCALAR",
    });

    const [r, g, b] = [1, 3, 5].map((i) => srgbToLinear(parseInt(p.color.slice(i, i + 2), 16) / 255));
    materials.push({
      name: p.color,
      pbrMetallicRoughness: {
        baseColorFactor: [r, g, b, 1],
        metallicFactor: 0,
        roughnessFactor: 0.85,
      },
    });

    primitives.push({
      attributes: { POSITION: material * 3, NORMAL: material * 3 + 1 },
      indices: material * 3 + 2,
      material,
      mode: 4 /* TRIANGLES */,
    });
  });

  const json = JSON.stringify({
    asset: { version: "2.0", generator: "Pixel Studio" },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ name, mesh: 0 }],
    meshes: [{ name, primitives }],
    materials,
    accessors,
    bufferViews: views,
    buffers: [{ byteLength: offset }],
  });

  const jsonBytes = new TextEncoder().encode(json);
  const jsonPadded = Math.ceil(jsonBytes.length / 4) * 4;
  const binPadded = Math.ceil(offset / 4) * 4;
  const total = 12 + 8 + jsonPadded + 8 + binPadded;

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

  const binStart = 20 + jsonPadded;
  view.setUint32(binStart, binPadded, true);
  view.setUint32(binStart + 4, CHUNK_BIN, true);
  bytes.set(bin.subarray(0, offset), binStart + 8);

  return out;
}
