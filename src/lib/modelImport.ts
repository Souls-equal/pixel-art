import type { ModelMesh } from "./model3d";

/**
 * Import d'un modèle `.glb` comme **calque de référence** : on ne garde que la
 * géométrie, projetée à plat en gris derrière le dessin. Rien n'est exporté.
 */
export interface RefMesh {
  /** Sommets (x, y, z) après application des transformations des nœuds */
  positions: Float32Array;
  /** Triangles : trois index par face */
  triangles: Uint32Array;
}

const GLB_MAGIC = 0x46546c67; // "glTF"
const CHUNK_JSON = 0x4e4f534a; // "JSON"
const CHUNK_BIN = 0x004e4942; // "BIN\0"

type Mat4 = Float64Array;

const IDENTITY: Mat4 = new Float64Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);

/** Produit matriciel colonne-major (comme glTF) */
function multiply(a: Mat4, b: Mat4): Mat4 {
  const out = new Float64Array(16);
  for (let col = 0; col < 4; col++) {
    for (let row = 0; row < 4; row++) {
      let sum = 0;
      for (let k = 0; k < 4; k++) sum += a[k * 4 + row] * b[col * 4 + k];
      out[col * 4 + row] = sum;
    }
  }
  return out;
}

function fromArray(value: number[] | undefined): Mat4 | null {
  if (!Array.isArray(value) || value.length !== 16) return null;
  return new Float64Array(value);
}

/** Transformation d'un nœud : `matrix` ou translation / rotation / échelle */
function nodeMatrix(node: Record<string, unknown>): Mat4 {
  const matrix = fromArray(node.matrix as number[] | undefined);
  if (matrix) return matrix;
  const t = (node.translation as number[] | undefined) ?? [0, 0, 0];
  const r = (node.rotation as number[] | undefined) ?? [0, 0, 0, 1];
  const s = (node.scale as number[] | undefined) ?? [1, 1, 1];

  const [x, y, z, w] = r;
  const x2 = x + x;
  const y2 = y + y;
  const z2 = z + z;
  const xx = x * x2;
  const xy = x * y2;
  const xz = x * z2;
  const yy = y * y2;
  const yz = y * z2;
  const zz = z * z2;
  const wx = w * x2;
  const wy = w * y2;
  const wz = w * z2;

  return new Float64Array([
    (1 - (yy + zz)) * s[0], (xy + wz) * s[0], (xz - wy) * s[0], 0,
    (xy - wz) * s[1], (1 - (xx + zz)) * s[1], (yz + wx) * s[1], 0,
    (xz + wy) * s[2], (yz - wx) * s[2], (1 - (xx + yy)) * s[2], 0,
    t[0], t[1], t[2], 1,
  ]);
}

interface Gltf {
  json: Record<string, any>;
  bin: ArrayBuffer | null;
}

/** Lit le conteneur GLB (JSON + BIN) */
export function readGlb(buffer: ArrayBuffer): Gltf {
  const view = new DataView(buffer);
  if (buffer.byteLength < 20 || view.getUint32(0, true) !== GLB_MAGIC) {
    throw new Error("Fichier .glb illisible");
  }
  let offset = 12;
  let json: Record<string, any> | null = null;
  let bin: ArrayBuffer | null = null;
  while (offset + 8 <= buffer.byteLength) {
    const length = view.getUint32(offset, true);
    const type = view.getUint32(offset + 4, true);
    const data = buffer.slice(offset + 8, offset + 8 + length);
    if (type === CHUNK_JSON) json = JSON.parse(new TextDecoder().decode(data));
    else if (type === CHUNK_BIN) bin = data;
    offset += 8 + length + ((4 - (length % 4)) % 4);
  }
  if (!json) throw new Error("Fichier .glb illisible");
  return { json, bin };
}

