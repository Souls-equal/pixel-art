import { exportPng, type Snapshot } from "./art";
import { fileSafeName, modelNameOf, textureNameOf, type Artwork } from "./library";
import { buildModel, encodeGlb, normalizeThickness, type ModelColorSource, type Thickness } from "./model3d";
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
  /** Modèles trop lourds pour Bloxd, laissés de côté (limite de 4 Mio) */
  heavy: number;
  /** Créations entièrement à 0 px d'épaisseur : texture seule, pas de modèle */
  flat: number;
  /** Créations sans nom (aucun fichier à écrire), ignorées */
  unnamed: number;
}

/**
 * Taille maximale d'un modèle pour Bloxd : au-delà, le jeu refuse le fichier
 * (« 4 models were not loaded … the limit is 4 MiB ») et garde ses modèles par
 * défaut. On ne les écrit donc pas, plutôt que de casser le pack.
 */
export const MAX_MODEL_BYTES = 4 * 1024 * 1024;

/** Création en cours d'édition : ses modifications ne sont pas encore enregistrées */
export interface PackLive {
  id: string;
  doc: Snapshot;
  thickness: Thickness;
}

/**
 * Un dessin prêt pour le pack. L'épaisseur est prise **telle quelle** : un
 * modèle volontairement plat (0 px partout) reste plat, il n'aura simplement
 * pas de `.glb`.
 */
const sourceOf = (
  doc: Snapshot,
  map: Thickness,
  modelName: string,
  textureName: string
): PackSource => ({ modelName, textureName, doc, thickness: map });

/**
 * Créations retenues pour le pack, dans l'ordre de la galerie.
 *
 * `live` remplace le contenu enregistré d'une création en cours d'édition :
 * on exporte ainsi le dessin tel qu'il est à l'écran, pas la dernière
 * sauvegarde automatique.
 */
export function packSources(
  artworks: Artwork[],
  live: PackLive | null = null
): PackSource[] {
  return artworks.map((art) =>
    art.id === live?.id
      ? sourceOf(live.doc, live.thickness, modelNameOf(art), textureNameOf(art))
      : sourceOf(
          art,
          normalizeThickness(art.thickness, art.width, art.height),
          modelNameOf(art),
          textureNameOf(art)
        )
  );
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
  /**
   * Écrire les modèles `.glb` : à `false`, l'archive ne contient que les
   * textures et Bloxd garde ses modèles par défaut — souvent plus jolis pour
   * les blocs, et jamais refusés pour leur taille.
   */
  models?: boolean;
  /** Taille maximale d'un modèle (par défaut la limite de Bloxd) */
  maxModelBytes?: number;
  /**
   * Ignorer les créations qui n'ont **aucun nom** (ni texture, ni modèle) :
   * elles donneraient `texture.png` / `model.glb` et rien d'exploitable.
   */
  skipUnnamed?: boolean;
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
  const withModels = options.models !== false;
  const maxModelBytes = options.maxModelBytes ?? MAX_MODEL_BYTES;
  const skipUnnamed = options.skipUnnamed !== false;
  let skipped = 0;
  let heavy = 0;
  let flat = 0;
  let unnamed = 0;

  for (const source of sources) {
    // Sans nom, rien à écrire : on ne fabrique pas de `texture.png` anonyme
    if (skipUnnamed && !source.textureName.trim() && !source.modelName.trim()) {
      unnamed++;
      continue;
    }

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

    // Pack « textures seules » : Bloxd garde ses modèles par défaut
    if (!withModels) continue;

    // Modèle entièrement plat : aucune case n'a de volume, donc pas de `.glb`
    if (!source.thickness.some((value) => value > 0)) {
      flat++;
      continue;
    }

    // Un dessin sans volume, ou trop dense pour MAX_BOXES, n'a pas de modèle
    const mesh = buildModel(source.doc, source.thickness, { cull: options.cull ?? true });
    if (mesh.stats.boxes === 0 || mesh.stats.truncated) {
      skipped++;
      continue;
    }
    const base = fileSafeName(source.modelName, "model");
    // Nom d'essai : il n'est réservé que si le modèle est finalement écrit
    const trial = uniqueName(base, new Set(models), ".glb");
    const glb = encodeGlb(mesh, trial, { colors: options.colors ?? "texture" });
    // Au-delà de 4 Mio, Bloxd refuse le modèle : la texture suffit, le jeu
    // reprend son propre modèle
    if (glb.byteLength > maxModelBytes) {
      heavy++;
      continue;
    }
    const modelName = uniqueName(base, models, ".glb");
    entries.push({ path: `${root}/models/${modelName}.glb`, data: new Uint8Array(glb) });
  }

  return {
    blob: createZip(entries),
    files: entries.map((entry) => entry.path),
    models: models.size,
    textures: textures.size,
    skipped,
    heavy,
    flat,
    unnamed,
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
