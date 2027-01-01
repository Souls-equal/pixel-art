import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeftRight,
  Check,
  Download,
  FileBox,
  FileArchive,
  Folder as FolderIcon,
  FolderInput,
  FolderOpen,
  FolderPlus,
  Layers,
  Library,
  Pencil,
  Save,
  SquareCheck,
  Trash2,
  X,
} from "lucide-react";
import { exportPng, type Snapshot } from "../lib/art";
import { buildPack, packSources } from "../lib/pack";
import { loadPackModels, savePackModels } from "../lib/storage";
import type { BloxdItem, BloxdVariant } from "../lib/bloxdItems";
import ItemPicker from "./ItemPicker";
import { buildModel, encodeGlb, normalizeThickness, type Thickness } from "../lib/model3d";
import {
  artworkFrom,
  deleteArtwork,
  deleteFolder,
  drawArtworkPreview,
  drawReliefPreview,
  fileSafeName,
  listArtworks,
  listFolders,
  modelNameOf,
  moveArtworks,
  newFolderId,
  saveArtwork,
  saveFolder,
  textureNameOf,
  toggleNameFormat,
  type Artwork,
  type Folder,
} from "../lib/library";
import { useI18n } from "../lib/i18n";
import { cn } from "../utils/cn";
import { buttonClass, inputClass } from "./ui";

interface Props {
  current: Snapshot;
  currentThickness: Thickness;
  notify: (text: string, error?: boolean) => void;
  /** Ouvre une copie : rien n'est réécrit dans la galerie */
  onOpen: (artwork: Artwork) => void;
  /** Ouvre pour modifier : les changements sont enregistrés dans la création */
  onEdit: (artwork: Artwork) => void;
  /** Identifiant de la création en cours de modification */
  editingId: string | null;
  /** Nom de la création en cours de modification */
  editingLabel: string | null;
  onClose: () => void;
  onRename: (artwork: Artwork) => void;
  onDelete: (id: string) => void;
  /** Une nouvelle création vient d'être enregistrée (la modification continue) */
  onSavedNew: () => void;
  /** Ctrl+S hors modification : le champ du nom prend le focus en arrivant */
  askName?: boolean;
}

const PREVIEW = 104;
/** Filtre « toutes les créations » */
const ALL = "all";
type Filter = string | null | typeof ALL;

function saveBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

const dateLabel = (ms: number, locale: string) =>
  new Date(ms).toLocaleDateString(locale, {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });

interface FileNameFieldProps {
  /** Libellé au-dessus du champ (« Texture .png », « Modèle .glb ») */
  label: string;
  value: string;
  placeholder: string;
  ariaLabel: string;
  title: string;
  /** Nom visé par la flèche, pour la bulle (« golden_sword.png ») */
  next: string;
  toggleLabel: string;
  onChange: (value: string) => void;
  /** Enregistrement quand le champ perd le focus */
  onCommit: (value: string) => void;
  onToggle: () => void;
}

/** Champ de nom de fichier avec la flèche ↔ qui bascule snake_case ↔ Majuscules */
function FileNameField({
  label,
  value,
  placeholder,
  ariaLabel,
  title,
  next,
  toggleLabel,
  onChange,
  onCommit,
  onToggle,
}: FileNameFieldProps) {
  const { t } = useI18n();
  return (
    <label className="min-w-0 text-[10px] font-semibold uppercase tracking-wide text-zinc-500">
      {label}
      <span className="relative mt-0.5 block">
        <input
          type="text"
          value={value}
          placeholder={placeholder}
          spellCheck={false}
          aria-label={ariaLabel}
          title={title}
          onChange={(e) => onChange(e.target.value)}
          onBlur={(e) => onCommit(e.target.value)}
          className={cn(inputClass, "h-7 min-w-0 px-1.5 pr-6 text-[11px]")}
        />
        <button
          type="button"
          aria-label={toggleLabel}
          title={t("Changer le format : {name}", { name: next })}
          onClick={onToggle}
          className="absolute right-0.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-zinc-500 transition-colors hover:bg-zinc-800 hover:text-lime-300"
        >
          <ArrowLeftRight className="h-3 w-3" />
        </button>
      </span>
    </label>
  );
}