/** Lit un accesseur (positions, index) sous forme de tableau plat */
function readAccessor(gltf: Gltf, index: number): { data: Float32Array; size: number } | null {
  const accessor = gltf.json.accessors?.[index];
  if (!accessor) return null;
  const bufferView = gltf.json.bufferViews?.[accessor.bufferView];
  if (!bufferView || !gltf.bin) return null;
  const size = (accessor.type as string) === "VEC3" ? 3 : (accessor.type as string) === "VEC2" ? 2 : 1;
  const component = accessor.componentType as number;
  const start = (bufferView.byteOffset ?? 0) + (accessor.byteOffset ?? 0);
  const count = accessor.count as number;
  const out = new Float32Array(count * size);
  const stride = bufferView.byteStride ?? 0;
  const view = new DataView(gltf.bin);
  const bytesPer = component === 5126 ? 4 : component === 5123 ? 2 : component === 5125 ? 4 : 1;

  for (let i = 0; i < count; i++) {
    const base = start + (stride ? i * stride : i * size * bytesPer);
    for (let c = 0; c < size; c++) {
      const at = base + c * bytesPer;
      if (at + bytesPer > view.byteLength) return { data: out, size };
      let value: number;
      if (component === 5126) value = view.getFloat32(at, true);
      else if (component === 5123) value = view.getUint16(at, true);
      else if (component === 5125) value = view.getUint32(at, true);
      else if (component === 5121) value = view.getUint8(at);
      else if (component === 5122) value = view.getInt16(at, true);
      else value = view.getInt32(at, true);
      out[i * size + c] = value;
    }
  }
  return { data: out, size };
}

/**
 * Extrait la géométrie d'un `.glb` : toutes les primitives triangulaires de
 * tous les nœuds, dans l'espace du modèle.
 */
export function parseGlb(buffer: ArrayBuffer): RefMesh {
  const gltf = readGlb(buffer);
  const json = gltf.json;
  if (json.extensionsRequired?.includes("KHR_draco_mesh_compression")) {
    throw new Error("Modèle compressé (Draco) : exportez-le sans compression");
  }
  if (!gltf.bin) throw new Error("Fichier .glb sans données binaires");

  const positions: number[] = [];
  const triangles: number[] = [];
  const nodes = (json.nodes ?? []) as Record<string, unknown>[];

  const visit = (index: number, parent: Mat4, depth: number) => {
    if (depth > 64) return;
    const node = nodes[index];
    if (!node) return;
    const world = multiply(parent, nodeMatrix(node));
    const meshIndex = node.mesh as number | undefined;
    if (meshIndex !== undefined) {
      const primitives = (json.meshes?.[meshIndex]?.primitives ?? []) as Record<string, any>[];
      for (const primitive of primitives) {
        if ((primitive.mode ?? 4) !== 4) continue; // seulement les triangles
        const attribute = primitive.attributes?.POSITION as number | undefined;
        if (attribute === undefined) continue;
        const pos = readAccessor(gltf, attribute);
        if (!pos || pos.size !== 3) continue;
        const base = positions.length / 3;
        for (let i = 0; i < pos.data.length; i += 3) {
          const x = pos.data[i];
          const y = pos.data[i + 1];
          const z = pos.data[i + 2];
          positions.push(
            world[0] * x + world[4] * y + world[8] * z + world[12],
            world[1] * x + world[5] * y + world[9] * z + world[13],
            world[2] * x + world[6] * y + world[10] * z + world[14]
          );
        }
        const count = pos.data.length / 3;
        const indices = primitive.indices as number | undefined;
        if (indices !== undefined) {
          const idx = readAccessor(gltf, indices);
          if (idx) for (let i = 0; i < idx.data.length; i++) triangles.push(base + idx.data[i]);
        } else {
          for (let i = 0; i < count; i++) triangles.push(base + i);
        }
      }
    }
    for (const child of (node.children as number[] | undefined) ?? []) visit(child, world, depth + 1);
  };

  const sceneIndex = (json.scene as number | undefined) ?? 0;
  const roots = (json.scenes?.[sceneIndex]?.nodes as number[] | undefined) ?? [];
  if (roots.length > 0) roots.forEach((root) => visit(root, IDENTITY, 0));
  else nodes.forEach((_, index) => visit(index, IDENTITY, 0));

  return { positions: new Float32Array(positions), triangles: new Uint32Array(triangles) };
}

/** Géométrie d'un maillage déjà construit par l'app (`buildModel`) */
export const refMeshFromModel = (mesh: ModelMesh): RefMesh => ({
  positions: Float32Array.from(mesh.positions),
  triangles: Uint32Array.from(mesh.indices),
});

