import { emptyThickness, type Thickness } from "./model3d";
import type { Snapshot } from "./art";
import { openDatabase } from "./storage";

/**
 * Galerie des créations : chaque entrée garde le pixel art **et** sa carte
 * d'épaisseur, donc le modèle 3D est restaurable tel quel.
 *
 * IndexedDB plutôt que localStorage : les tableaux typés y sont stockés tels
 * quels, sans encodage, et une toile de 512 × 512 tient sans problème.
 */
/** Dossier de la galerie : range les créations par thème ou par projet */
export interface Folder {
  id: string;
  name: string;
  createdAt: number;
}

export interface Artwork extends Snapshot {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
  thickness?: Thickness;
  /** Dossier de rangement, `null` ou absent = sans dossier */
  folder?: string | null;
  /** Nom du fichier `.png` dans un pack de textures (défaut : le nom) */
  textureName?: string;
  /** Nom du fichier `.glb` dans un pack de textures (défaut : le nom) */
  modelName?: string;
}

const STORE = "artworks";
const FOLDER_STORE = "folders";

/** Repli en mémoire si IndexedDB est indisponible (navigation privée…) */
let memory: Artwork[] = [];
let folderMemory: Folder[] = [];
let storageBroken = false;

export const newArtworkId = () =>
  `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

/** Nettoyage d'un nom pour un fichier téléchargé */
/** Nom du fichier `.png` d'une création (le nom de la création par défaut) */
export const textureNameOf = (art: Artwork) => art.textureName?.trim() || art.name;

/** Nom du fichier `.glb` d'une création (le nom de la création par défaut) */
export const modelNameOf = (art: Artwork) => art.modelName?.trim() || art.name;

/** « Golden Sword » → « golden_sword » (espaces en tirets bas, minuscules) */
export const snakeName = (name: string) =>
  name
    .trim()
    .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
    .replace(/\s+/g, "_")
    .replace(/_+/g, "_")
    .toLowerCase();

/** « golden_sword » → « Golden Sword » (tirets bas en espaces, majuscules) */
export const titleName = (name: string) =>
  name
    .trim()
    .split(/[_\s]+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");

/** Le nom est-il déjà en minuscules (`golden_sword`, `ak-47`, `acorn`) ? */
export const isSnakeName = (name: string) => {
  const clean = name.trim();
  return clean.length > 1 && clean === snakeName(clean) && clean !== titleName(clean);
};

/** Bascule entre `golden_sword` et `Golden Sword` */
export const toggleNameFormat = (name: string) =>
  isSnakeName(name) ? titleName(name) : snakeName(name);

export const fileSafeName = (name: string, fallback = "pixel-art") =>
  name.trim().replace(/[\\/:*?"<>|]+/g, "-").replace(/\.(png|glb)$/i, "") || fallback;

export function artworkFrom(
  doc: Snapshot,
  thickness: Thickness,
  name: string,
  previous?: Artwork
): Artwork {
  const now = Date.now();
  return {
    id: previous?.id ?? newArtworkId(),
    name: name.trim() || "Sans titre",
    createdAt: previous?.createdAt ?? now,
    updatedAt: now,
    width: doc.width,
    height: doc.height,
    pixels: doc.pixels.slice() as Artwork["pixels"],
    thickness: thickness.slice() as Thickness,
    // Le rangement et les noms de fichiers suivent la création modifiée
    folder: previous?.folder ?? null,
    textureName: previous?.textureName,
    modelName: previous?.modelName,
  };
}

function normalize(item: Artwork): Artwork | null {
  if (!item || typeof item.id !== "string") return null;
  const width = Math.max(1, Math.round(item.width));
  const height = Math.max(1, Math.round(item.height));
  if (!item.pixels || item.pixels.length !== width * height) return null;
  const thickness =
    item.thickness && item.thickness.length === width * height
      ? item.thickness
      : emptyThickness(width, height);
  return { ...item, width, height, thickness };
}

/** Les entrées relues passent toujours par `normalize` (carte d'épaisseur reconstruite) */
function sorted(items: Artwork[]): Artwork[] {
  return items
    .map(normalize)
    .filter((a): a is Artwork => a !== null)
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function listArtworks(): Promise<Artwork[]> {
  if (storageBroken) return sorted(memory);
  try {
    const db = await openDatabase();
    const items = await new Promise<Artwork[]>((resolve, reject) => {
      const req = db.transaction(STORE).objectStore(STORE).getAll();
      req.onsuccess = () => resolve(req.result as Artwork[]);
      req.onerror = () => reject(req.error);
    });
    return sorted(items);
  } catch {
    storageBroken = true;
    return sorted(memory);
  }
}

export async function saveArtwork(artwork: Artwork): Promise<void> {
  memory = [artwork, ...memory.filter((a) => a.id !== artwork.id)];
  if (storageBroken) return;
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).put(artwork);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    storageBroken = true;
  }
}

export async function deleteArtwork(id: string): Promise<void> {
  memory = memory.filter((a) => a.id !== id);
  if (storageBroken) return;
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    storageBroken = true;
  }
}

/* ------------------------------------------------------------------ */
/*  Dossiers                                                           */
/* ------------------------------------------------------------------ */

export const newFolderId = () =>
  `d-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