export default function LibraryDialog({
  current,
  currentThickness,
  notify,
  onOpen,
  onEdit,
  editingId,
  editingLabel,
  onClose,
  onRename,
  onDelete,
  onSavedNew,
  askName = false,
}: Props) {
  const { lang, t } = useI18n();
  /** « 3 créations » / « 3 creations » */
  const plural = (n: number, mot: "création" | "dossier") =>
    t(mot === "création" ? "{n} création{s}" : "{n} dossier{s}", { n, s: n > 1 ? "s" : "" });
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [items, setItems] = useState<Artwork[] | null>(null);
  const [folders, setFolders] = useState<Folder[]>([]);
  const [filter, setFilter] = useState<Filter>(ALL);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [name, setName] = useState("");
  const nameRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  /** Création d'un dossier : champ ouvert en bas de la liste */
  const [newFolder, setNewFolder] = useState<string | null>(null);
  /** Renommage d'un dossier, dans la liste */
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null);
  /** Échap dans un champ de dossier : ne pas valider en quittant le champ */
  const cancelDraft = useRef(false);
  /** Dossier racine de l'archive du pack de textures */
  const [packName, setPackName] = useState("pixel-studio-pack");
  const [packBusy, setPackBusy] = useState(false);
  /** Inclure les modèles `.glb` : sinon Bloxd garde les siens */
  const [packModels, setPackModels] = useState(loadPackModels);

  useEffect(() => {
    const dialog = dialogRef.current!;
    if (!dialog.open) dialog.showModal();
    Promise.all([listArtworks(), listFolders()])
      .then(([list, fols]) => {
        setItems(list);
        setFolders(fols);
        setName((n) => n || t("Création {n}", { n: list.length + 1 }));
      })
      .catch(() => {
        setItems([]);
        setName((n) => n || t("Création {n}", { n: 1 }));
      });
  }, []);

  // Ctrl+S hors modification : on arrive directement sur le nom à choisir
  useEffect(() => {
    if (!askName || items === null) return;
    const el = nameRef.current;
    if (!el) return;
    el.focus();
    el.select();
  }, [askName, items]);

  const all = items ?? [];
  const counts = useMemo(() => {
    const map = new Map<string, number>();
    let loose = 0;
    for (const art of all) {
      const id = art.folder ?? null;
      if (id) map.set(id, (map.get(id) ?? 0) + 1);
      else loose++;
    }
    return { map, loose, total: all.length };
  }, [all]);

  const visible = useMemo(
    () =>
      all.filter((art) => {
        if (filter === ALL) return true;
        const id = art.folder ?? null;
        return id === filter;
      }),
    [all, filter]
  );

  const folderName = (id: string | null | undefined) =>
    folders.find((f) => f.id === id)?.name ?? null;

  /* ---------------- Sélection ---------------- */

  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const selectAllVisible = () => setSelected(new Set(visible.map((a) => a.id)));
  const clearSelection = () => setSelected(new Set());

  const changeFilter = (next: Filter) => {
    setFilter(next);
    clearSelection();
  };

  /* ---------------- Dossiers ---------------- */

  const createFolder = async (rawName: string, withSelection: boolean) => {
    const clean = rawName.trim() || "Nouveau dossier";
    const folder: Folder = { id: newFolderId(), name: clean, createdAt: Date.now() };
    setFolders((prev) => [...prev, folder].sort((a, b) => a.name.localeCompare(b.name, lang === "en" ? "en" : "fr")));
    await saveFolder(folder);
    if (withSelection && selected.size > 0) {
      const ids = [...selected];
      await moveArtworks(ids, folder.id);
      const moved = new Set(ids);
      setItems((prev) =>
        (prev ?? []).map((a) => (moved.has(a.id) ? { ...a, folder: folder.id } : a))
      );
      clearSelection();
      notify(t("{n} création{s} rangée{s} dans « {folder} »", { n: ids.length, s: ids.length > 1 ? "s" : "", folder: clean }));
    } else {
      notify(t("Dossier « {folder} » créé", { folder: clean }));
    }
    setFilter(folder.id);
    return folder;
  };

  const renameFolder = async (folder: Folder, rawName: string) => {
    const clean = rawName.trim();
    setRenaming(null);
    if (!clean || clean === folder.name) return;
    setFolders((prev) =>
      prev.map((f) => (f.id === folder.id ? { ...f, name: clean } : f)).sort((a, b) => a.name.localeCompare(b.name, lang === "en" ? "en" : "fr"))
    );
    await saveFolder({ ...folder, name: clean });
    notify(t("Dossier renommé en « {folder} »", { folder: clean }));
  };

  const removeFolder = async (folder: Folder) => {
    setFolders((prev) => prev.filter((f) => f.id !== folder.id));
    setItems((prev) => (prev ?? []).map((a) => (a.folder === folder.id ? { ...a, folder: null } : a)));
    if (filter === folder.id) changeFilter(ALL);
    await deleteFolder(folder.id);
    notify(t("Dossier « {folder} » supprimé — ses créations sont dans « Sans dossier »", { folder: folder.name }));
  };

  const moveSelection = async (target: string | null) => {
    if (selected.size === 0) return;
    const ids = [...selected];
    await moveArtworks(ids, target);
    const moved = new Set(ids);
    setItems((prev) => (prev ?? []).map((a) => (moved.has(a.id) ? { ...a, folder: target } : a)));
    clearSelection();
    notify(
      t("{n} création{s} → {folder}", {
        n: ids.length,
        s: ids.length > 1 ? "s" : "",
        folder: target ? `« ${folderName(target)} »` : t("« Sans dossier »"),
      })
    );
  };

  const removeSelection = async () => {
    if (selected.size === 0) return;
    const ids = [...selected];
    if (!window.confirm(t("Supprimer {n} création{s} ? Cette action est définitive.", { n: ids.length, s: ids.length > 1 ? "s" : "" })))
      return;
    for (const id of ids) {
      await deleteArtwork(id);
      onDelete(id);
    }
    const gone = new Set(ids);
    setItems((prev) => (prev ?? []).filter((a) => !gone.has(a.id)));
    clearSelection();
    notify(t("{n} création{s} supprimée{s}", { n: ids.length, s: ids.length > 1 ? "s" : "" }));
  };

  /* ---------------- Création / ouverture ---------------- */

  const saveCurrent = async () => {
    if (busy) return;
    setBusy(true);
    const target = filter === ALL || filter === null ? null : filter;
    const art = {
      ...artworkFrom(current, currentThickness, name || "Sans titre"),
      folder: target,
    };
    await saveArtwork(art);
    setItems((prev) => [art, ...(prev ?? []).filter((a) => a.id !== art.id)]);
    setBusy(false);
    notify(
      target
        ? t("« {name} » enregistré dans « {folder} » comme nouvelle création", {
            name: art.name,
            folder: folderName(target) ?? "",
          })
        : t("« {name} » enregistré comme nouvelle création", { name: art.name })
    );
    setName(t("Création {n}", { n: (items?.length ?? 0) + 2 }));
    onSavedNew();
  };

  const rename = async (art: Artwork, value: string) => {
    const clean = value.trim() || art.name;
    const next: Artwork = { ...art, name: clean };
    setItems((prev) => (prev ?? []).map((a) => (a.id === art.id ? next : a)));
    await saveArtwork(next);
    onRename(next);
  };

  const remove = async (art: Artwork) => {
    if (!window.confirm(t("Supprimer « {name} » ? Cette action est définitive.", { name: art.name }))) return;
    await deleteArtwork(art.id);
    setItems((prev) => (prev ?? []).filter((a) => a.id !== art.id));
    setSelected((prev) => {
      const next = new Set(prev);
      next.delete(art.id);
      return next;
    });
    onDelete(art.id);
    notify(t("Création supprimée"));
  };

  /** Noms de fichiers d'une création (texture `.png` et modèle `.glb`) */
  const setFileNames = async (art: Artwork, patch: { textureName?: string; modelName?: string }) => {
    const clean = (v: string | undefined) => (v ?? "").trim() || undefined;
    const next: Artwork = {
      ...art,
      textureName: "textureName" in patch ? clean(patch.textureName) : art.textureName,
      modelName: "modelName" in patch ? clean(patch.modelName) : art.modelName,
    };
    // Le champ est déjà à jour dans `items` : on enregistre quand même sur disque
    setItems((prev) => (prev ?? []).map((a) => (a.id === art.id ? next : a)));
    await saveArtwork(next);
  };

  /**
   * Item Bloxd choisi : les deux noms sont **remplacés** par ceux du pack
   * (`wooden_sword.png` + `Wood Sword.glb`), quelle que soit la saisie
   * précédente. Les champs restent modifiables ensuite.
   */
  const applyItem = async (art: Artwork, item: BloxdItem, variant?: BloxdVariant) => {
    const textureName = variant?.texture ?? item.texture;
    const modelName = variant?.model ?? item.model;
    await setFileNames(art, { textureName, modelName });
    const files = `textures/${textureName}.png + models/${modelName}.glb`;
    notify(
      variant
        ? t("Item « {item} », état « {state} » appliqué : {files}", {
            item: item.name,
            state: variant.label,
            files,
          })
        : t("Item « {item} » appliqué : {files}", { item: item.name, files })
    );
  };

  const downloadPng = async (art: Artwork) => {
    const blob = await exportPng(art, null);
    if (!blob) {
      notify(t("L'export a échoué"), true);
      return;
    }
    saveBlob(blob, `${fileSafeName(textureNameOf(art))}.png`);
  };

  const downloadGlb = (art: Artwork) => {
    // L'épaisseur est prise telle quelle : un modèle à 0 px reste plat
    const map = normalizeThickness(art.thickness, art.width, art.height);
    if (!map.some((t) => t > 0)) {
      notify(t("Modèle entièrement à 0 px : aucun volume, donc pas de .glb"), true);
      return;
    }
    const mesh = buildModel(art, map, { cull: true });
    if (mesh.stats.boxes === 0) {
      notify(t("Modèle vide : aucun pixel coloré"), true);
      return;
    }
    const name = fileSafeName(modelNameOf(art));
    const glb = encodeGlb(mesh, name, { colors: "texture" });
    saveBlob(new Blob([glb], { type: "model/gltf-binary" }), `${name}.glb`);
  };

  /**
   * Pack de textures : archive ZIP des créations sélectionnées (ou de toute la
   * galerie s'il n'y en a pas), avec `<pack>/textures/<nom>.png` et
   * `<pack>/models/<nom>.glb`.
   */
  const exportPack = async () => {
    const targets = selected.size > 0 ? all.filter((a) => selected.has(a.id)) : all;
    if (targets.length === 0) {
      notify(t("Aucune création à exporter"), true);
      return;
    }
    setPackBusy(true);
    try {
      const sources = packSources(
        targets,
        editingId !== null && current
          ? { id: editingId, doc: current, thickness: currentThickness }
          : null
      );
      const report = await buildPack(sources, {
        packName,
        colors: "texture",
        cull: true,
        models: packModels,
      });
      saveBlob(report.blob, `${fileSafeName(packName, "pixel-studio-pack")}.zip`);

      // Ce qui n'a pas de modèle : sans nom, plat, trop lourd ou trop dense
      const loose = report.unnamed + report.flat + report.heavy + report.skipped;
      const notes: string[] = [];
      if (report.unnamed > 0) {
        notes.push(
          t("({n} création{s} sans nom ignorée{s} : ni texture ni modèle à nommer)", {
            n: report.unnamed,
            s: report.unnamed > 1 ? "s" : "",
          })
        );
      }
      if (report.flat > 0) {
        notes.push(
          t("({n} modèle{s} entièrement à 0 px laissé{s} à Bloxd : sans volume)", {
            n: report.flat,
            s: report.flat > 1 ? "s" : "",
          })
        );
      }
      if (report.heavy > 0) {
        notes.push(
          t("({n} modèle{s} de plus de 4 Mio laissé{s} à Bloxd : le jeu les refuse)", {
            n: report.heavy,
            s: report.heavy > 1 ? "s" : "",
          })
        );
      }
      if (report.skipped > 0) {
        notes.push(
          t("({n} création{s} en texture seule : sans volume ou trop dense{s})", {
            n: report.skipped,
            s: report.skipped > 1 ? "s" : "",
          })
        );
      }
      notify(
        (!packModels
          ? t("Pack .zip : {textures} textures, sans modèles .glb", { textures: report.textures })
          : t("Pack .zip : {textures} textures et {models} modèles prêts pour Bloxd", {
              textures: report.textures,
              models: report.models,
            })) + (loose > 0 && packModels ? " " + notes.join(" ") : "")
      );
    } finally {
      setPackBusy(false);
    }
  };

  /* ---------------- Rendu ---------------- */

  const rowClass = (active: boolean) =>
    cn(
      "flex items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs font-semibold transition-colors",
      active
        ? "bg-lime-400/15 text-lime-300 ring-1 ring-lime-400/40"
        : "text-zinc-300 hover:bg-zinc-800"
    );

  const filterLabel =
    filter === ALL
      ? t("Toutes les créations")
      : filter === null
        ? t("Sans dossier")
        : (folderName(filter) ?? "");

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="library-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      className="m-auto h-[min(820px,calc(100dvh-1.5rem))] max-h-none w-[min(1120px,calc(100vw-1.5rem))] max-w-none overflow-hidden rounded-2xl border border-zinc-700 bg-zinc-900 text-zinc-100 backdrop:bg-black/70"
    >
      <div className="flex h-full flex-col">
        <div className="flex items-center gap-3 border-b border-zinc-800 px-5 py-3">
          <Library className="h-5 w-5 shrink-0 text-lime-400" />
          <div className="min-w-0">
            <h2 id="library-title" className="flex items-center gap-2 font-semibold">
              {t("Mes créations")}
              {editingLabel !== null && (
                <span className="rounded-full bg-lime-400/15 px-2 py-0.5 text-[11px] font-semibold text-lime-300 ring-1 ring-lime-400/40">
                  {t("modification : {name}", { name: editingLabel })}
                </span>
              )}
            </h2>
            <p className="text-xs text-zinc-400">
              {items === null
                ? t("Chargement…")
                : `${plural(counts.total, "création")} · ${plural(folders.length, "dossier")}`}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("Fermer")}
            className={cn(buttonClass, "ml-auto")}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 border-b border-zinc-800 bg-zinc-950/50 px-5 py-3">
          <label className="text-xs text-zinc-300">
            {t("Nom")}
            <input
              ref={nameRef}
              type="text"
              value={name}
              spellCheck={false}
              onChange={(e) => setName(e.target.value)}
              className={cn(inputClass, "mt-1 w-56")}
              placeholder={t("Ma création")}
            />
          </label>
          <button
            type="button"
            onClick={saveCurrent}
            disabled={busy}
            className="mt-4 flex items-center gap-2 rounded-lg bg-lime-400 px-3 py-2 text-sm font-bold text-zinc-950 transition-colors hover:bg-lime-300 disabled:opacity-50"
          >
            <Save className="h-4 w-4" strokeWidth={2.5} />
            {editingLabel === null
              ? t("Enregistrer la création actuelle")
              : t("Enregistrer comme nouvelle création")}
          </button>
          {askName && editingLabel === null && (
            <p className="mt-4 text-xs font-semibold text-lime-300">
              {t("Choisissez un nom puis « Enregistrer »")}
            </p>
          )}
          <p className="mt-4 text-xs text-zinc-500">
            {editingLabel === null
              ? filter === ALL || filter === null
                ? t("Le pixel art et son modèle 3D (épaisseurs) sont conservés ensemble.")
                : t("Elle sera rangée dans « {folder} ».", { folder: folderName(filter) ?? "" })
              : t("Vous modifiez une création : « Modifier » l'enregistre directement, ce bouton en crée une nouvelle.")}
          </p>
        </div>

        <div className="flex min-h-0 flex-1 flex-col sm:flex-row">
          {/* Dossiers */}
          <aside className="flex shrink-0 gap-1 overflow-x-auto border-b border-zinc-800 bg-zinc-950/40 p-2 sm:w-56 sm:flex-col sm:overflow-y-auto sm:border-b-0 sm:border-r sm:p-3">
            <button
              type="button"
              onClick={() => changeFilter(ALL)}
              className={cn(rowClass(filter === ALL), "w-auto shrink-0 sm:w-full")}
            >
              <Layers className="h-4 w-4 shrink-0" />
              <span className="truncate whitespace-nowrap">{t("Toutes")}</span>
              <span className="ml-auto tabular-nums opacity-60">{counts.total}</span>
            </button>
            <button
              type="button"
              onClick={() => changeFilter(null)}
              className={cn(rowClass(filter === null), "w-auto shrink-0 sm:w-full")}
            >
              <FolderOpen className="h-4 w-4 shrink-0" />
              <span className="truncate whitespace-nowrap">{t("Sans dossier")}</span>
              <span className="ml-auto tabular-nums opacity-60">{counts.loose}</span>
            </button>

            {folders.map((folder) => {
              const active = filter === folder.id;
              if (renaming?.id === folder.id) {
                return (
                  <input
                    key={folder.id}
                    autoFocus
                    value={renaming.name}
                    spellCheck={false}
                    aria-label={t("Nom du dossier")}
                    onChange={(e) => setRenaming({ id: folder.id, name: e.target.value })}
                    onBlur={(e) => {
                      const value = e.target.value;
                      const cancelled = cancelDraft.current;
                      cancelDraft.current = false;
                      setRenaming(null);
                      if (!cancelled) void renameFolder(folder, value);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") e.currentTarget.blur();
                      if (e.key === "Escape") {
                        cancelDraft.current = true;
                        setRenaming(null);
                      }
                    }}
                    className={cn(inputClass, "h-8 min-w-0 text-xs")}
                  />
                );
              }
              return (
                <div key={folder.id} className="group flex w-auto shrink-0 items-center gap-1 sm:w-full">
                  <button
                    type="button"
                    onClick={() => changeFilter(folder.id)}
                    onDoubleClick={() => setRenaming({ id: folder.id, name: folder.name })}
                    title={t("Double-clic pour renommer")}
                    className={cn(rowClass(active), "min-w-0 flex-1")}
                  >
                    <FolderIcon className="h-4 w-4 shrink-0" />
                    <span className="truncate whitespace-nowrap">{folder.name}</span>
                    <span className="ml-auto tabular-nums opacity-60">
                      {counts.map.get(folder.id) ?? 0}
                    </span>
                  </button>
                  <div className="ml-1 hidden shrink-0 items-center gap-0.5 sm:flex">
                    <button
                      type="button"
                      onClick={() => setRenaming({ id: folder.id, name: folder.name })}
                      aria-label={t("Renommer {name}", { name: folder.name })}
                      title={t("Renommer")}
                      className="rounded p-1 text-zinc-500 hover:bg-zinc-800 hover:text-zinc-200"
                    >
                      <Pencil className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => removeFolder(folder)}
                      aria-label={t("Supprimer {name}", { name: folder.name })}
                      title={t("Supprimer le dossier (les créations sont conservées)")}
                      className="rounded p-1 text-zinc-500 hover:bg-red-500/20 hover:text-red-300"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              );
            })}

            {newFolder === null ? (
              <button
                type="button"
                onClick={() => {
                  cancelDraft.current = false;
                  setNewFolder("");
                }}
                className={cn(
                  buttonClass,
                  "mt-1 shrink-0 gap-1 text-xs whitespace-nowrap sm:w-full"
                )}
              >
                <FolderPlus className="h-3.5 w-3.5" />{t("Nouveau dossier")}</button>
            ) : (
              <input
                autoFocus
                value={newFolder}
                spellCheck={false}
                placeholder={t("Nom du dossier")}
                aria-label={t("Nom du nouveau dossier")}
                onChange={(e) => setNewFolder(e.target.value)}
                onBlur={(e) => {
                  const value = e.target.value;
                  const cancelled = cancelDraft.current;
                  cancelDraft.current = false;
                  setNewFolder(null);
                  if (!cancelled && value.trim()) void createFolder(value, false);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") e.currentTarget.blur();
                  if (e.key === "Escape") {
                    cancelDraft.current = true;
                    setNewFolder(null);
                  }
                }}
                className={cn(inputClass, "mt-1 h-8 min-w-0 text-xs")}
              />
            )}
          </aside>

          <div className="flex min-h-0 min-w-0 flex-1 flex-col">
            {/* Barre de sélection */}
            <div className="flex flex-wrap items-center gap-2 border-b border-zinc-800 px-4 py-2 text-xs text-zinc-400">
              <span className="font-semibold text-zinc-200">{filterLabel}</span>
              <span className="tabular-nums">
                {plural(visible.length, "création")}
                {selected.size > 0
                  ? t(" · {n} sélectionnée{s}", { n: selected.size, s: selected.size > 1 ? "s" : "" })
                  : ""}
              </span>
              <div className="ml-auto flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={selectAllVisible}
                  disabled={visible.length === 0}
                  className={cn(buttonClass, "gap-1 px-2 py-1 text-xs")}
                >
                  <SquareCheck className="h-3.5 w-3.5" />{t("Tout sélectionner")}</button>
                {selected.size > 0 && (
                  <button
                    type="button"
                    onClick={clearSelection}
                    className={cn(buttonClass, "gap-1 px-2 py-1 text-xs")}
                  >
                    <X className="h-3.5 w-3.5" />{t("Désélectionner")}</button>
                )}
              </div>
            </div>

            {/* Pack de textures : noms de fichiers par création + sélection */}
            <div className="flex flex-wrap items-center gap-2 border-b border-zinc-800 bg-zinc-900/40 px-4 py-2 text-xs">
              <FileArchive className="h-4 w-4 shrink-0 text-lime-400" />
              <span className="font-semibold text-zinc-200">{t("Pack de textures (.zip)")}</span>
              <label className="flex items-center gap-1.5 text-zinc-400">
                {t("Dossier du pack")}
                <input
                  type="text"
                  value={packName}
                  spellCheck={false}
                  onChange={(e) => setPackName(e.target.value)}
                  aria-label={t("Dossier racine de l'archive")}
                  className={cn(inputClass, "h-7 w-40 text-xs")}
                />
              </label>
              <label
                className="flex items-center gap-1.5 text-zinc-400"
                title={t(
                  "Bloxd refuse les modèles de plus de 4 Mio et, pour les blocs, ses modèles par défaut sont souvent plus jolis : décochez pour n'exporter que les textures."
                )}
              >
                <input
                  type="checkbox"
                  checked={packModels}
                  onChange={(e) => {
                    setPackModels(e.target.checked);
                    savePackModels(e.target.checked);
                  }}
                  aria-label={t("Inclure les modèles .glb dans le pack")}
                  className="h-3.5 w-3.5 accent-lime-400"
                />
                {t("Modèles .glb")}
              </label>
              <span className="text-zinc-500">
                {selected.size > 0
                  ? t("{n} sélectionnée{s} dans le pack", {
                      n: selected.size,
                      s: selected.size > 1 ? "s" : "",
                    })
                  : t("toutes les créations")}
              </span>
              <button
                type="button"
                onClick={() => void exportPack()}
                disabled={packBusy || all.length === 0}
                title={t("Le pack contient les créations cochées, ou toute la galerie si rien n'est coché")}
                className={cn(
                  buttonClass,
                  "ml-auto gap-1 px-2 py-1 text-xs disabled:cursor-not-allowed disabled:opacity-40"
                )}
              >
                <FileArchive className="h-3.5 w-3.5" />
                {packBusy ? t("Création du .zip…") : t("Télécharger le .zip")}
              </button>
            </div>

            {selected.size > 0 && (
              <div className="flex flex-wrap items-center gap-2 border-b border-lime-400/20 bg-lime-400/5 px-4 py-2 text-xs">
                <span className="flex items-center gap-1.5 font-semibold text-lime-300">
                  <Check className="h-4 w-4" strokeWidth={2.5} />
                  {t("{n} sélectionnée{s}", { n: selected.size, s: selected.size > 1 ? "s" : "" })}
                </span>
                <label className="ml-2 flex items-center gap-1.5 text-zinc-300">
                  <FolderInput className="h-3.5 w-3.5" />
                  {t("Déplacer vers")}
                  <select
                    value=""
                    onChange={(e) => {
                      const value = e.target.value;
                      e.target.value = "";
                      if (!value) return;
                      void moveSelection(value === "none" ? null : value);
                    }}
                    aria-label={t("Déplacer la sélection vers un dossier")}
                    className="rounded-lg border border-zinc-700 bg-zinc-950 px-2 py-1 text-xs text-zinc-100 outline-none focus:border-lime-400"
                  >
                    <option value="">{t("Choisir…")}</option>
                    <option value="none">{t("Sans dossier")}</option>
                    {folders.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.name}
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  type="button"
                  onClick={() => {
                    void createFolder("Nouveau dossier", true).then((folder) =>
                      setRenaming({ id: folder.id, name: folder.name })
                    );
                  }}
                  className={cn(buttonClass, "gap-1 px-2 py-1 text-xs")}
                  title={t("Créer un dossier et y ranger la sélection")}
                >
                  <FolderPlus className="h-3.5 w-3.5" />{t("Dossier avec la sélection")}</button>
                <button
                  type="button"
                  onClick={() => void removeSelection()}
                  className={cn(
                    buttonClass,
                    "ml-auto gap-1 px-2 py-1 text-xs text-red-300 hover:bg-red-500/20 hover:text-red-200"
                  )}
                >
                  <Trash2 className="h-3.5 w-3.5" />{t("Supprimer")}</button>
              </div>
            )}

            <div className="min-h-0 flex-1 overflow-y-auto p-4">
              {items !== null && visible.length === 0 && (
                <div className="rounded-xl border border-dashed border-zinc-700 p-8 text-center text-sm text-zinc-400">
                  {counts.total === 0
                    ? t("Enregistrez votre dessin avec le bouton ci-dessus : il apparaîtra ici avec son aperçu en pixel art, son volume 3D et ses boutons de téléchargement.")
                    : filter === ALL
                      ? t("Aucune création.")
                      : t("Ce dossier est vide : sélectionnez des créations puis « Déplacer vers » pour les y ranger.")}
                </div>
              )}

              <div className="grid grid-cols-[repeat(auto-fill,minmax(228px,1fr))] gap-3">
                {visible.map((art) => {
                  const picked = selected.has(art.id);
                  return (
                    <div
                      key={art.id}
                      className={cn(
                        "rounded-xl border bg-zinc-950 p-2 transition-colors",
                        picked
                          ? "border-lime-400/70 ring-1 ring-lime-400/40"
                          : "border-zinc-800 hover:border-zinc-600"
                      )}
                    >
                      <div className="relative flex gap-2">
                        <canvas
                          ref={(el) => {
                            if (el) drawArtworkPreview(el, art);
                          }}
                          width={PREVIEW}
                          height={PREVIEW}
                          aria-label={t("Aperçu pixel art de {name}", { name: art.name })}
                          onClick={() => onOpen(art)}
                          title={t("Ouvrir dans l'éditeur")}
                          className="h-[104px] w-1/2 cursor-pointer rounded-md bg-[repeating-conic-gradient(#3f3f46_0_25%,#27272a_0_50%)] bg-[length:16px_16px]"
                        />
                        <canvas
                          ref={(el) => {
                            if (el && art.thickness) drawReliefPreview(el, art, art.thickness);
                          }}
                          width={PREVIEW}
                          height={PREVIEW}
                          aria-label={t("Aperçu 3D de {name}", { name: art.name })}
                          onClick={() => onOpen(art)}
                          title={t("Ouvrir dans l'éditeur (modèle 3D)")}
                          className="h-[104px] w-1/2 cursor-pointer rounded-md bg-zinc-900"
                        />
                        <label
                          className={cn(
                            "absolute left-1 top-1 flex h-6 w-6 cursor-pointer items-center justify-center rounded-md ring-1 transition-colors",
                            picked
                              ? "bg-lime-400 text-zinc-950 ring-lime-300"
                              : "bg-zinc-950/80 text-transparent ring-zinc-600 hover:text-zinc-300"
                          )}
                          title={picked ? t("Retirer de la sélection") : t("Sélectionner")}
                        >
                          <Check className="h-3.5 w-3.5" strokeWidth={3} />
                          <input
                            type="checkbox"
                            checked={picked}
                            onChange={() => toggle(art.id)}
                            aria-label={t("Sélectionner {name}", { name: art.name })}
                            className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                          />
                        </label>
                      </div>

                      <input
                        type="text"
                        value={art.name}
                        spellCheck={false}
                        aria-label={t("Nom de la création")}
                        onChange={(e) => {
                          const value = e.target.value;
                          setItems((prev) =>
                            (prev ?? []).map((a) => (a.id === art.id ? { ...a, name: value } : a))
                          );
                        }}
                        onBlur={(e) => rename(art, e.target.value)}
                        className={cn(
                          "mt-2 w-full rounded border border-transparent bg-transparent px-1 py-0.5 text-sm font-semibold text-zinc-100 outline-none hover:border-zinc-700 focus:border-lime-400"
                        )}
                      />
                      <div className="mt-1.5 grid grid-cols-2 gap-1 px-0.5">
                        <FileNameField
                          label={t("Texture .png")}
                          value={art.textureName ?? ""}
                          placeholder={art.name}
                          ariaLabel={t("Nom de la texture (.png)")}
                          title={t("Nom du fichier .png dans le pack (vide : le nom de la création)")}
                          toggleLabel={t("Changer le format du nom de la texture")}
                          next={`${toggleNameFormat(textureNameOf(art))}.png`}
                          onChange={(value) =>
                            setItems((prev) =>
                              (prev ?? []).map((a) =>
                                a.id === art.id ? { ...a, textureName: value } : a
                              )
                            )
                          }
                          onCommit={(value) => void setFileNames(art, { textureName: value })}
                          onToggle={() =>
                            void setFileNames(art, {
                              textureName: toggleNameFormat(textureNameOf(art)),
                            })
                          }
                        />
                        <FileNameField
                          label={t("Modèle .glb")}
                          value={art.modelName ?? ""}
                          placeholder={art.name}
                          ariaLabel={t("Nom du modèle (.glb)")}
                          title={t("Nom du fichier .glb dans le pack (vide : le nom de la création)")}
                          toggleLabel={t("Changer le format du nom du modèle")}
                          next={`${toggleNameFormat(modelNameOf(art))}.glb`}
                          onChange={(value) =>
                            setItems((prev) =>
                              (prev ?? []).map((a) =>
                                a.id === art.id ? { ...a, modelName: value } : a
                              )
                            )
                          }
                          onCommit={(value) => void setFileNames(art, { modelName: value })}
                          onToggle={() =>
                            void setFileNames(art, { modelName: toggleNameFormat(modelNameOf(art)) })
                          }
                        />
                      </div>

                      <ItemPicker
                        className="mt-1"
                        onPick={(item, variant) => void applyItem(art, item, variant)}
                      />

                      <p className="mt-1 flex flex-wrap items-center gap-1 px-1 text-[11px] tabular-nums text-zinc-500">
                        {art.width} × {art.height} px · {dateLabel(art.updatedAt, lang === "en" ? "en-GB" : "fr-FR")}
                        {art.folder && filter === ALL && (
                          <span className="rounded bg-zinc-800 px-1 text-zinc-300">
                            {folderName(art.folder) ?? t("dossier supprimé")}
                          </span>
                        )}
                        {editingId === art.id && (
                          <span className="rounded bg-lime-400/15 px-1 font-semibold text-lime-300">
                            {t("en modification")}
                          </span>
                        )}
                      </p>

                      <div className="mt-2 grid grid-cols-2 gap-1">
                        <button
                          type="button"
                          onClick={() => onEdit(art)}
                          className={cn(
                            buttonClass,
                            "gap-1 bg-lime-400 text-xs text-zinc-950 hover:bg-lime-300"
                          )}
                          title={t("Modifier cette création : les changements y sont enregistrés directement")}
                        >
                          <Pencil className="h-3.5 w-3.5" strokeWidth={2.5} />{t("Modifier")}</button>
                        <button
                          type="button"
                          onClick={() => onOpen(art)}
                          className={cn(buttonClass, "gap-1 text-xs")}
                          title={t("Ouvrir une copie dans l'éditeur (la création reste intacte)")}
                        >
                          <FolderOpen className="h-3.5 w-3.5" />{t("Ouvrir")}</button>
                        <button
                          type="button"
                          onClick={() => downloadPng(art)}
                          className={cn(buttonClass, "gap-1 text-xs")}
                          title={t("Télécharger le PNG")}
                        >
                          <Download className="h-3.5 w-3.5" />{t("PNG")}</button>
                        <button
                          type="button"
                          onClick={() => downloadGlb(art)}
                          className={cn(buttonClass, "gap-1 text-xs")}
                          title={t("Télécharger le modèle .glb")}
                        >
                          <FileBox className="h-3.5 w-3.5" />
                          .glb
                        </button>
                        <button
                          type="button"
                          onClick={() => remove(art)}
                          className={cn(
                            buttonClass,
                            "col-span-2 gap-1 text-xs text-red-300 hover:bg-red-500/20 hover:text-red-200"
                          )}
                          title={t("Supprimer")}
                        >
                          <Trash2 className="h-3.5 w-3.5" />{t("Suppr.")}</button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>
    </dialog>
  );
}
