import {
  useCallback,
  useDeferredValue,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  Box,
  Check,
  Grid3x3,
  ImagePlus,
  Languages,
  Library,
  Maximize,
  Pencil,
  Minus,
  Plus,
  TriangleAlert,
} from "lucide-react";
import PixelCanvas from "./components/PixelCanvas";
import Toolbar from "./components/Toolbar";
import LibraryDialog from "./components/LibraryDialog";
import SelectionBar from "./components/SelectionBar";
import { artworkFrom, groupIntoFolder, listArtworks, saveArtwork, type Artwork } from "./lib/library";
import SidePanel from "./components/SidePanel";
import ImportDialog from "./components/ImportDialog";
import ModelPreview from "./components/ModelPreview";
import ModelPanel from "./components/ModelPanel";
import {
  MAX_BRUSH,
  MAX_SIZE,
  TEMPLATES,
  clamp,
  floodFill,
  countValue,
  outlinePixels,
  replaceSimilarColors,
  replaceValue,
  similarColorMask,
  hexToPixel,
  paint,
  pixelToHex,
  resizeSnapshot,
  samePixels,
  templateToPixels,
  traceLine,
  traceShape,
  type ArtTemplate,
  type ResizeMode,
  type Snapshot,
  type Tool,
} from "./lib/art";
import { loadImportSource, type ImportSource } from "./lib/importImage";
import { parseGlb, renderReference, type RefMesh } from "./lib/modelImport";
import {
  MAX_THICKNESS,
  buildModel,
  emptyThickness,
  MIN_THICKNESS,
  normalizeThickness,
  resizeThickness,
  sameThickness,
  type Thickness,
} from "./lib/model3d";
import { autoThickness, offsetThickness } from "./lib/relief";
import { TRANSFORM_LABELS, transformScene, type TransformOp } from "./lib/transform";
// TEMPORAIRE : les neuf épées ajoutées à la galerie au démarrage
import { seedSwordArtworks } from "./lib/swordSeeds";
// Les douze textures de matériaux (512 × 512) ajoutées à la galerie
import { seedTextureArtworks } from "./lib/textureSeeds";
import {
  contentBox,
  cutRelief,
  stickRelief,
  type ReliefStamp,
} from "./lib/reliefClipboard";
import {
  loadCustomColors,
  loadDrawing,
  loadMaterials,
  saveCustomColors,
  saveDrawing,
  saveMaterials,
  type SavedDrawing,
} from "./lib/storage";
import { useI18n } from "./lib/i18n";
import {
  copySelection,
  eraseSelection,
  fragmentCount,
  insideSelection,
  moveSelection,
  selectionFromColor,
  selectionFromRect,
  shiftSelection,
  type Fragment,
  type PasteMode,
  type Selection,
} from "./lib/selection";
import {
  appliedMaterials,
  defaultMaterials,
  countMask,
  materialById,
  recolorFragment,
  type Material,
  type ProtectMask,
} from "./lib/materials";
import {
  clampFragment,
  fragmentSelection,
  insideFragment,
  mergeFragment,
  moveFragment,
  transformFragment,
  transformSelectionContent,
  type FloatingObject,
} from "./lib/floating";
import { cn } from "./utils/cn";

const FIRST_DRAWING: Snapshot = {
  width: 32,
  height: 32,
  pixels: templateToPixels(TEMPLATES[0], 32, 32),
};

const SHORTCUTS: Record<string, Tool> = {
  b: "pencil",
  e: "eraser",
  g: "fill",
  i: "picker",
  c: "replace",
  t: "outline",
  l: "line",
  r: "rectangle",
  o: "circle",
  h: "pan",
  k: "wand",
};

/**
 * Range une seule fois les créations livrées avec l'app dans des dossiers
 * (« Épées », « Textures »), pour que la galerie soit déjà organisée.
 */
const FOLDERS_KEY = "pixel-studio:folders-v1";
async function fileSeededArtworks(): Promise<number> {
  try {
    if (localStorage.getItem(FOLDERS_KEY)) return 0;
  } catch {
    /* stockage refusé */
  }
  const arts = await listArtworks();
  const swords = arts.filter((a) => a.id.startsWith("sword-") && !a.folder).map((a) => a.id);
  const textures = arts.filter((a) => a.id.startsWith("texture-") && !a.folder).map((a) => a.id);
  let filed = 0;
  if (swords.length > 0) filed += await groupIntoFolder("Épées", swords);
  if (textures.length > 0) filed += await groupIntoFolder("Textures", textures);
  try {
    localStorage.setItem(FOLDERS_KEY, "1");
  } catch {
    /* sans stockage local, le drapeau ne sert à rien */
  }
  return filed;
}

/* ---------------- Historique ---------------- */

interface Scene {
  doc: Snapshot;
  thickness: Thickness;
}

interface History {
  past: Scene[];
  future: Scene[];
}

const MAX_STEPS = 80;
const MAX_HISTORY_PIXELS = 50_000_000;

/**
 * Oublie les étapes les plus anciennes quand l'historique devient trop lourd :
 * on garde les MAX_STEPS dernières, dans la limite de MAX_HISTORY_PIXELS cases
 * au total, en repartant de la plus récente.
 */
function trimHistory(past: Scene[]): Scene[] {
  let total = 0;
  let from = past.length; // index de la première étape conservée
  for (let i = past.length - 1; i >= 0; i--) {
    total += past[i].doc.pixels.length;
    if (past.length - i > MAX_STEPS || total > MAX_HISTORY_PIXELS) break;
    from = i;
  }
  return past.slice(from);
}

/** Calque édité : la couleur du dessin, ou l'épaisseur du modèle 3D */
type Layer = "color" | "thickness";
type EditorMode = "2d" | "3d";

/* ---------------- Gestes ---------------- */

type Stroke =
  /** Clic du milieu : on fait glisser la vue dans l'espace de travail */
  | { kind: "pan"; x: number; y: number; left: number; top: number }
  /** Outil « Déplacer » : tracé d'une nouvelle sélection */
  | { kind: "marquee"; x: number; y: number }
  /** Outil « Par couleur » : case cliquée */
  | { kind: "colorSelect" }
  /** Outil « Déplacer » : déplacement du contenu de la sélection */
  | {
      kind: "move";
      x: number;
      y: number;
      startX: number;
      startY: number;
      dx: number;
      dy: number;
      rect: Selection;
      before: Snapshot;
      beforeThickness: Thickness;
    }
  /** Objet collé : glisser dessus le déplace, quel que soit l'outil */
  | {
      kind: "float";
      x: number;
      y: number;
      startX: number;
      startY: number;
      dx: number;
      dy: number;
      fragment: Fragment;
      mode: PasteMode;
    }
  | { kind: "pick"; layer: Layer }
  | {
      kind: "free";
      layer: Layer;
      before: Snapshot;
      beforeThickness: Thickness;
      value: number;
      x: number;
      y: number;
    }
  | {
      kind: "shape";
      layer: Layer;
      before: Snapshot;
      beforeThickness: Thickness;
      value: number;
      tool: "line" | "rectangle" | "circle";
      x: number;
      y: number;
    };

const MIN_ZOOM = 0.1;
const MAX_ZOOM = 64;

