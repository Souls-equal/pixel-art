import { useEffect, useRef, useState } from "react";
import { Download, FileBox, FolderOpen, Library, Pencil, Save, Trash2, X } from "lucide-react";
import { exportPng, type Snapshot } from "../lib/art";
import { autoThickness } from "../lib/relief";
import { buildModel, encodeGlb, type Thickness } from "../lib/model3d";
import {
  artworkFrom,
  deleteArtwork,
  drawArtworkPreview,
  drawReliefPreview,
  fileSafeName,
  listArtworks,
  saveArtwork,
  type Artwork,
} from "../lib/library";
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
  /** Une nouvelle création vient d'être enregistrée (la copie est détachée) */
  onSavedNew: () => void;
}

const PREVIEW = 104;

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

const dateLabel = (ms: number) =>
  new Date(ms).toLocaleDateString("fr-FR", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });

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
}: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [items, setItems] = useState<Artwork[] | null>(null);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const dialog = dialogRef.current!;
    if (!dialog.open) dialog.showModal();
    listArtworks()
      .then((list) => {
        setItems(list);
        setName((n) => n || `Création ${list.length + 1}`);
      })
      .catch(() => {
        setItems([]);
        setName((n) => n || "Création 1");
      });
  }, []);

  const saveCurrent = async () => {
    if (busy) return;
    setBusy(true);
    const art = artworkFrom(current, currentThickness, name || "Sans titre");
    await saveArtwork(art);
    setItems((prev) => [art, ...(prev ?? []).filter((a) => a.id !== art.id)]);
    setBusy(false);
    notify(`« ${art.name} » enregistré comme nouvelle création`);
    setName(`Création ${(items?.length ?? 0) + 2}`);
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
    if (!window.confirm(`Supprimer « ${art.name} » ? Cette action est définitive.`)) return;
    await deleteArtwork(art.id);
    setItems((prev) => (prev ?? []).filter((a) => a.id !== art.id));
    onDelete(art.id);
    notify("Création supprimée");
  };

  const downloadPng = async (art: Artwork) => {
    const blob = await exportPng(art, null);
    if (!blob) {
      notify("L'export a échoué", true);
      return;
    }
    saveBlob(blob, `${fileSafeName(art.name)}.png`);
  };

  const downloadGlb = (art: Artwork) => {
    const map =
      art.thickness && art.thickness.some((t) => t > 0)
        ? art.thickness
        : autoThickness(art, { max: 5 });
    const mesh = buildModel(art, map, { cull: true });
    if (mesh.stats.boxes === 0) {
      notify("Modèle vide : aucun pixel coloré", true);
      return;
    }
    const glb = encodeGlb(mesh, fileSafeName(art.name), { colors: "texture" });
    saveBlob(new Blob([glb], { type: "model/gltf-binary" }), `${fileSafeName(art.name)}.glb`);
  };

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
              Mes créations
              {editingLabel !== null && (
                <span className="rounded-full bg-lime-400/15 px-2 py-0.5 text-[11px] font-semibold text-lime-300 ring-1 ring-lime-400/40">
                  modification : {editingLabel}
                </span>
              )}
            </h2>
            <p className="text-xs text-zinc-400">
              {items === null
                ? "Chargement…"
                : items.length === 0
                  ? "Aucune création enregistrée pour l'instant"
                  : `${items.length} création${items.length > 1 ? "s" : ""} enregistrée${items.length > 1 ? "s" : ""}`}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className={cn(buttonClass, "ml-auto")}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 border-b border-zinc-800 bg-zinc-950/50 px-5 py-3">
          <label className="text-xs text-zinc-300">
            Nom
            <input
              type="text"
              value={name}
              spellCheck={false}
              onChange={(e) => setName(e.target.value)}
              className={cn(inputClass, "mt-1 w-56")}
              placeholder="Ma création"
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
              ? "Enregistrer la création actuelle"
              : "Enregistrer comme nouvelle création"}
          </button>
          <p className="mt-4 text-xs text-zinc-500">
            {editingLabel === null
              ? "Le pixel art et son modèle 3D (épaisseurs) sont conservés ensemble."
              : "Vous modifiez une création : « Modifier » l'enregistre directement, ce bouton en crée une nouvelle."}
          </p>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-5">
          {items !== null && items.length === 0 && (
            <div className="rounded-xl border border-dashed border-zinc-700 p-8 text-center text-sm text-zinc-400">
              Enregistrez votre dessin avec le bouton ci-dessus : il apparaîtra ici avec son aperçu
              en pixel art, son volume 3D et ses boutons de téléchargement.
            </div>
          )}

          <div className="grid grid-cols-[repeat(auto-fill,minmax(228px,1fr))] gap-3">
            {(items ?? []).map((art) => (
              <div
                key={art.id}
                className="rounded-xl border border-zinc-800 bg-zinc-950 p-2 transition-colors hover:border-zinc-600"
              >
                <div className="flex gap-2">
                  <canvas
                    ref={(el) => {
                      if (el) drawArtworkPreview(el, art);
                    }}
                    width={PREVIEW}
                    height={PREVIEW}
                    aria-label={`Aperçu pixel art de ${art.name}`}
                    onClick={() => onOpen(art)}
                    title="Ouvrir dans l'éditeur"
                    className="h-[104px] w-1/2 cursor-pointer rounded-md bg-[repeating-conic-gradient(#3f3f46_0_25%,#27272a_0_50%)] bg-[length:16px_16px]"
                  />
                  <canvas
                    ref={(el) => {
                      if (el && art.thickness) drawReliefPreview(el, art, art.thickness);
                    }}
                    width={PREVIEW}
                    height={PREVIEW}
                    aria-label={`Aperçu 3D de ${art.name}`}
                    onClick={() => onOpen(art)}
                    title="Ouvrir dans l'éditeur (modèle 3D)"
                    className="h-[104px] w-1/2 cursor-pointer rounded-md bg-zinc-900"
                  />
                </div>

                <input
                  type="text"
                  value={art.name}
                  spellCheck={false}
                  aria-label="Nom de la création"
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
                <p className="flex flex-wrap items-center gap-1 px-1 text-[11px] tabular-nums text-zinc-500">
                  {art.width} × {art.height} px · {dateLabel(art.updatedAt)}
                  {editingId === art.id && (
                    <span className="rounded bg-lime-400/15 px-1 font-semibold text-lime-300">
                      en modification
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
                    title="Modifier cette création : les changements y sont enregistrés directement"
                  >
                    <Pencil className="h-3.5 w-3.5" strokeWidth={2.5} />
                    Modifier
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpen(art)}
                    className={cn(buttonClass, "gap-1 text-xs")}
                    title="Ouvrir une copie dans l'éditeur (la création reste intacte)"
                  >
                    <FolderOpen className="h-3.5 w-3.5" />
                    Ouvrir
                  </button>
                  <button
                    type="button"
                    onClick={() => downloadPng(art)}
                    className={cn(buttonClass, "gap-1 text-xs")}
                    title="Télécharger le PNG"
                  >
                    <Download className="h-3.5 w-3.5" />
                    PNG
                  </button>
                  <button
                    type="button"
                    onClick={() => downloadGlb(art)}
                    className={cn(buttonClass, "gap-1 text-xs")}
                    title="Télécharger le modèle .glb"
                  >
                    <FileBox className="h-3.5 w-3.5" />
                    .glb
                  </button>
                  <button
                    type="button"
                    onClick={() => remove(art)}
                    className={cn(
                      buttonClass,
                      "gap-1 text-xs text-red-300 hover:bg-red-500/20 hover:text-red-200"
                    )}
                    title="Supprimer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Suppr.
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </dialog>
  );
}