const folderOrder = (a: Folder, b: Folder) =>
  a.name.localeCompare(b.name, "fr", { sensitivity: "base" }) || a.createdAt - b.createdAt;

export async function listFolders(): Promise<Folder[]> {
  if (storageBroken) return [...folderMemory].sort(folderOrder);
  try {
    const db = await openDatabase();
    const items = await new Promise<Folder[]>((resolve, reject) => {
      const req = db.transaction(FOLDER_STORE).objectStore(FOLDER_STORE).getAll();
      req.onsuccess = () => resolve(req.result as Folder[]);
      req.onerror = () => reject(req.error);
    });
    return items.sort(folderOrder);
  } catch {
    storageBroken = true;
    return [...folderMemory].sort(folderOrder);
  }
}

export async function saveFolder(folder: Folder): Promise<void> {
  folderMemory = [...folderMemory.filter((f) => f.id !== folder.id), folder].sort(folderOrder);
  if (storageBroken) return;
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(FOLDER_STORE, "readwrite");
      tx.objectStore(FOLDER_STORE).put(folder);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    storageBroken = true;
  }
}

/** Supprime un dossier : ses créations repassent en « Sans dossier » */
export async function deleteFolder(id: string): Promise<void> {
  folderMemory = folderMemory.filter((f) => f.id !== id);
  const moved = await moveArtworks(
    (await listArtworks()).filter((a) => a.folder === id).map((a) => a.id),
    null
  );
  void moved;
  if (storageBroken) return;
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(FOLDER_STORE, "readwrite");
      tx.objectStore(FOLDER_STORE).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    storageBroken = true;
  }
}

/**
 * Range des créations dans un dossier, en le créant s'il n'existe pas encore.
 * Sert aussi à ranger d'un coup les créations livrées avec l'app.
 */
export async function groupIntoFolder(name: string, ids: string[]): Promise<number> {
  if (ids.length === 0) return 0;
  const clean = name.trim();
  if (!clean) return 0;
  const folders = await listFolders();
  const known = folders.find((f) => f.name.toLowerCase() === clean.toLowerCase());
  const folder = known ?? { id: newFolderId(), name: clean, createdAt: Date.now() };
  if (!known) await saveFolder(folder);
  return moveArtworks(ids, folder.id);
}

/** Range des créations dans un dossier (`null` = sans dossier) */
export async function moveArtworks(ids: string[], folder: string | null): Promise<number> {
  const wanted = new Set(ids);
  const targets = (await listArtworks()).filter((a) => wanted.has(a.id));
  let moved = 0;
  for (const art of targets) {
    if ((art.folder ?? null) === folder) continue;
    await saveArtwork({ ...art, folder });
    moved++;
  }
  return moved;
}