export default function App() {
  const { lang, toggleLang, t } = useI18n();
  const [doc, setDoc] = useState<Snapshot>(FIRST_DRAWING);
  const [ready, setReady] = useState(false);
  const [history, setHistory] = useState<History>({ past: [], future: [] });

  const [tool, setTool] = useState<Tool>("pencil");
  const [color, setColor] = useState("#e63946");
  const [brush, setBrush] = useState(1);
  const [shapeFilled, setShapeFilled] = useState(false);
  const [mirror, setMirror] = useState(false);
  const [showGrid, setShowGrid] = useState(true);
  const [recentColors, setRecentColors] = useState<string[]>([]);
  const [customColors, setCustomColors] = useState<string[]>(loadCustomColors);

  /* ---------------- Modèle 3D ---------------- */
  const [mode, setMode] = useState<EditorMode>("2d");
  const [thickness, setThickness] = useState<Thickness>(() =>
    emptyThickness(FIRST_DRAWING.width, FIRST_DRAWING.height)
  );
  /** Épaisseur appliquée par le crayon en mode 3D */
  const [brushThickness, setBrushThickness] = useState(2);
  const [cullFaces, setCullFaces] = useState(true);
  const [reliefMax, setReliefMax] = useState(5);
  /** Décalage global du relief (« Rajouter x partout »), négatif ou positif */
  const [thicknessShift, setThicknessShift] = useState(1);

  const [importSource, setImportSource] = useState<ImportSource | null>(null);
  const [dragging, setDragging] = useState(false);
  const [toast, setToast] = useState<{ text: string; error?: boolean } | null>(null);
  const toastTimer = useRef<number | undefined>(undefined);
  const fileInputRef = useRef<HTMLInputElement>(null);

  /* Le dessin le plus récent, lisible entre deux rendus pendant un geste */
  const docRef = useRef(doc);
  const thicknessRef = useRef(thickness);
  const strokeRef = useRef<Stroke | null>(null);

  const showThickness = useCallback((next: Thickness) => {
    thicknessRef.current = next;
    setThickness(next);
  }, []);

  const notify = useCallback((text: string, error = false) => {
    setToast({ text, error });
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), error ? 4500 : 2600);
  }, []);

  /* ---------------- Zoom ---------------- */

  const scrollRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [viewport, setViewport] = useState({ w: 0, h: 0 });
  /** null = ajusté automatiquement à l'espace disponible */
  const [manualZoom, setManualZoom] = useState<number | null>(null);
  /** Tolérance de l'outil Remplacer : écart maximal par canal (molette) */
  const [replaceTolerance, setReplaceTolerance] = useState(0);
  /** Contour : épaisseur (molette) et sens (bouton « Dedans ») */
  const [outlineThickness, setOutlineThickness] = useState(1);
  const [outlineInside, setOutlineInside] = useState(false);
  const [hoverCell, setHoverCell] = useState<{ x: number; y: number } | null>(null);
  /** Zone sélectionnée : rectangle tracé, ou toutes les cases d'une couleur */
  const [selection, setSelection] = useState<Selection | null>(null);
  /** Morceau copié, réutilisable d'un dessin à l'autre pendant la session */
  const [clip, setClip] = useState<{ fragment: Fragment; mode: PasteMode } | null>(null);
  /**
   * Objet collé en cours de placement : il flotte au-dessus du dessin sans le
   * modifier, donc un collage n'écrase jamais ce qu'il y a derrière.
   */
  const [float, setFloatState] = useState<FloatingObject | null>(null);
  const floatRef = useRef<FloatingObject | null>(null);
  const setFloat = useCallback((next: FloatingObject | null) => {
    floatRef.current = next;
    setFloatState(next);
  }, []);
  /** Curseur du pinceau quand la souris est sur le fond du workspace */
  const [padCell, setPadCell] = useState<{ x: number; y: number } | null>(null);
  /** Identifiant du pointeur qui a commencé son geste sur le fond du workspace */
  const padStrokeRef = useRef<number | null>(null);
  /** Galerie des créations enregistrées */
  const [libraryOpen, setLibraryOpen] = useState(false);
  /**
   * Création en cours de modification : les changements sont réenregistrés
   * dans la galerie (à la différence d'« Ouvrir », qui travaille sur une copie).
   */
  const editingRef = useRef<Artwork | null>(null);
  const [editingLabel, setEditingLabel] = useState<string | null>(null);
  /** Modèle importé : calque gris translucide derrière le dessin, jamais exporté */
  const [referenceMesh, setReferenceMesh] = useState<RefMesh | null>(null);
  const [referenceName, setReferenceName] = useState<string | null>(null);
  const [referenceTriangles, setReferenceTriangles] = useState(0);
  const [referenceOpacity, setReferenceOpacity] = useState(42);
  const [referenceVisible, setReferenceVisible] = useState(true);
  const referenceInputRef = useRef<HTMLInputElement>(null);
  /** Ctrl+S hors modification : la galerie s'ouvre avec le nom à choisir */
  const [askName, setAskName] = useState(false);
  /** Palettes des variantes de matériau, modifiables par le joueur */
  const [materials, setMaterials] = useState<Material[]>(loadMaterials);
  /** Couleurs qui ne changent jamais dans les variantes de matériau */
  const [lockedColors, setLockedColors] = useState<number[]>([]);
  /** Zone de la toile exclue des variantes de matériau (une case par pixel) */
  const [protectMask, setProtectMask] = useState<ProtectMask | null>(null);
  /** Relief copié depuis un autre modèle, prêt à être collé */
  const [reliefClip, setReliefClip] = useState<ReliefStamp | null>(null);
  /** Gestionnaire de molette courant : zoom, ou tolérance de l'outil Remplacer */
  const wheelRef = useRef<(e: WheelEvent) => void>(() => {});

  const fit = Math.min((viewport.w - 56) / doc.width, (viewport.h - 56) / doc.height);
  const fitZoom = clamp(fit >= 1 ? Math.floor(fit) : fit, MIN_ZOOM, 48);
  const zoom = manualZoom ?? fitZoom;
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;

  const anchorRef = useRef<{ fx: number; fy: number; x: number; y: number } | null>(null);

  const stepZoom = useCallback((direction: 1 | -1, at?: { x: number; y: number }) => {
    const z = zoomRef.current;
    let next: number;
    if (direction > 0) next = z < 1 ? Math.min(1, z * 1.5) : Math.max(z + 1, Math.round(z * 1.25));
    else next = z <= 1 ? z / 1.5 : Math.min(z - 1, Math.round(z / 1.25));
    next = clamp(next, MIN_ZOOM, MAX_ZOOM);

    const canvas = canvasRef.current?.getBoundingClientRect();
    const view = scrollRef.current?.getBoundingClientRect();
    if (canvas && view) {
      const x = at?.x ?? view.left + view.width / 2;
      const y = at?.y ?? view.top + view.height / 2;
      anchorRef.current = {
        x,
        y,
        fx: (x - canvas.left) / canvas.width,
        fy: (y - canvas.top) / canvas.height,
      };
    }
    setManualZoom(next);
  }, []);

  // Garde le point visé sous le curseur après un changement de zoom
  useLayoutEffect(() => {
    const a = anchorRef.current;
    const canvas = canvasRef.current?.getBoundingClientRect();
    if (!a || !canvas || !scrollRef.current) return;
    scrollRef.current.scrollLeft += canvas.left + a.fx * canvas.width - a.x;
    scrollRef.current.scrollTop += canvas.top + a.fy * canvas.height - a.y;
    anchorRef.current = null;
  }, [zoom]);

  // Molette : zoom (Ctrl/⌘) ou, avec l'outil Remplacer, tolérance de couleur
  useEffect(() => {
    wheelRef.current = (e: WheelEvent) => {
      const zoom = e.ctrlKey || e.metaKey;
      const wheelTool = tool === "replace" || tool === "outline";
      if (!zoom && !wheelTool) return;
      e.preventDefault();
      if (!zoom) {
        const dir = e.deltaY < 0 ? 1 : -1;
        if (tool === "outline") {
          setOutlineThickness((t) => clamp(t + dir, 1, 8));
        } else {
          const step = e.shiftKey ? 16 : 4;
          setReplaceTolerance((t) => clamp(t + dir * step, 0, 128));
        }
        return;
      }
      stepZoom(e.deltaY < 0 ? 1 : -1, { x: e.clientX, y: e.clientY });
    };
  }, [stepZoom, tool]);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const measure = () => {
      const r = el.getBoundingClientRect();
      setViewport({ w: r.width, h: r.height });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    const onWheel = (e: WheelEvent) => {
      wheelRef.current(e);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      observer.disconnect();
      el.removeEventListener("wheel", onWheel);
    };
  }, [stepZoom]);

  /* ---------------- Dessin & historique ---------------- */

  const show = useCallback((next: Snapshot) => {
    const prev = docRef.current;
    if (prev.width !== next.width || prev.height !== next.height) setManualZoom(null);
    docRef.current = next;
    setDoc(next);
  }, []);

  const scene = (): Scene => ({ doc: docRef.current, thickness: thicknessRef.current });

  /**
   * Ce qui est **affiché** : le dessin, plus l'objet collé s'il y en a un.
   * Le dessin lui-même n'est pas modifié tant que l'objet flotte.
   */
  const view = useMemo(() => {
    if (!float) return { doc, thickness };
    const merged = mergeFragment(doc, thickness, float.fragment, float.mode);
    return { doc: merged.doc, thickness: merged.thickness };
  }, [doc, thickness, float]);

  /** Valide l'objet collé : il rejoint le dessin (une étape d'historique) */
  const acceptFloat = (quiet = false) => {
    const current = floatRef.current;
    if (!current) return false;
    const before = scene();
    const merged = mergeFragment(before.doc, before.thickness, current.fragment, current.mode);
    setFloat(null);
    if (!merged.changed) {
      setSelection(null);
      if (!quiet) notify(t("L'objet collé ne change rien : il est retiré"));
      return false;
    }
    record(before);
    show(merged.doc);
    showThickness(merged.thickness);
    setSelection(fragmentSelection(current.fragment));
    if (!quiet) notify(t("Objet collé validé — Ctrl+Z pour annuler le collage"));
    return true;
  };

  /** Abandonne l'objet collé : le dessin n'a jamais été touché */
  const cancelFloat = (quiet = false) => {
    if (!floatRef.current) return false;
    setFloat(null);
    setSelection(null);
    if (!quiet) notify(t("Objet collé retiré — le dessin n'a pas changé"));
    return true;
  };

  /** Déplace l'objet collé d'un cran (flèches du clavier, glisser) */
  const shiftFloat = (dx: number, dy: number) => {
    const current = floatRef.current;
    if (!current || (dx === 0 && dy === 0)) return;
    const { width, height } = docRef.current;
    const moved = clampFragment(moveFragment(current.fragment, dx, dy), width, height);
    setFloat({ ...current, fragment: moved });
    setSelection(fragmentSelection(moved));
  };

  /** Miroir ou quart de tour de l'objet collé, sur place */
  const transformFloat = (op: TransformOp) => {
    const current = floatRef.current;
    if (!current) return;
    const { width, height } = docRef.current;
    const turned = clampFragment(transformFragment(current.fragment, op), width, height);
    setFloat({ ...current, fragment: turned });
    setSelection(fragmentSelection(turned));
    notify(t(TRANSFORM_LABELS[op]));
  };

  /** Masque de protection valable pour la toile courante (taille à jour) */
  const activeProtect =
    protectMask && protectMask.width === doc.width && protectMask.height === doc.height
      ? protectMask
      : null;
  const protectedCount = activeProtect ? countMask(activeProtect.cells) : 0;

  /**
   * Matériaux déjà appliqués à la sélection : un nouveau clic dessus éclaircit
   * la zone au lieu de la convertir.
   */
  const lighterIds = useMemo(() => {
    if (!selection) return new Set<string>();
    const fragment = copySelection(docRef.current, thicknessRef.current, selection);
    return appliedMaterials(fragment, materials, {
      locked: new Set(lockedColors),
      protect: activeProtect,
    });
  }, [selection, materials, lockedColors, activeProtect, doc, thickness]);

  /** Ajoute la couleur du pinceau aux couleurs conservées */
  const addLockedColor = () => {
    const value = hexToPixel(color);
    setLockedColors((prev) => (prev.includes(value) ? prev : [...prev, value]));
    notify(t("Couleur {hex} conservée dans les variantes", { hex: color }));
  };

  const removeLockedColor = (hex: string) => {
    const value = hexToPixel(hex);
    setLockedColors((prev) => prev.filter((c) => c !== value));
  };

  /** Protège la sélection courante : elle gardera ses couleurs dans les variantes */
  const protectSelection = () => {
    const sel = selection;
    if (!sel) {
      notify(t("Sélectionnez d'abord une zone à protéger"), true);
      return;
    }
    const { width, height } = docRef.current;
    const cells =
      activeProtect?.cells.slice() ?? new Uint8Array(width * height);
    let added = 0;
    for (let j = 0; j < sel.h; j++) {
      const y = sel.y + j;
      if (y < 0 || y >= height) continue;
      for (let i = 0; i < sel.w; i++) {
        if (!sel.mask[j * sel.w + i]) continue;
        const x = sel.x + i;
        if (x < 0 || x >= width) continue;
        const at = y * width + x;
        if (cells[at]) continue;
        cells[at] = 1;
        added++;
      }
    }
    setProtectMask({ width, height, cells });
    notify(
      added > 0
        ? t("{n} cases protégées — elles garderont leurs couleurs", { n: added })
        : t("Cette zone était déjà protégée")
    );
  };

  const clearProtect = () => {
    setProtectMask(null);
    notify(t("Zone non affectée effacée"));
  };

  /** Enregistre un matériau : ajout s'il est nouveau, mise à jour sinon */
  const saveMaterial = (material: Material) => {
    const exists = materials.some((m) => m.id === material.id);
    setMaterials((prev) =>
      exists ? prev.map((m) => (m.id === material.id ? { ...material } : m)) : [...prev, { ...material }]
    );
    notify(
      exists
        ? t("Matériau « {name} » mis à jour", { name: t(material.name) })
        : t("Matériau « {name} » créé", { name: t(material.name) })
    );
  };

  const deleteMaterial = (id: string) => {
    const gone = materials.find((m) => m.id === id);
    setMaterials((prev) => prev.filter((m) => m.id !== id));
    if (gone) notify(t("Matériau « {name} » supprimé", { name: t(gone.name) }));
  };

  /** Rétablit un matériau livré avec l'app (ou retire un matériau créé) */
  const resetMaterial = (id: string) => {
    const original = materialById(id);
    if (!original) {
      deleteMaterial(id);
      return;
    }
    setMaterials((prev) => prev.map((m) => (m.id === id ? { ...original, colors: [...original.colors] } : m)));
    notify(t("Couleurs d'origine de « {name} » rétablies", { name: t(original.name) }));
  };

  const resetMaterials = () => {
    setMaterials(defaultMaterials());
    notify(t("Les palettes d'origine sont rétablies"));
  };

  /**
   * « Variante de matériau » : copie la sélection à côté de l'original, avec les
   * couleurs du matériau choisi. La copie flotte (rien n'est écrasé) et garde le
   * relief, on la déplace puis on la valide. Les **couleurs conservées** et la
   * **zone non affectée** gardent leur teinte.
   */
  const createVariant = (material: Material) => {
    const sel = selection;
    if (!sel) {
      notify(t("Sélectionnez d'abord une zone à décliner"), true);
      return;
    }
    if (floatRef.current) acceptFloat(true);
    const before = scene();
    const fragment = copySelection(before.doc, before.thickness, sel);
    if (fragmentCount(fragment) === 0) {
      notify(t("La sélection est vide : rien à décliner"), true);
      return;
    }
    const recolored = recolorFragment(fragment, material, {
      locked: new Set(lockedColors),
      protect: activeProtect,
    });
    // Déjà au ton le plus clair : rien à éclaircir, on n'empile pas une copie
    if (recolored.changed === 0) {
      notify(
        t("Cette zone est déjà au ton le plus clair de « {material} »", {
          material: t(material.name),
        }),
        true
      );
      return;
    }
    const { width, height } = before.doc;
    // La copie se pose à côté de l'original : à droite s'il y a la place, sinon en dessous
    let x = sel.x + sel.w + 1;
    let y = sel.y;
    if (x + recolored.fragment.w > width) {
      x = sel.x;
      y = sel.y + sel.h + 1;
    }
    if (y + recolored.fragment.h > height) {
      x = clamp(sel.x, 0, Math.max(0, width - recolored.fragment.w));
      y = clamp(sel.y, 0, Math.max(0, height - recolored.fragment.h));
    }
    const placed: Fragment = { ...recolored.fragment, x, y };
    setFloat({ fragment: placed, mode: "front" });
    setSelection(fragmentSelection(placed));
    notify(
      (recolored.lift > 0
        ? t("Variante « {material} » éclaircie ({n} tons) — déplacez-la, puis validez (Entrée)", {
            material: t(material.name),
            n: recolored.shades,
          })
        : t("Variante « {material} » créée ({n} tons) — déplacez-la, puis validez (Entrée)", {
            material: t(material.name),
            n: recolored.shades,
          })) +
        (recolored.kept > 0
          ? " " + t("({n} cases gardent leurs couleurs)", { n: recolored.kept })
          : "")
    );
  };

  /** Miroir / rotation : l'objet collé d'abord, sinon le contenu de la sélection */
  const transformSelectionNow = (op: TransformOp) => {
    if (floatRef.current) {
      transformFloat(op);
      return;
    }
    if (!selection) {
      notify(t("Sélectionnez une zone à transformer"), true);
      return;
    }
    const before = scene();
    const result = transformSelectionContent(before.doc, before.thickness, selection, op);
    if (!result) {
      notify(t("La sélection est vide : rien à transformer"), true);
      return;
    }
    record(before);
    show(result.doc);
    showThickness(result.thickness);
    setSelection(result.selection);
    notify(t(TRANSFORM_LABELS[op]) + t(" — sélection"));
  };

  const record = (before: Scene) =>
    setHistory((h) => ({ past: trimHistory([...h.past, before]), future: [] }));

  /** Enregistre l'état courant puis affiche un dessin (épaisseur inchangée) */
  const commit = (next: Snapshot) => {
    record(scene());
    show(next);
  };

  /** Idem, en changeant aussi la carte d'épaisseur */
  const commitScene = (next: Snapshot, map: Thickness) => {
    record(scene());
    show(next);
    showThickness(map);
  };

  const undo = () => {
    if (strokeRef.current) return;
    // Un objet collé n'est pas encore dans l'historique : on l'abandonne d'abord
    if (floatRef.current) {
      cancelFloat();
      return;
    }
    const last = history.past[history.past.length - 1];
    if (!last) return;
    setSelection(null);
    setHistory({ past: history.past.slice(0, -1), future: [...history.future, scene()] });
    show(last.doc);
    showThickness(last.thickness);
  };

  const redo = () => {
    const next = history.future[history.future.length - 1];
    if (!next || strokeRef.current) return;
    setSelection(null);
    setHistory({ past: [...history.past, scene()], future: history.future.slice(0, -1) });
    show(next.doc);
    showThickness(next.thickness);
  };

  const rememberColor = () =>
    setRecentColors((prev) => [color, ...prev.filter((c) => c !== color)].slice(0, 8));

  /* ---------------- Gestes sur la toile ---------------- */

  const pickAt = (x: number, y: number) => {
    const { width, height, pixels } = docRef.current;
    if (x < 0 || y < 0 || x >= width || y >= height) return;
    const p = pixels[y * width + x];
    if (p !== 0) setColor(pixelToHex(p));
  };

  const pickThicknessAt = (x: number, y: number) => {
    const { width, height } = docRef.current;
    if (x < 0 || y < 0 || x >= width || y >= height) return;
    const t = thicknessRef.current[y * width + x];
    if (t > 0) setBrushThickness(Math.min(MAX_THICKNESS, t));
  };

  /** Sélectionne toutes les cases de la couleur cliquée (outil « Par couleur ») */
  const selectByColorAt = (x: number, y: number) => {
    const { width, height, pixels } = docRef.current;
    if (x < 0 || y < 0 || x >= width || y >= height) return;
    const value = pixels[y * width + x];
    const next = selectionFromColor(pixels, width, height, value);
    if (!next) {
      setSelection(null);
      return;
    }
    setSelection(next);
    notify(t("{n} cases de la même couleur sélectionnées", { n: next.count }));
  };

  /** Copie le contenu de la sélection dans le presse-papiers */
  const copySelectionToClip = () => {
    if (!selection) return;
    const fragment = copySelection(docRef.current, thicknessRef.current, selection);
    const count = fragmentCount(fragment);
    if (count === 0) {
      notify(t("La sélection est vide : rien à copier"), true);
      return;
    }
    setClip((prev) => ({ fragment, mode: prev?.mode ?? "front" }));
    notify(t("{n} cases copiées", { n: count }));
  };

  /** Coupe : copie puis vide les cases sélectionnées */
  const cutSelection = () => {
    if (!selection) return;
    const before = scene();
    const fragment = copySelection(before.doc, before.thickness, selection);
    const count = fragmentCount(fragment);
    if (count === 0) {
      notify(t("La sélection est vide : rien à couper"), true);
      return;
    }
    const next = eraseSelection(before.doc, before.thickness, selection);
    record(before);
    show(next.doc);
    showThickness(next.thickness);
    setClip((prev) => ({ fragment, mode: prev?.mode ?? "front" }));
    notify(t("{n} cases coupées", { n: count }));
  };

  /** Supprime le contenu de la sélection (les cases deviennent transparentes) */
  const deleteSelection = () => {
    if (!selection) return;
    const before = scene();
    const next = eraseSelection(before.doc, before.thickness, selection);
    if (next.doc === before.doc && next.thickness === before.thickness) return;
    record(before);
    show(next.doc);
    showThickness(next.thickness);
    notify(t("Sélection effacée"));
  };

  /**
   * Colle le presse-papiers en **objet flottant** : à sa position d'origine,
   * ramenée dans la toile. Rien n'est écrit dans le dessin avant validation,
   * le collage n'écrase donc jamais ce qu'il y a derrière.
   */
  const pasteClip = (mode: PasteMode = clip?.mode ?? "front") => {
    if (!clip) return;
    // Un objet déjà en cours de placement rejoint le dessin avant le suivant
    if (floatRef.current) acceptFloat(true);
    const { width, height } = docRef.current;
    const x = clamp(clip.fragment.x, 0, Math.max(0, width - clip.fragment.w));
    const y = clamp(clip.fragment.y, 0, Math.max(0, height - clip.fragment.h));
    const fragment: Fragment = { ...clip.fragment, x, y };
    setFloat({ fragment, mode });
    setSelection(fragmentSelection(fragment));
    setClip((prev) => (prev ? { ...prev, mode } : prev));
    notify(
      t("Collé {where} ({n} cases) — déplacez l'objet, puis validez (Entrée)", {
        where: mode === "back" ? t("derrière") : t("devant"),
        n: fragmentCount(fragment),
      })
    );
  };

  /** Duplique la sélection : la copie flotte une case plus loin, l'original reste */
  const duplicateSelection = () => {
    if (!selection) return;
    if (floatRef.current) acceptFloat(true);
    const before = scene();
    const fragment = copySelection(before.doc, before.thickness, selection);
    if (fragmentCount(fragment) === 0) return;
    const x = clamp(selection.x + 1, 0, Math.max(0, before.doc.width - fragment.w));
    const y = clamp(selection.y + 1, 0, Math.max(0, before.doc.height - fragment.h));
    const copy: Fragment = { ...fragment, x, y };
    setFloat({ fragment: copy, mode: "front" });
    setSelection(fragmentSelection(copy));
    notify(t("Copie créée — déplacez-la, puis validez (Entrée)"));
  };

  const handleDown = (x: number, y: number, e: React.PointerEvent) => {
    if (strokeRef.current) return;
    // Clic du milieu : on déplace la vue, même sur un objet collé
    if (e.button === 1) {
      const s = scrollRef.current!;
      strokeRef.current = {
        kind: "pan",
        x: e.clientX,
        y: e.clientY,
        left: s.scrollLeft,
        top: s.scrollTop,
      };
      return;
    }
    // Objet collé : un glisser dessus le déplace, quel que soit l'outil choisi
    const floating = floatRef.current;
    if (floating && insideFragment(floating.fragment, x, y)) {
      strokeRef.current = {
        kind: "float",
        x,
        y,
        startX: x,
        startY: y,
        dx: 0,
        dy: 0,
        fragment: floating.fragment,
        mode: floating.mode,
      };
      return;
    }
    // Peindre (ou remplir, tracer…) écrit dans le dessin : l'objet collé est
    // validé avant, sinon le trait passerait dessous.
    if (floatRef.current && tool !== "pan" && tool !== "wand") acceptFloat(true);
    const current = docRef.current;
    const layer: Layer = mode === "3d" ? "thickness" : "color";

    // Outil « Par couleur » : un clic sélectionne toutes les cases de cette couleur
    if (tool === "wand") {
      selectByColorAt(x, y);
      return;
    }
    // Outil « Déplacer » : on glisse une sélection, ou son contenu
    if (tool === "pan") {
      // Ctrl (ou Cmd) + clic : sélection par couleur, sans changer d'outil
      if (e.ctrlKey || e.metaKey) {
        selectByColorAt(x, y);
        return;
      }
      if (selection && insideSelection(selection, x, y)) {
        strokeRef.current = {
          kind: "move",
          x,
          y,
          startX: x,
          startY: y,
          dx: 0,
          dy: 0,
          rect: selection,
          before: current,
          beforeThickness: thicknessRef.current,
        };
      } else {
        strokeRef.current = { kind: "marquee", x, y };
        setSelection(null);
      }
      return;
    }
    if (tool === "outline") {
      // Hors de la toile (clic sur le fond), le contour global n'a pas de sens
      if (x < 0 || y < 0 || x >= current.width || y >= current.height) return;
      rememberColor();
      const { pixels: next, count } = outlinePixels(current, hexToPixel(color), {
        inside: outlineInside,
        thickness: outlineThickness,
      });
      if (next === current.pixels) {
        notify(t("Rien à contourner : le dessin est vide"), true);
        return;
      }
      commit({ ...current, pixels: next });
      notify(
        t("Contour {side} de {n} px : {count} case{s}", {
          side: t(outlineInside ? "intérieur" : "extérieur"),
          n: outlineThickness,
          count,
          s: count > 1 ? "s" : "",
        })
      );
      return;
    }
    if (tool === "replace") {
      // Hors de la toile : rien à remplacer (un clic au bord ne doit pas viser le fond)
      if (x < 0 || y < 0 || x >= current.width || y >= current.height) return;
      const erase = e.button === 2;
      const onThickness = layer === "thickness";
      const map = onThickness ? thicknessRef.current : current.pixels;
      const from = map[y * current.width + x] ?? 0;
      const to = erase ? 0 : onThickness ? brushThickness : hexToPixel(color);
      if (onThickness) {
        const next = replaceValue(map, from, to);
        if (next === map) {
          notify(
            from === to
              ? t("Ces cases ont déjà cette valeur")
              : t("Aucune case de cette valeur dans le dessin"),
            true
          );
          return;
        }
        const count = countValue(map, from);
        record(scene());
        showThickness(next as Thickness);
        notify(t("{count} case{s} remplacée{s}", { count, s: count > 1 ? "s" : "" }));
        return;
      }

      const { pixels: next, count } = replaceSimilarColors(
        current.pixels,
        from,
        to,
        replaceTolerance
      );
      if (next === current.pixels) {
        notify(
          from === to
            ? t("Ces cases ont déjà cette couleur")
            : t("Aucune case de cette couleur dans le dessin"),
          true
        );
        return;
      }
      if (!erase) rememberColor();
      commit({ ...current, pixels: next });
      notify(
        t("{count} case{s} remplacée{s}", { count, s: count > 1 ? "s" : "" }) +
          (replaceTolerance > 0 ? t(" (tolérance {n})", { n: replaceTolerance }) : "")
      );
      return;
    }
    if (tool === "picker" || e.altKey) {
      strokeRef.current = { kind: "pick", layer };
      if (layer === "thickness") pickThicknessAt(x, y);
      else pickAt(x, y);
      return;
    }

    const erase = tool === "eraser" || e.button === 2;
    if (!erase && layer === "color") rememberColor();
    // En 2D on efface (transparent = 0) ; en 3D on met l'épaisseur minimale (0 = plat)
    const value =
      layer === "thickness" ? (erase ? MIN_THICKNESS : brushThickness) : erase ? 0 : hexToPixel(color);

    if (tool === "fill") {
      if (layer === "thickness") {
        const map = floodFill(thicknessRef.current, current.width, current.height, x, y, value);
        if (map !== thicknessRef.current) {
          record(scene());
          showThickness(map);
        }
        return;
      }
      const pixels = floodFill(current.pixels, current.width, current.height, x, y, value);
      if (pixels !== current.pixels) commit({ ...current, pixels });
      return;
    }

    const base = {
      layer,
      before: current,
      beforeThickness: thicknessRef.current,
      value,
      x,
      y,
    };
    strokeRef.current =
      tool === "pencil" || tool === "eraser"
        ? { kind: "free", ...base }
        : { kind: "shape", tool, ...base };
    handleMove(x, y, e);
  };

  const handleMove = (x: number, y: number, e: React.PointerEvent) => {
    const s = strokeRef.current;
    if (!s) return;
    if (s.kind === "pan") {
      scrollRef.current!.scrollLeft = s.left - (e.clientX - s.x);
      scrollRef.current!.scrollTop = s.top - (e.clientY - s.y);
      return;
    }
    if (s.kind === "marquee") {
      setSelection(
        selectionFromRect({ x: s.x, y: s.y }, { x, y }, docRef.current.width, docRef.current.height)
      );
      return;
    }
    if (s.kind === "float") {
      const dx = x - s.startX;
      const dy = y - s.startY;
      if (dx === s.dx && dy === s.dy) return;
      s.dx = dx;
      s.dy = dy;
      const { width, height } = docRef.current;
      const moved = clampFragment(moveFragment(s.fragment, dx, dy), width, height);
      setFloat({ fragment: moved, mode: s.mode });
      setSelection(fragmentSelection(moved));
      return;
    }
    if (s.kind === "move") {
      const dx = x - s.startX;
      const dy = y - s.startY;
      if (dx === s.dx && dy === s.dy) return;
      s.dx = dx;
      s.dy = dy;
      const moved = moveSelection(s.before, s.beforeThickness, s.rect, dx, dy);
      show(moved.doc);
      showThickness(moved.thickness);
      setSelection(shiftSelection(s.rect, dx, dy, s.before.width, s.before.height));
      return;
    }
    if (s.kind === "pick") {
      if (s.layer === "thickness") pickThicknessAt(x, y);
      else pickAt(x, y);
      return;
    }
    if (s.kind === "colorSelect") return;

    const { width, height } = s.before;
    const isThickness = s.layer === "thickness";

    if (s.kind === "free") {
      const trace = (plot: (px: number, py: number) => void) => traceLine(s.x, s.y, x, y, plot);
      if (isThickness) {
        showThickness(paint(thicknessRef.current, width, height, s.value, brush, mirror, trace));
      } else {
        const pixels = paint(docRef.current.pixels, width, height, s.value, brush, mirror, trace);
        show({ width, height, pixels });
      }
      s.x = x;
      s.y = y;
      return;
    }

    // Formes : toujours repartir du calque d'avant le geste
    const size = s.tool !== "line" && shapeFilled ? 1 : brush;
    const trace = (plot: (px: number, py: number) => void) =>
      s.tool === "line"
        ? traceLine(s.x, s.y, x, y, plot)
        : traceShape(s.tool, s.x, s.y, x, y, shapeFilled, width, height, plot);
    if (isThickness) {
      showThickness(paint(s.beforeThickness, width, height, s.value, size, mirror, trace));
    } else {
      const pixels = paint(s.before.pixels, width, height, s.value, size, mirror, trace);
      show({ width, height, pixels });
    }
  };

  const handleUp = (cancelled: boolean) => {
    const s = strokeRef.current;
    strokeRef.current = null;
    if (!s || s.kind === "pan" || s.kind === "pick") return;
    // Sélection en cours de tracé : elle reste affichée (ou disparaît si vide)
    if (s.kind === "marquee") return;
    if (s.kind === "colorSelect") return;
    if (s.kind === "float") {
      if (cancelled) {
        setFloat({ fragment: s.fragment, mode: s.mode });
        setSelection(fragmentSelection(s.fragment));
        return;
      }
      if (s.dx === 0 && s.dy === 0) return;
      notify(
        t("Objet collé déplacé ({dx}, {dy}) px — Entrée pour valider", {
          dx: `${s.dx > 0 ? "+" : ""}${s.dx}`,
          dy: `${s.dy > 0 ? "+" : ""}${s.dy}`,
        })
      );
      return;
    }
    if (s.kind === "move") {
      if (cancelled) {
        show(s.before);
        showThickness(s.beforeThickness);
        setSelection(s.rect);
        return;
      }
      if (s.dx === 0 && s.dy === 0) return;
      record({ doc: s.before, thickness: s.beforeThickness });
      notify(
        t("Sélection déplacée ({dx}, {dy}) px", {
          dx: `${s.dx > 0 ? "+" : ""}${s.dx}`,
          dy: `${s.dy > 0 ? "+" : ""}${s.dy}`,
        })
      );
      return;
    }
    if (s.layer === "thickness") {
      if (cancelled) showThickness(s.beforeThickness);
      else if (!sameThickness(s.beforeThickness, thicknessRef.current)) {
        record({ doc: s.before, thickness: s.beforeThickness });
      }
      return;
    }
    if (cancelled) show(s.before);
    else if (!samePixels(s.before.pixels, docRef.current.pixels)) {
      record({ doc: s.before, thickness: s.beforeThickness });
    }
  };

  /** Flèches du clavier : décale le contenu de la sélection d'une case (une étape d'historique) */
  const nudgeSelection = (dx: number, dy: number) => {
    if (strokeRef.current) return;
    const sel = selection;
    // Les flèches déplacent l'objet collé, sauf si une autre zone est sélectionnée
    const floating = floatRef.current;
    if (floating) {
      const f = floating.fragment;
      const onFloat = !sel || (sel.x === f.x && sel.y === f.y && sel.w === f.w && sel.h === f.h);
      if (onFloat) {
        shiftFloat(dx, dy);
        return;
      }
    }
    if (!sel) return;
    const before = scene();
    const moved = moveSelection(before.doc, before.thickness, sel, dx, dy);
    record(before);
    show(moved.doc);
    showThickness(moved.thickness);
    setSelection(shiftSelection(sel, dx, dy, before.doc.width, before.doc.height));
  };

  /* ---------------- Gestes depuis le fond du workspace ---------------- */

  /**
   * Case visée à partir des coordonnées écran, sans borne : une case hors de la
   * toile est valide (le pinceau déborde, `paint` découpe le tracé).
   */
  const cellFromClient = (clientX: number, clientY: number) => {
    const el = canvasRef.current;
    if (!el) return null;
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) return null;
    const { width, height } = docRef.current;
    return {
      x: Math.floor(((clientX - r.left) / r.width) * width),
      y: Math.floor(((clientY - r.top) / r.height) * height),
    };
  };

  /** N'actualise le curseur que si la case change : pas de rendu par pixel */
  const showPadCell = (cell: { x: number; y: number }) =>
    setPadCell((prev) => (prev && prev.x === cell.x && prev.y === cell.y ? prev : cell));

  const handleHover = (cell: { x: number; y: number } | null) => {
    setHoverCell(cell);
    // La toile reprend la main dès que la souris la survole
    setPadCell(null);
  };

  /**
   * Un geste peut commencer sur le fond (la zone sombre autour de la toile) :
   * avec un gros pinceau, on doit pouvoir cliquer à côté du bord et peindre
   * quand même, et continuer le trait en sortant du dessin.
   */
  const handlePadDown = (e: React.PointerEvent) => {
    if (e.target === canvasRef.current) return; // la toile a son propre gestionnaire
    if (e.pointerType === "touch") return; // au doigt, le fond sert à faire défiler
    if (e.button !== 0 && e.button !== 1 && e.button !== 2) return;
    const cell = cellFromClient(e.clientX, e.clientY);
    if (!cell) return;
    if (e.button === 1) e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    padStrokeRef.current = e.pointerId;
    showPadCell(cell);
    handleDown(cell.x, cell.y, e);
  };

  const handlePadMove = (e: React.PointerEvent) => {
    if (e.target === canvasRef.current) return; // événements qui remontent de la toile
    const cell = cellFromClient(e.clientX, e.clientY);
    if (!cell) return;
    showPadCell(cell);
    if (padStrokeRef.current === e.pointerId) handleMove(cell.x, cell.y, e);
  };

  const handlePadUp = (cancelled: boolean) => {
    if (padStrokeRef.current === null) return;
    padStrokeRef.current = null;
    handleUp(cancelled);
  };

  const handlePadLeave = () => {
    if (padStrokeRef.current !== null) return;
    setPadCell(null);
  };

  /* ---------------- Actions ---------------- */

  const resizeZone = (width: number, height: number, resizeMode: ResizeMode) => {
    if (floatRef.current) acceptFloat(true);
    const current = docRef.current;
    if (current.width === width && current.height === height) return;
    setSelection(null);
    commitScene(
      resizeSnapshot(current, width, height, resizeMode),
      resizeThickness(
        thicknessRef.current,
        current.width,
        current.height,
        width,
        height,
        resizeMode
      )
    );
    notify(t("Zone de {w} × {h} px", { w: width, h: height }));
  };

  const clearCanvas = () => {
    if (floatRef.current) acceptFloat(true);
    setSelection(null);
    const { width, height, pixels } = docRef.current;
    if (pixels.every((p) => p === 0) && !thicknessRef.current.some((t) => t > 0)) return;
    commitScene({ width, height, pixels: new Uint32Array(width * height) }, emptyThickness(width, height));
    notify(t("Toile effacée"));
  };

  const loadTemplate = (t: ArtTemplate) => {
    if (floatRef.current) acceptFloat(true);
    const { width, height } = docRef.current;
    commit({ width, height, pixels: templateToPixels(t, width, height) });
  };

  const openImport = useCallback(
    async (file: File) => {
      try {
        if (!file.type.startsWith("image/")) throw new Error("type");
        setImportSource(await loadImportSource(file));
      } catch {
        notify(t("Ce fichier n'est pas une image lisible par le navigateur"), true);
      }
    },
    [notify, t]
  );

  /** Modèle `.glb` importé : on n'en garde que la géométrie, en fond gris */
  const openReferenceModel = useCallback(
    async (file: File) => {
      try {
        const mesh = parseGlb(await file.arrayBuffer());
        const triangles = mesh.triangles.length / 3;
        if (!triangles) throw new Error("vide");
        setReferenceMesh(mesh);
        setReferenceName(file.name);
        setReferenceTriangles(triangles);
        setReferenceVisible(true);
        notify(
          t("Modèle « {name} » ajouté en calque de référence ({n} triangles)", {
            name: file.name,
            n: triangles,
          })
        );
      } catch {
        notify(t("Ce fichier n'est pas un modèle .glb lisible"), true);
      }
    },
    [notify, t]
  );

  const clearReferenceModel = () => {
    setReferenceMesh(null);
    setReferenceName(null);
    setReferenceTriangles(0);
    notify(t("Calque de référence retiré"));
  };

  const applyImport = (next: Snapshot) => {
    if (floatRef.current) acceptFloat(true);
    setSelection(null);
    commitScene(next, emptyThickness(next.width, next.height));
    setImportSource(null);
    notify(t("Image importée dans une zone de {w} × {h} px", { w: next.width, h: next.height }));
  };

  /* ---------------- Modèle 3D ---------------- */

  const extrudeAll = () => {
    if (floatRef.current) acceptFloat(true);
    const { pixels } = docRef.current;
    const map = thicknessRef.current.slice();
    let changed = false;
    for (let i = 0; i < pixels.length; i++) {
      if (pixels[i] !== 0 && map[i] !== brushThickness) {
        map[i] = brushThickness;
        changed = true;
      }
    }
    if (!changed) return;
    record(scene());
    showThickness(map);
    notify(t("Épaisseur {n} px appliquée aux pixels colorés", { n: brushThickness }));
  };

  /** « Rajouter x partout » : décale tout le relief, en plus ou en moins */
  const shiftThickness = () => {
    if (thicknessShift === 0) return;
    if (floatRef.current) acceptFloat(true);
    const doc = docRef.current;
    const { thickness: next, changed, clamped } = offsetThickness(
      thicknessRef.current,
      thicknessShift,
      { mask: doc.pixels, min: MIN_THICKNESS }
    );
    if (!changed) {
      notify(
        thicknessShift > 0
          ? t("Déjà au maximum ({max} px) : rien à rajouter", { max: MAX_THICKNESS })
          : t("Tout est déjà au minimum ({min} px) : rien à retirer", { min: MIN_THICKNESS }),
        true
      );
      return;
    }
    record(scene());
    showThickness(next);
    const sign = thicknessShift > 0 ? "+" : "−";
    notify(
      t("Relief décalé de {sign}{n} px partout : {count} case{s}", {
        sign,
        n: Math.abs(thicknessShift),
        count: changed,
        s: changed > 1 ? "s" : "",
      }) +
        (clamped > 0
          ? " " + t("({count} bloquée{s} à la limite)", { count: clamped, s: clamped > 1 ? "s" : "" })
          : "")
    );
  };

  /** Miroir ou quart de tour sur tout le dessin — relief compris */
  const transformAll = (op: TransformOp) => {
    if (floatRef.current) acceptFloat(true);
    setSelection(null);
    const doc = docRef.current;
    const next = transformScene(doc, thicknessRef.current, op);
    commitScene(next.doc, next.thickness);
    const resized = next.doc.width !== doc.width || next.doc.height !== doc.height;
    notify(
      t(TRANSFORM_LABELS[op]) +
        (resized ? ` — ${next.doc.width} × ${next.doc.height} px` : "") +
        t(" · Ctrl+Z pour annuler")
    );
  };

  const flattenAll = () => {
    if (thicknessRef.current.every((t) => t === MIN_THICKNESS)) return;
    if (floatRef.current) acceptFloat(true);
    record(scene());
    const { width, height } = docRef.current;
    showThickness(new Uint8Array(width * height).fill(MIN_THICKNESS) as Thickness);
    notify(
      t("Modèle aplati à {n} px : plus aucun volume, donc pas de .glb dans le pack", {
        n: MIN_THICKNESS,
      })
    );
  };

  /** Charge une création dans l'éditeur : pixel art + épaisseurs, avec retour possible */
  const loadArtwork = (art: Artwork) => {
    // L'objet collé rejoint le dessin avant de le quitter
    if (floatRef.current) acceptFloat(true);
    // La zone protégée appartenait au dessin précédent
    setProtectMask(null);
    setSelection(null);
    // Une modification en cours est enregistrée avant de changer de dessin
    commitEditing();
    record(scene());
    show({
      width: art.width,
      height: art.height,
      pixels: art.pixels.slice() as Snapshot["pixels"],
    });
    showThickness(
      normalizeThickness(art.thickness, art.width, art.height).slice() as Thickness
    );
    setLibraryOpen(false);
  };

  /** Ouvre une création **en copie** : rien n'est réécrit dans la galerie */
  const openArtwork = (art: Artwork) => {
    loadArtwork(art);
    editingRef.current = null;
    setEditingLabel(null);
    notify(t("« {name} » ouvert en copie — Ctrl+Z pour revenir", { name: art.name }));
  };

  /** Enregistre l'état courant dans la création éditée (sans toucher à l'historique) */
  const commitEditing = () => {
    const base = editingRef.current;
    if (!base) return;
    const art = artworkFrom({ ...view.doc }, view.thickness, base.name, base);
    editingRef.current = art;
    void saveArtwork(art);
  };

  /** Modifie une création existante : chaque changement est enregistré dedans */
  const editArtwork = (art: Artwork) => {
    loadArtwork(art);
    editingRef.current = art;
    setEditingLabel(art.name);
    notify(t("Modification de « {name} » — les changements sont enregistrés au fur et à mesure", { name: art.name }));
  };

  /** Termine la modification en cours : on repart libre */
  const stopEditing = () => {
    if (!editingRef.current) return;
    commitEditing();
    const name = editingLabel ?? editingRef.current.name;
    editingRef.current = null;
    setEditingLabel(null);
    notify(t("« {name} » mis à jour — la suite ne sera plus enregistrée dans la galerie", { name }));
  };

  /** Ctrl+S : enregistre dans la création éditée, sinon demande un nom */
  const saveNow = () => {
    const base = editingRef.current;
    if (base) {
      commitEditing();
      notify(t("« {name} » enregistré", { name: editingRef.current?.name ?? base.name }));
      return;
    }
    setAskName(true);
    setLibraryOpen(true);
  };

  /** Volume déduit de la forme et des couleurs : bombé, contour mince, accents saillants */
  const applyRelief = () => {
    if (floatRef.current) acceptFloat(true);
    if (!docRef.current.pixels.some((p) => p !== 0)) {
      notify(t("Le dessin est vide : rien à bomber"), true);
      return;
    }
    record(scene());
    showThickness(autoThickness(docRef.current, { max: reliefMax }));
    notify(t("Relief appliqué ({n} px max)", { n: reliefMax }));
  };

  /** Copie le relief entier du modèle courant (recadré sur la forme) */
  const copyRelief = () => {
    const stamp = cutRelief(thicknessRef.current, docRef.current.width, docRef.current.height);
    if (!stamp) {
      notify(t("Aucun relief à copier : le modèle est encore plat"), true);
      return;
    }
    setReliefClip(stamp);
    notify(t("Relief copié ({w} × {h}) — ouvrez un autre dessin pour le coller", { w: stamp.width, h: stamp.height }));
  };

  /** Colle le relief copié, centré sur le dessin ; le surplus est rogné */
  const pasteRelief = () => {
    if (floatRef.current) acceptFloat(true);
    if (!reliefClip) {
      notify(t("Aucun relief copié pour l'instant"), true);
      return;
    }
    const doc = docRef.current;
    const anchor = contentBox(doc.pixels, doc.width, doc.height);
    const { thickness: next, changed, placed } = stickRelief(
      thicknessRef.current,
      doc.width,
      doc.height,
      reliefClip,
      anchor
    );
    if (!changed || !placed) {
      notify(t("Le relief collé est déjà identique"), true);
      return;
    }
    record(scene());
    showThickness(next);
    const cropped = placed.w < reliefClip.width || placed.h < reliefClip.height;
    notify(
      t("Relief collé : {count} case{s}", { count: changed, s: changed > 1 ? "s" : "" }) +
        (cropped ? " " + t("(rogné à la taille du dessin)") : "") +
        t(" — Ctrl+Z pour annuler")
    );
  };

  /* ---------------- Sauvegarde ---------------- */

  useEffect(() => {
    let done = false;
    const finish = (saved: SavedDrawing | null) => {
      if (done) return;
      done = true;
      if (saved && saved.width <= MAX_SIZE && saved.height <= MAX_SIZE) {
        show(saved);
        showThickness(normalizeThickness(saved.thickness, saved.width, saved.height));
      }
      setReady(true);
    };
    loadDrawing().then(finish);
    const timeout = window.setTimeout(() => finish(null), 2000);
    return () => {
      done = true;
      window.clearTimeout(timeout);
    };
  }, [show, showThickness]);

  useEffect(() => {
    if (!ready) return;
    // Le brouillon garde aussi l'objet collé (le dessin n'est pas modifié, lui)
    const t = window.setTimeout(() => saveDrawing({ ...view.doc, thickness: view.thickness }), 400);
    return () => window.clearTimeout(t);
  }, [view, ready]);

  // Création en cours de modification : on réenregistre dedans après chaque geste
  useEffect(() => {
    if (!ready || !editingRef.current) return;
    const t = window.setTimeout(commitEditing, 700);
    return () => window.clearTimeout(t);
  }, [doc, thickness, ready]);

  // Créations livrées avec l'app : épées, textures, puis rangement en dossiers
  useEffect(() => {
    let cancelled = false;
    // Différé : décodage et stockage d'images lourdes, l'app reste fluide
    const start = window.setTimeout(() => {
      void (async () => {
        const swords = await seedSwordArtworks().catch(() => 0);
        if (cancelled) return;
        if (swords > 0) notify(t("{n} épées ajoutées à « Mes créations » (temporaire)", { n: swords }));
        const textures = await seedTextureArtworks().catch(() => 0);
        if (cancelled) return;
        if (textures > 0) notify(t("{n} textures 512 × 512 ajoutées à « Mes créations »", { n: textures }));
        const filed = await fileSeededArtworks().catch(() => 0);
        if (cancelled || filed === 0) return;
        notify(t("{n} créations rangées dans « Épées » et « Textures »", { n: filed }));
      })();
    }, 1200);
    return () => {
      cancelled = true;
      window.clearTimeout(start);
    };
  }, [notify]);

  useEffect(() => saveCustomColors(customColors), [customColors]);

  // Les palettes de matériaux suivent le joueur d'une session à l'autre
  useEffect(() => saveMaterials(materials), [materials]);

  /* ---------------- Clavier, collage, glisser-déposer ---------------- */

  const dialogOpen = importSource !== null;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (dialogOpen) return;
      const el = e.target as HTMLElement;
      const key = e.key.toLowerCase();
      // Ctrl+S / ⌘S : enregistre (ou demande un nom) sans passer par la touche « s »
      if ((e.ctrlKey || e.metaKey) && key === "s") {
        e.preventDefault();
        if (!libraryOpen) saveNow();
        return;
      }
      if (el instanceof HTMLInputElement && el.type !== "range") return;
      if (e.ctrlKey || e.metaKey) {
        // Copier / couper / coller / dupliquer une sélection, et l'historique
        if (key === "c") {
          e.preventDefault();
          copySelectionToClip();
          return;
        }
        if (key === "x") {
          e.preventDefault();
          cutSelection();
          return;
        }
        if (key === "v") {
          e.preventDefault();
          pasteClip();
          return;
        }
        if (key === "d") {
          e.preventDefault();
          duplicateSelection();
          return;
        }
        if (key !== "z" && key !== "y") return;
        e.preventDefault();
        if (key === "y" || e.shiftKey) redo();
        else undo();
        return;
      }
      if (e.altKey) return;
      // Objet collé : Entrée le valide, Échap l'abandonne, Suppr le retire
      if (floatRef.current) {
        if (e.key === "Enter") {
          e.preventDefault();
          acceptFloat();
          return;
        }
        if (e.key === "Escape") {
          e.preventDefault();
          cancelFloat();
          return;
        }
        if (e.key === "Delete" || e.key === "Backspace") {
          e.preventDefault();
          cancelFloat();
          return;
        }
      }
      // Miroir et quart de tour : Maj + H / V / R (objet collé ou sélection)
      if (e.shiftKey && mode === "2d" && (key === "h" || key === "v" || key === "r")) {
        if (floatRef.current || selection) {
          e.preventDefault();
          transformSelectionNow(
            key === "h" ? "flip-h" : key === "v" ? "flip-v" : "rotate-cw"
          );
          return;
        }
      }
      if (e.key === "Escape" && selection) {
        e.preventDefault();
        setSelection(null);
        return;
      }
      if ((e.key === "Delete" || e.key === "Backspace") && selection) {
        e.preventDefault();
        deleteSelection();
        return;
      }
      if (tool === "pan" || tool === "wand") {
        const step = e.shiftKey ? 8 : 1;
        const arrows: Record<string, [number, number]> = {
          ArrowLeft: [-step, 0],
          ArrowRight: [step, 0],
          ArrowUp: [0, -step],
          ArrowDown: [0, step],
        };
        const delta = arrows[e.key];
        if (delta && selection) {
          e.preventDefault();
          nudgeSelection(delta[0], delta[1]);
          return;
        }
      }
      if (mode === "3d" && e.shiftKey && (key === "c" || key === "v")) {
        e.preventDefault();
        if (key === "c") copyRelief();
        else pasteRelief();
        return;
      }
      if (SHORTCUTS[key]) setTool(SHORTCUTS[key]);
      else if (key === "+") stepZoom(1);
      else if (key === "-") stepZoom(-1);
      else if (key === "0") setManualZoom(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  useEffect(() => {
    if (dialogOpen) return;
    const hasFile = (e: DragEvent) => e.dataTransfer?.types.includes("Files");
    const onPaste = (e: ClipboardEvent) => {
      const files = [...(e.clipboardData?.files ?? [])];
      const model = files.find((f) => /\.glb$/i.test(f.name));
      if (model) {
        void openReferenceModel(model);
        return;
      }
      const file = files.find((f) => f.type.startsWith("image/"));
      if (file) openImport(file);
    };
    const onOver = (e: DragEvent) => {
      if (!hasFile(e)) return;
      e.preventDefault();
      setDragging(true);
    };
    const onLeave = (e: DragEvent) => {
      if (!e.relatedTarget) setDragging(false);
    };
    const onDrop = (e: DragEvent) => {
      setDragging(false);
      const file = e.dataTransfer?.files[0];
      if (!file) return;
      e.preventDefault();
      if (/\.glb$/i.test(file.name)) void openReferenceModel(file);
      else openImport(file);
    };
    window.addEventListener("paste", onPaste);
    window.addEventListener("dragover", onOver);
    window.addEventListener("dragleave", onLeave);
    window.addEventListener("drop", onDrop);
    return () => {
      window.removeEventListener("paste", onPaste);
      window.removeEventListener("dragover", onOver);
      window.removeEventListener("dragleave", onLeave);
      window.removeEventListener("drop", onDrop);
    };
  }, [dialogOpen, openImport, openReferenceModel]);

  /* ---------------- Aperçu du modèle 3D ---------------- */

  const deferredView = useDeferredValue(view);
  const mesh = useMemo(
    () =>
      mode === "3d"
        ? buildModel(deferredView.doc, deferredView.thickness, { cull: cullFaces })
        : null,
    [mode, deferredView, cullFaces]
  );
  const modelStats = mesh?.stats ?? { boxes: 0, triangles: 0, truncated: false, maxThickness: 0 };

  /** Calque de référence projeté à la taille de la toile (gris opaque, l'opacité passe par le CSS) */
  const referenceImage = useMemo(() => {
    if (!referenceMesh || !referenceVisible) return null;
    const data = renderReference(referenceMesh, doc.width, doc.height, { alpha: 1 });
    return data ? { data, width: doc.width, height: doc.height } : null;
  }, [referenceMesh, referenceVisible, doc.width, doc.height]);

  /* ---------------- Aperçu de l'outil Remplacer ---------------- */

  const replacePreview = useMemo(() => {
    if (tool !== "replace" || mode !== "2d" || !hoverCell) return null;
    const { width, height, pixels } = doc;
    if (hoverCell.x < 0 || hoverCell.y < 0 || hoverCell.x >= width || hoverCell.y >= height) {
      return null;
    }
    // Au-delà de 512 × 512, l'aperçu coûterait plus qu'il n'apporte
    if (width * height > 512 * 512) return null;
    const reference = pixels[hoverCell.y * width + hoverCell.x] ?? 0;
    const { mask, count } = similarColorMask(pixels, reference, replaceTolerance);
    return { mask, count };
  }, [tool, mode, hoverCell, doc, replaceTolerance]);

  const replaceNote =
    tool === "replace" && hoverCell
      ? replacePreview
        ? t("{count} case{s} · tol. {tol}", {
            count: replacePreview.count,
            s: replacePreview.count > 1 ? "s" : "",
            tol: replaceTolerance,
          })
        : t("tol. {tol}", { tol: replaceTolerance })
      : null;

  /* ---------------- Rendu ---------------- */

  const chooseFile = () => fileInputRef.current?.click();
  const materialVariants = {
    ready: selection !== null,
    onCreate: createVariant,
    materials,
    onSaveMaterial: saveMaterial,
    onDeleteMaterial: deleteMaterial,
    onResetMaterial: resetMaterial,
    onResetMaterials: resetMaterials,
    locked: lockedColors.map(pixelToHex),
    currentColor: color,
    onAddLocked: addLockedColor,
    onRemoveLocked: removeLockedColor,
    onClearLocked: () => {
      setLockedColors([]);
      notify(t("Plus aucune couleur conservée"));
    },
    protectedCount,
    onProtectSelection: protectSelection,
    onClearProtect: clearProtect,
    lighterIds,
  };
  const referenceLayer = {
    name: referenceName,
    triangles: referenceTriangles,
    opacity: referenceOpacity,
    visible: referenceVisible,
    onChoose: () => referenceInputRef.current?.click(),
    onOpacityChange: setReferenceOpacity,
    onToggleVisible: () => setReferenceVisible((v) => !v),
    onClear: clearReferenceModel,
  };
  const zoomLabel = zoom >= 1 ? `${zoom}×` : `${Math.round(zoom * 100)} %`;

  return (
    <div className="flex h-full flex-col bg-zinc-950">
      <header className="flex items-center gap-3 border-b border-zinc-800 bg-zinc-900 px-4 py-3">
        <h1 className="font-display text-[11px] leading-tight text-zinc-50 sm:text-xs">{t("PIXEL STUDIO")}</h1>

        <div role="tablist" aria-label={t("Mode")} className="flex gap-1 rounded-xl bg-zinc-950 p-1">
          {(
            [
              { id: "2d", label: t("Pixel art"), short: "2D", icon: Grid3x3 },
              { id: "3d", label: t("Modèle 3D"), short: "3D", icon: Box },
            ] as const
          ).map((m) => (
            <button
              key={m.id}
              type="button"
              role="tab"
              aria-selected={mode === m.id}
              onClick={() => setMode(m.id)}
              className={cn(
                "flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors",
                mode === m.id
                  ? "bg-lime-400 text-zinc-950"
                  : "text-zinc-300 hover:bg-zinc-800 hover:text-zinc-50"
              )}
            >
              <m.icon className="h-3.5 w-3.5" />
              <span className="max-sm:hidden">{m.label}</span>
              <span className="sm:hidden">{m.short}</span>
            </button>
          ))}
        </div>

        <div className="ml-auto flex items-center gap-2">
          <button
            type="button"
            onClick={toggleLang}
            aria-pressed={lang === "en"}
            aria-label={t("Changer de langue (français / anglais)")}
            title={t("Changer de langue (français / anglais)")}
            className={cn(
              "flex items-center gap-2 rounded-xl px-2.5 py-2 text-sm font-semibold transition-colors",
              "bg-zinc-800 text-zinc-100 hover:bg-zinc-700"
            )}
          >
            <Languages className="h-4 w-4" />
            <span
              className={cn(
                "relative h-4 w-7 shrink-0 rounded-full transition-colors",
                lang === "en" ? "bg-lime-400" : "bg-zinc-600"
              )}
            >
              <span
                className={cn(
                  "absolute top-0.5 h-3 w-3 rounded-full bg-zinc-950 transition-all",
                  lang === "en" ? "left-[14px]" : "left-0.5"
                )}
              />
            </span>
            <span className="tabular-nums text-xs">{lang.toUpperCase()}</span>
          </button>

          {editingLabel !== null && (
            <button
              type="button"
              onClick={stopEditing}
              title={t("Terminer la modification de cette création")}
              className="flex max-w-[16rem] items-center gap-2 rounded-xl bg-lime-400/15 px-3 py-2 text-sm font-semibold text-lime-300 ring-1 ring-lime-400/40 transition-colors hover:bg-lime-400/25"
            >
              <Pencil className="h-4 w-4 shrink-0" />
              <span className="truncate">{t("Modification : {name}", { name: editingLabel })}</span>
              <Check className="h-4 w-4 shrink-0 opacity-80" strokeWidth={2.5} />
            </button>
          )}
          <button
            type="button"
            onClick={() => setLibraryOpen(true)}
            title={t("Mes créations : aperçus, ouverture et téléchargements")}
            className="flex items-center gap-2 rounded-xl bg-zinc-800 px-3.5 py-2 text-sm font-semibold text-zinc-100 transition-colors hover:bg-zinc-700"
          >
            <Library className="h-4 w-4" />
            <span className="max-sm:sr-only">{t("Mes créations")}</span>
          </button>
          <button
            type="button"
            onClick={chooseFile}
            className="flex items-center gap-2 rounded-xl bg-zinc-800 px-3.5 py-2 text-sm font-semibold text-zinc-100 transition-colors hover:bg-zinc-700"
          >
            <ImagePlus className="h-4 w-4" />
            <span className="max-sm:sr-only">{t("Importer une image")}</span>
          </button>
        </div>
      </header>

      <div className="flex flex-1 flex-col overflow-y-auto lg:min-h-0 lg:flex-row lg:overflow-hidden">
        <aside className="shrink-0 border-b border-zinc-800 bg-zinc-900 lg:overflow-y-auto lg:border-b-0 lg:border-r">
          <Toolbar
            tool={tool}
            onToolChange={(next) => {
              setTool(next);
              setSelection(null);
            }}
            shapeFilled={shapeFilled}
            onToggleShapeFilled={() => setShapeFilled((v) => !v)}
            mirror={mirror}
            onToggleMirror={() => setMirror((v) => !v)}
            showGrid={showGrid}
            onToggleGrid={() => setShowGrid((v) => !v)}
            tolerance={replaceTolerance}
            outlineInside={outlineInside}
            onToggleOutlineInside={() => setOutlineInside((v) => !v)}
            outlineThickness={outlineThickness}
            canUndo={history.past.length > 0}
            canRedo={history.future.length > 0}
            onUndo={undo}
            onRedo={redo}
            onClear={clearCanvas}
            onTransform={transformAll}
          />
        </aside>

        <main className="flex h-[68vh] shrink-0 flex-col lg:h-auto lg:min-w-0 lg:flex-1 lg:shrink">
          <div className={cn("flex min-h-0 flex-1", mode === "3d" && "flex-col xl:flex-row")}>
            <div className="relative flex min-h-0 flex-1 flex-col">
              <div ref={scrollRef} className="dot-grid min-h-0 flex-1 overflow-auto">
              <div
                className={cn(
                  "flex min-h-full w-max min-w-full select-none items-center justify-center p-6",
                  "cursor-crosshair"
                )}
                onPointerDown={handlePadDown}
                onPointerMove={handlePadMove}
                onPointerUp={() => handlePadUp(false)}
                onPointerCancel={() => handlePadUp(true)}
                onPointerLeave={handlePadLeave}
                onContextMenu={(e) => e.preventDefault()}
              >
                <PixelCanvas
                  ref={canvasRef}
                  doc={view.doc}
                  visible={ready}
                  zoom={zoom}
                  viewport={viewport}
                  showGrid={showGrid}
                  brush={tool === "fill" || tool === "picker" ? 1 : brush}
                  showBrush={tool !== "pan" && tool !== "wand"}
                  thickness={mode === "3d" ? view.thickness : null}
                  protectedCells={activeProtect?.cells ?? null}
                  reference={referenceImage}
                  referenceAlpha={referenceOpacity / 100}
                  highlight={replacePreview?.mask ?? null}
                  selection={selection}
                  note={replaceNote}
                  hoverCell={padCell}
                  onHover={handleHover}
                  onDown={handleDown}
                  onMove={handleMove}
                  onUp={handleUp}
                />
                </div>
              </div>

              <SelectionBar
                selection={selection}
                clip={clip}
                float={float}
                onCopy={copySelectionToClip}
                onCut={cutSelection}
                onDuplicate={duplicateSelection}
                onDelete={deleteSelection}
                onPaste={() => pasteClip()}
                onPasteMode={(next) => {
                  setClip((prev) => (prev ? { ...prev, mode: next } : prev));
                  if (floatRef.current) setFloat({ ...floatRef.current, mode: next });
                }}
                onTransform={transformSelectionNow}
                onAcceptFloat={() => acceptFloat()}
                onCancelFloat={() => cancelFloat()}
                onClear={() => {
                  if (floatRef.current) cancelFloat();
                  else if (selection) setSelection(null);
                  else setClip(null);
                }}
              />
            </div>

            {mode === "3d" && mesh && (
              <ModelPreview
                mesh={mesh}
                className="h-64 shrink-0 border-t border-zinc-800 xl:h-auto xl:w-[46%] xl:flex-none xl:border-l xl:border-t-0"
              />
            )}
          </div>

          <div className="flex items-center gap-4 border-t border-zinc-800 bg-zinc-900 px-4 py-2 text-sm text-zinc-300">
            <label className="flex items-center gap-2">
              <span className="max-sm:sr-only">{mode === "3d" ? t("Pinceau") : t("Épaisseur")}</span>
              <input
                type="range"
                min={1}
                max={MAX_BRUSH}
                value={brush}
                onChange={(e) => setBrush(Number(e.target.value))}
                className="w-20 accent-lime-400 sm:w-28"
              />
              <span className="w-10 tabular-nums text-zinc-400">{brush} px</span>
            </label>
            {mode === "3d" && (
              <span className="flex items-center gap-1.5 whitespace-nowrap text-zinc-400">
                <Box className="h-4 w-4" />
                <span className="tabular-nums">{t("{n} px d'épaisseur", { n: brushThickness })}</span>
              </span>
            )}
            <span className="ml-auto whitespace-nowrap tabular-nums text-zinc-400 max-sm:hidden">
              {doc.width} × {doc.height} px
            </span>
            <div className="flex items-center gap-1 max-sm:ml-auto">
              <button
                type="button"
                onClick={() => stepZoom(-1)}
                aria-label={t("Dézoomer")}
                title={t("Dézoomer (−)")}
                className="rounded-lg p-1.5 hover:bg-zinc-800"
              >
                <Minus className="h-4 w-4" />
              </button>
              <span className="w-12 text-center tabular-nums">{zoomLabel}</span>
              <button
                type="button"
                onClick={() => stepZoom(1)}
                aria-label={t("Zoomer")}
                title={t("Zoomer (+)")}
                className="rounded-lg p-1.5 hover:bg-zinc-800"
              >
                <Plus className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setManualZoom(null)}
                aria-label={t("Ajuster à l'écran")}
                title={t("Ajuster à l'écran (0)")}
                className={cn(
                  "rounded-lg p-1.5 hover:bg-zinc-800",
                  manualZoom === null && "text-lime-400"
                )}
              >
                <Maximize className="h-4 w-4" />
              </button>
            </div>
          </div>
        </main>

        <aside className="w-full shrink-0 border-t border-zinc-800 bg-zinc-900 lg:w-[330px] lg:overflow-y-auto lg:border-l lg:border-t-0">
          {mode === "3d" ? (
            <ModelPanel
              width={doc.width}
              height={doc.height}
              onResize={resizeZone}
              thickness={brushThickness}
              onThicknessChange={setBrushThickness}
              reliefMax={reliefMax}
              onReliefMaxChange={setReliefMax}
              onRelief={applyRelief}
              reliefShift={thicknessShift}
              onReliefShiftChange={setThicknessShift}
              onShiftRelief={shiftThickness}
              reliefClip={reliefClip}
              onCopyRelief={copyRelief}
              onPasteRelief={pasteRelief}
              stats={modelStats}
              cull={cullFaces}
              onCullChange={setCullFaces}
              onExtrudeAll={extrudeAll}
              onFlattenAll={flattenAll}
              reference={referenceLayer}
              variants={materialVariants}
            />
          ) : (
          <SidePanel
            width={doc.width}
            height={doc.height}
            onResize={resizeZone}
            color={color}
            onColorChange={setColor}
            recentColors={recentColors}
            customColors={customColors}
            onAddCustomColor={() =>
              setCustomColors((prev) => (prev.includes(color) ? prev : [...prev, color]))
            }
            onRemoveCustomColor={(c) => setCustomColors((prev) => prev.filter((v) => v !== c))}
            onChooseImage={chooseFile}
            onLoadTemplate={loadTemplate}
            reference={referenceLayer}
            variants={materialVariants}
          />
          )}
        </aside>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) openImport(file);
          e.target.value = "";
        }}
      />

      <input
        ref={referenceInputRef}
        type="file"
        accept=".glb,model/gltf-binary"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void openReferenceModel(file);
          e.target.value = "";
        }}
      />

      {libraryOpen && (
        <LibraryDialog
          current={view.doc}
          currentThickness={view.thickness}
          notify={notify}
          editingId={editingLabel === null ? null : (editingRef.current?.id ?? null)}
          editingLabel={editingLabel}
          onOpen={openArtwork}
          onEdit={editArtwork}
          askName={askName}
          onClose={() => {
            setLibraryOpen(false);
            setAskName(false);
          }}
          onRename={(art) => {
            if (editingRef.current?.id !== art.id) return;
            editingRef.current = { ...editingRef.current, name: art.name };
            setEditingLabel(art.name);
          }}
          onDelete={(id) => {
            if (editingRef.current?.id === id) {
              editingRef.current = null;
              setEditingLabel(null);
            }
          }}
          onSavedNew={() => {
            // Enregistrer sous : on garde la modification en cours ouverte pour
            // pouvoir enregistrer autant de fois que voulu ensuite.
            setAskName(false);
            notify(
              editingRef.current
                ? t("Nouvelle création enregistrée — vous modifiez toujours « {name} »", {
                    name: editingRef.current.name,
                  })
                : t("Nouvelle création enregistrée")
            );
          }}
        />
      )}

      {importSource && (
        <ImportDialog
          source={importSource}
          current={doc}
          customColors={customColors}
          onCancel={() => setImportSource(null)}
          onApply={applyImport}
        />
      )}

      {dragging && (
        <div className="pointer-events-none fixed inset-0 z-40 flex items-center justify-center bg-zinc-950/80">
          <p className="rounded-2xl border-2 border-dashed border-lime-400 px-10 py-8 text-lg font-semibold text-zinc-50">{t("Déposez l'image pour l'importer")}</p>
        </div>
      )}

      {toast && (
        <div
          role="status"
          className="toast-in fixed bottom-16 left-1/2 z-50 flex w-max max-w-[calc(100vw-2rem)] -translate-x-1/2 items-center gap-2 rounded-xl bg-zinc-100 px-4 py-2 text-sm font-semibold text-zinc-900 shadow-2xl"
        >
          {toast.error ? (
            <TriangleAlert className="h-4 w-4 shrink-0 text-rose-600" strokeWidth={2.5} />
          ) : (
            <Check className="h-4 w-4 shrink-0 text-lime-600" strokeWidth={3} />
          )}
          {toast.text}
        </div>
      )}
    </div>
  );
}
