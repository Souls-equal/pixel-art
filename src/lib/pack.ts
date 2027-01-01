import { exportPng, type Snapshot } from "./art";
import { fileSafeName, type Artwork } from "./library";
import { buildModel, encodeGlb, normalizeThickness, type ModelColorSource, type Thickness } from "./model3d";
import { autoThickness } from "./relief";
import { createZip, type ZipEntry } from "./zip";

/**
 * Pack de textures et de modèles.
 *
 * Structure attendue par les packs de textures (dossier `default` du dépôt
 * `Bloxdy/texture-packs`) :
 *
 * ```
 * <pack>/
 *   textures/<textureName>.png
 *   models/<modelName>.glb
 * ```
 */
export interface PackSource {
  /** Nom du modèle (fichier `.glb`) */
  modelName: string;
  /** Nom de la texture (fichier `.png`) */
  textureName: string;
  doc: Snapshot;
  thickness: Thickness;
}

export interface PackReport {
  blob: Blob;
  /** Chemins réellement écrits dans l'archive */
  files: string[];
  /** Modèles écrits */
  models: number;
  /** Textures écrites */
  textures: number;
  /** Dessins sans modèle : sans volume, trop denses, ou PNG impossible */
  skipped: number;
}

/** Dessin en cours d'édition, avec les noms saisis dans le panneau 3D */
export interface PackCurrent {
  doc: Snapshot;
  thickness: Thickness;
  modelName: string;
  textureName: string;
}

/** Un dessin prêt pour le pack : volume déduit s'il manque */
const sourceOf = (
  doc: Snapshot,
  map: Thickness,
  modelName: string,
  textureName: string
): PackSource => ({
  modelName,
  textureName,
  doc,
  thickness: map.some((v) => v > 0) ? map : autoThickness(doc, { max: 5 }),
});

/**
 * Liste des créations du pack : le dessin courant en tête (avec les noms
 * choisis), puis toute la galerie — sans doubler la création en cours
 * d'édition, qui est déjà le dessin courant.
 */
export function collectPackSources(
  current: PackCurrent,
  artworks: Artwork[],
  editingId: string | null = null
): PackSource[] {
  return [
    sourceOf(current.doc, current.thickness, current.modelName, current.textureName),
    ...artworks
      .filter((art) => art.id !== editingId)
      .map((art) =>
        sourceOf(
          art,
          normalizeThickness(art.thickness, art.width, art.height),
          art.name,
          art.name
        )
      ),
  ];
}

export interface PackOptions {
  /** Nom du dossier racine dans l'archive */
  packName?: string;
  /** Couleurs du modèle : palette PNG intégrée ou couleurs par sommet */
  colors?: ModelColorSource;
  /** Fusion des faces cachées */
  cull?: boolean;
  /** Fond du PNG (`null` = transparent) */
  background?: string | null;
  /** Rendu PNG : remplaçable pour les tests */
  toPng?: (doc: Snapshot, background: string | null) => Promise<Uint8Array<ArrayBuffer> | null>;
}

const asBytes = async (blob: Blob) => new Uint8Array(await blob.arrayBuffer());

const defaultToPng = async (doc: Snapshot, background: string | null) => {
  const blob = await exportPng(doc, background);
  return blob ? asBytes(blob) : null;
};

/** Nom de fichier libre : ajoute `-2`, `-3`… si le nom est déjà pris */
function uniqueName(base: string, used: Set<string>, extension: string): string {
  let name = base;
  let suffix = 2;
  while (used.has(`${name}${extension}`.toLowerCase())) {
    name = `${base}-${suffix}`;
    suffix++;
  }
  used.add(`${name}${extension}`.toLowerCase());
  return name;
}

/**
 * Construit l'archive : une texture PNG par dessin, et un modèle `.glb` quand
 * le volume tient dans les limites (`MAX_BOXES`).
 */
export async function buildPack(
  sources: PackSource[],
  options: PackOptions = {}
): Promise<PackReport> {
  const toPng = options.toPng ?? defaultToPng;
  const root = fileSafeName(options.packName ?? "pixel-studio-pack", "pixel-studio-pack");
  const textures = new Set<string>();
  const models = new Set<string>();
  const entries: ZipEntry[] = [];
  let skipped = 0;

  for (const source of sources) {
    const png = await toPng(source.doc, options.background ?? null);
    if (!png) {
      skipped++;
      continue;
    }
    const textureName = uniqueName(
      fileSafeName(source.textureName, "texture"),
      textures,
      ".png"
    );
    entries.push({ path: `${root}/textures/${textureName}.png`, data: png });

    // Un dessin sans volume, ou trop dense pour MAX_BOXES, n'a pas de modèle
    const mesh = buildModel(source.doc, source.thickness, { cull: options.cull ?? true });
    if (mesh.stats.boxes === 0 || mesh.stats.truncated) {
      skipped++;
      continue;
    }
    const modelName = uniqueName(fileSafeName(source.modelName, "model"), models, ".glb");
    const glb = encodeGlb(mesh, modelName, { colors: options.colors ?? "texture" });
    entries.push({ path: `${root}/models/${modelName}.glb`, data: new Uint8Array(glb) });
  }

  return {
    blob: createZip(entries),
    files: entries.map((entry) => entry.path),
    models: models.size,
    textures: textures.size,
    skipped,
  };
}

/** Petit utilitaire : télécharge un blob sous un nom donné */
export function saveBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
