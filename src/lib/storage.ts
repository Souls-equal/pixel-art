import { hexToPixel, isValidHex, type Snapshot } from "./art";
import { BUILTIN_PALETTES, defaultMaterials, normalizeMaterials, type Material } from "./materials";
import type { Thickness } from "./model3d";

/** Dessin + carte d'épaisseur du modèle 3D */
export interface SavedDrawing extends Snapshot {
  thickness?: Thickness;
}

/* Le dessin va dans IndexedDB : localStorage est trop petit pour les grandes zones. */

const DB_NAME = "pixel-studio";
const STORE = "drawings";
/** Créations enregistrées dans la galerie */
const ARTWORKS = "artworks";
/** Dossiers de la galerie */
const FOLDERS = "folders";
const DB_VERSION = 3;
const KEY = "current";
const LEGACY_KEY = "pixel-studio-drawing";
const COLORS_KEY = "pixel-studio-colors";
/** Matériaux personnalisés (palettes des variantes) */
const MATERIALS_KEY = "pixel-studio-materials";

let connection: Promise<IDBDatabase> | null = null;

function connect(): Promise<IDBDatabase> {
  connection ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
      if (!db.objectStoreNames.contains(ARTWORKS)) {
        db.createObjectStore(ARTWORKS, { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains(FOLDERS)) {
        db.createObjectStore(FOLDERS, { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return connection;
}

/** Base ouverte une seule fois pour le dessin courant et la galerie */
export function openDatabase(): Promise<IDBDatabase> {
  return connect();
}

/** Dessin enregistré par la première version (grille carrée, couleurs en texte) */
function loadLegacy(): Snapshot | null {
  const raw = localStorage.getItem(LEGACY_KEY);
  if (!raw) return null;
  const data = JSON.parse(raw) as { size: number; pixels: Array<string | null> };
  if (!Array.isArray(data.pixels) || data.pixels.length !== data.size ** 2) return null;
  return {
    width: data.size,
    height: data.size,
    pixels: Uint32Array.from(data.pixels, (p) => (p && isValidHex(p) ? hexToPixel(p) : 0)),
  };
}

export async function loadDrawing(): Promise<SavedDrawing | null> {
  try {
    const db = await connect();
    const saved = await new Promise<SavedDrawing | undefined>((resolve, reject) => {
      const req = db.transaction(STORE).objectStore(STORE).get(KEY);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    if (saved && saved.pixels?.length === saved.width * saved.height) {
      // Une carte d'épaisseur de la mauvaise taille est ignorée
      if (saved.thickness && saved.thickness.length !== saved.width * saved.height) {
        delete saved.thickness;
      }
      return saved;
    }
    return loadLegacy();
  } catch {
    return null;
  }
}

export async function saveDrawing(s: SavedDrawing): Promise<void> {
  try {
    const db = await connect();
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put(s, KEY);
    tx.oncomplete = () => localStorage.removeItem(LEGACY_KEY);
  } catch {
    /* stockage indisponible (navigation privée) : le dessin reste en mémoire */
  }
}

export function loadCustomColors(): string[] {
  try {
    const data = JSON.parse(localStorage.getItem(COLORS_KEY) ?? "[]");
    return Array.isArray(data) ? data.filter((c) => typeof c === "string" && isValidHex(c)) : [];
  } catch {
    return [];
  }
}

export function saveCustomColors(colors: string[]) {
  try {
    localStorage.setItem(COLORS_KEY, JSON.stringify(colors));
  } catch {
    /* ignore */
  }
}

/* ---------------- Options du pack .zip ---------------- */

const PACK_MODELS_KEY = "pixel-studio-pack-models";

/** Le pack contient-il les modèles `.glb` ? (par défaut oui) */
export function loadPackModels(): boolean {
  try {
    return localStorage.getItem(PACK_MODELS_KEY) !== "0";
  } catch {
    return true;
  }
}

export function savePackModels(include: boolean) {
  try {
    localStorage.setItem(PACK_MODELS_KEY, include ? "1" : "0");
  } catch {
    /* ignore */
  }
}

/* ---------------- Matériaux des variantes ---------------- */

/** Version du format enregistré : la 2 a ajouté les couleurs classiques */
const MATERIALS_VERSION = 2;
const MATERIALS_VERSION_KEY = "pixel-studio-materials-version";

/**
 * Palettes du joueur, enregistrées dans le navigateur. Une entrée illisible ou
 * vide est ignorée : on retombe alors sur les palettes livrées.
 *
 * Un enregistrement d'avant les couleurs classiques les reçoit une fois (les
 * palettes livrées absentes sont ajoutées) ; ensuite une palette supprimée le
 * reste, la version étant notée.
 */
export function loadMaterials(): Material[] {
  try {
    const list = normalizeMaterials(JSON.parse(localStorage.getItem(MATERIALS_KEY) ?? "null"));
    if (list) {
      const version = Number(localStorage.getItem(MATERIALS_VERSION_KEY) ?? 0);
      if (version >= MATERIALS_VERSION) return list;
      // Migration : on complète avec les palettes livrées manquantes
      const known = new Set(list.map((m) => m.id));
      const merged = [
        ...list,
        ...BUILTIN_PALETTES.filter((m) => !known.has(m.id)).map((m) => ({ ...m, colors: [...m.colors] })),
      ];
      saveMaterials(merged);
      return merged;
    }
  } catch {
    /* stockage refusé ou contenu illisible */
  }
  return defaultMaterials();
}

export function saveMaterials(materials: Material[]) {
  try {
    localStorage.setItem(MATERIALS_KEY, JSON.stringify(materials));
    localStorage.setItem(MATERIALS_VERSION_KEY, String(MATERIALS_VERSION));
  } catch {
    /* ignore */
  }
}