export interface ReferenceOptions {
  /** Opacité du calque, de 0 à 1 */
  alpha?: number;
  /** Part de la toile occupée par le modèle (0–1) */
  fit?: number;
}

/**
 * Projette le modèle à plat (vue de face : x horizontal, y vertical, z en
 * profondeur) en niveaux de gris translucides, à la taille de la toile.
 * Un pixel plus proche est plus clair, ce qui laisse lire le relief.
 */
export function renderReference(
  mesh: RefMesh,
  width: number,
  height: number,
  options: ReferenceOptions = {}
): Uint8ClampedArray | null {
  const { positions, triangles } = mesh;
  if (positions.length < 9 || triangles.length < 3) return null;
  const fit = options.fit ?? 0.9;
  const alpha = Math.round((options.alpha ?? 0.42) * 255);

  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  let minZ = Infinity, maxZ = -Infinity;
  for (let i = 0; i < positions.length; i += 3) {
    minX = Math.min(minX, positions[i]);
    maxX = Math.max(maxX, positions[i]);
    minY = Math.min(minY, positions[i + 1]);
    maxY = Math.max(maxY, positions[i + 1]);
    minZ = Math.min(minZ, positions[i + 2]);
    maxZ = Math.max(maxZ, positions[i + 2]);
  }
  const spanX = Math.max(1e-6, maxX - minX);
  const spanY = Math.max(1e-6, maxY - minY);
  const scale = Math.min((width * fit) / spanX, (height * fit) / spanY);
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  const depth = Math.max(1e-6, maxZ - minZ);

  const screenX = (x: number) => (x - cx) * scale + width / 2;
  // glTF a Y vers le haut, la toile a Y vers le bas
  const screenY = (y: number) => height / 2 - (y - cy) * scale;

  const zbuf = new Float32Array(width * height).fill(-Infinity);
  const shade = new Float32Array(width * height);

  for (let t = 0; t < triangles.length; t += 3) {
    const a = triangles[t] * 3;
    const b = triangles[t + 1] * 3;
    const c = triangles[t + 2] * 3;
    if (a + 2 >= positions.length || b + 2 >= positions.length || c + 2 >= positions.length) continue;
    const ax = screenX(positions[a]);
    const ay = screenY(positions[a + 1]);
    const bx = screenX(positions[b]);
    const by = screenY(positions[b + 1]);
    const cx2 = screenX(positions[c]);
    const cy2 = screenY(positions[c + 1]);
    const area = (bx - ax) * (cy2 - ay) - (by - ay) * (cx2 - ax);
    if (Math.abs(area) < 1e-9) continue;

    const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx2)));
    const x1 = Math.min(width - 1, Math.ceil(Math.max(ax, bx, cx2)));
    const y0 = Math.max(0, Math.floor(Math.min(ay, by, cy2)));
    const y1 = Math.min(height - 1, Math.ceil(Math.max(ay, by, cy2)));

    for (let py = y0; py <= y1; py++) {
      for (let px = x0; px <= x1; px++) {
        const sx = px + 0.5;
        const sy = py + 0.5;
        const w0 = ((bx - sx) * (cy2 - sy) - (by - sy) * (cx2 - sx)) / area;
        const w1 = ((cx2 - sx) * (ay - sy) - (cy2 - sy) * (ax - sx)) / area;
        const w2 = 1 - w0 - w1;
        if (w0 < 0 || w1 < 0 || w2 < 0) continue;
        const z = w0 * positions[a + 2] + w1 * positions[b + 2] + w2 * positions[c + 2];
        const i = py * width + px;
        if (z <= zbuf[i]) continue;
        zbuf[i] = z;
        shade[i] = (z - minZ) / depth;
      }
    }
  }

  const out = new Uint8ClampedArray(width * height * 4);
  let filled = 0;
  for (let i = 0; i < width * height; i++) {
    if (zbuf[i] === -Infinity) continue;
    filled++;
    // 90 (arrière) → 210 (avant) : le relief reste lisible en gris
    const grey = 90 + shade[i] * 120;
    out[i * 4] = grey;
    out[i * 4 + 1] = grey;
    out[i * 4 + 2] = grey;
    out[i * 4 + 3] = alpha;
  }
  return filled > 0 ? out : null;
}