/* ------------------------------------------------------------------ */
/*  Aperçus                                                            */
/* ------------------------------------------------------------------ */

/** Aperçu du pixel art : 1 case = 1 carré, agrandi sans lissage */
export function drawArtworkPreview(canvas: HTMLCanvasElement, artwork: Snapshot): boolean {
  const ctx = canvas.getContext("2d");
  if (!ctx) return false;
  const scale = Math.max(1, Math.floor(Math.min(canvas.width / artwork.width, canvas.height / artwork.height)));
  const w = artwork.width * scale;
  const h = artwork.height * scale;
  const left = Math.floor((canvas.width - w) / 2);
  const top = Math.floor((canvas.height - h) / 2);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingEnabled = false;
  const tile = document.createElement("canvas");
  tile.width = artwork.width;
  tile.height = artwork.height;
  tile
    .getContext("2d")!
    .putImageData(
      new ImageData(new Uint8ClampedArray(artwork.pixels.buffer.slice(0)), artwork.width, artwork.height),
      0,
      0
    );
  ctx.drawImage(tile, left, top, w, h);
  return true;
}

/**
 * Aperçu du volume : projection oblique des colonnes, éclairée par la pente
 * d'épaisseur. Rendu uniquement pour la vignette de la galerie.
 */
export function drawReliefPreview(
  canvas: HTMLCanvasElement,
  artwork: Snapshot,
  thickness: Thickness
): void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const size = canvas.width;
  const span = Math.max(artwork.width, artwork.height) + 4;
  const k = size / span;
  const maxT = 8;
  const shear = 0.5;
  const ox = size / 2 - (artwork.width * k) / 2 + 4;
  const oy = size / 2 - (artwork.height * k) / 2 - 3;
  const image = ctx.createImageData(size, size);

  const solid = (x: number, y: number) =>
    x >= 0 && y >= 0 && x < artwork.width && y < artwork.height
      ? artwork.pixels[y * artwork.width + x] !== 0
      : false;
  const thick = (x: number, y: number) =>
    x >= 0 && y >= 0 && x < artwork.width && y < artwork.height
      ? thickness[y * artwork.width + x]
      : 0;

  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let hit = -1;
      let wx = 0;
      let wy = 0;
      for (let z = maxT; z >= 0; z--) {
        const sx = Math.floor((px - ox) / k - z * shear + 0.5);
        const sy = Math.floor((py - oy) / k - z * shear + 0.5);
        if (!solid(sx, sy)) continue;
        const t = thick(sx, sy);
        if (t <= 0) continue;
        if (z <= Math.ceil(t)) {
          hit = z;
          wx = sx;
          wy = sy;
          break;
        }
      }
      if (hit < 0) continue;
      const rgb = artwork.pixels[wy * artwork.width + wx];
      const t = Math.max(1, thick(wx, wy));
      let shade: number;
      if (hit >= Math.ceil(t)) {
        const nx = (thick(wx - 1, wy) - thick(wx + 1, wy)) * 0.4;
        const ny = (thick(wx, wy - 1) - thick(wx, wy + 1)) * 0.4;
        const len = Math.hypot(nx, ny, 1);
        const lam = Math.max(0, (-nx * 0.45 - ny * 0.5 + 0.85) / len);
        shade = Math.min(1.08, 0.55 + 0.55 * lam);
      } else {
        shade = 0.3 + 0.3 * (hit / t);
      }
      const o = (py * size + px) * 4;
      const clampByte = (v: number) => Math.min(255, Math.max(0, Math.round(v)));
      image.data[o] = clampByte((rgb & 255) * shade);
      image.data[o + 1] = clampByte(((rgb >> 8) & 255) * shade);
      image.data[o + 2] = clampByte(((rgb >> 16) & 255) * shade);
      image.data[o + 3] = 255;
    }
  }
  ctx.clearRect(0, 0, size, size);
  ctx.putImageData(image, 0, 0);
}
