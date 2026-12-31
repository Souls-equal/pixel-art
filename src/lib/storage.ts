import { hexToPixel, isValidHex, type Snapshot } from "./art";

/* Le dessin va dans IndexedDB : localStorage est trop petit pour les grandes zones. */

const DB_NAME = "pixel-studio";
const STORE = "drawings";
const KEY = "current";
const LEGACY_KEY = "pixel-studio-drawing";
const COLORS_KEY = "pixel-studio-colors";

let connection: Promise<IDBDatabase> | null = null;

function connect(): Promise<IDBDatabase> {
  connection ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return connection;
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

export async function loadDrawing(): Promise<Snapshot | null> {
  try {
    const db = await connect();
    const saved = await new Promise<Snapshot | undefined>((resolve, reject) => {
      const req = db.transaction(STORE).objectStore(STORE).get(KEY);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    if (saved && saved.pixels?.length === saved.width * saved.height) return saved;
    return loadLegacy();
  } catch {
    return null;
  }
}

export async function saveDrawing(s: Snapshot): Promise<void> {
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
