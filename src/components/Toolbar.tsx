import {
  Circle,
  Eraser,
  FlipHorizontal2,
  FlipVertical2,
  Frame,
  Grid3x3,
  Hand,
  Wand2,
  PaintBucket,
  Pencil,
  Pipette,
  Redo2,
  Replace,
  RotateCcw,
  RotateCw,
  Slash,
  Square,
  SquareDashed,
  Trash2,
  Undo2,
  type LucideIcon,
} from "lucide-react";
import { useI18n } from "../lib/i18n";
import type { Tool } from "../lib/art";
import type { TransformOp } from "../lib/transform";
import { cn } from "../utils/cn";

interface ToolbarProps {
  tool: Tool;
  onToolChange: (t: Tool) => void;
  shapeFilled: boolean;
  onToggleShapeFilled: () => void;
  mirror: boolean;
  onToggleMirror: () => void;
  showGrid: boolean;
  onToggleGrid: () => void;
  /** Tolérance de l'outil Remplacer, affichée sur le bouton */
  tolerance: number;
  /** Contour : par l'extérieur (par défaut) ou vers l'intérieur */
  outlineInside: boolean;
  onToggleOutlineInside: () => void;
  outlineThickness: number;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onClear: () => void;
  /** Miroirs et rotations sur tout le dessin */
  onTransform: (op: TransformOp) => void;
}

const TOOLS: Array<{
  id: Tool;
  label: string;
  shortcut: string;
  icon: LucideIcon;
  hint?: string;
}> = [
  { id: "pencil", label: "Crayon", shortcut: "B", icon: Pencil },
  { id: "eraser", label: "Gomme", shortcut: "E", icon: Eraser },
  { id: "fill", label: "Pot", shortcut: "G", icon: PaintBucket },
  { id: "picker", label: "Pipette", shortcut: "I", icon: Pipette },
  {
    id: "replace",
    label: "Remplacer",
    shortcut: "C",
    icon: Replace,
    hint: "Remplacer (C) — cliquez une case : toutes les cases de cette couleur prennent la couleur du pinceau. Molette : tolérance (couleurs presque identiques). Clic droit : elles deviennent transparentes.",
  },
  {
    id: "outline",
    label: "Contour",
    shortcut: "T",
    icon: Frame,
    hint: "Contour (T) — cliquez sur la toile : ajoute un contour de la couleur du pinceau autour du dessin. Molette : épaisseur. Bouton « Dedans » : contour vers l'intérieur.",
  },
  { id: "line", label: "Ligne", shortcut: "L", icon: Slash },
  { id: "rectangle", label: "Rectangle", shortcut: "R", icon: Square },
  { id: "circle", label: "Ellipse", shortcut: "O", icon: Circle },
  {
    id: "pan",
    label: "Déplacer",
    shortcut: "H",
    icon: Hand,
    hint: "Déplacer (H) — glissez sur la toile pour sélectionner une zone, puis glissez l'intérieur de la sélection pour la déplacer avec son contenu. Ce qui sort de la toile est perdu. Flèches : 1 px, Maj + flèches : 8 px, Ctrl+Z annule. Ctrl+clic : sélectionner une couleur. Clic du milieu : déplacer la vue.",
  },
  {
    id: "wand",
    label: "Par couleur",
    shortcut: "K",
    icon: Wand2,
    hint: "Par couleur (K) — cliquez une case : toutes les cases de la même couleur sont sélectionnées, même non contiguës. Copiez (Ctrl+C), coupez (Ctrl+X), dupliquez (Ctrl+D) ou déplacez-les à la souris.",
  },
];

function ToolButton({
  icon: Icon,
  label,
  title,
  badge,
  selected,
  pressed,
  disabled,
  onClick,
}: {
  icon: LucideIcon;
  label: string;
  title: string;
  badge?: number | null;
  selected?: boolean;
  pressed?: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      title={title}
      aria-pressed={selected ?? pressed}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "flex w-[62px] shrink-0 flex-col items-center gap-1 rounded-xl px-1 py-2 text-zinc-300 transition-colors hover:bg-zinc-800 hover:text-zinc-50",
        pressed && "bg-zinc-800 text-lime-400 hover:text-lime-300",
        selected && "bg-lime-400 text-zinc-950 hover:bg-lime-400 hover:text-zinc-950",
        "disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:bg-transparent"
      )}
    >
      <span className="relative">
        <Icon className="h-5 w-5" />
        {badge ? (
          <span className="absolute -right-2.5 -top-1.5 rounded bg-lime-400 px-1 text-[9px] font-bold leading-tight text-zinc-950">
            {badge}
          </span>
        ) : null}
      </span>
      <span className="text-[11px] font-medium leading-none">{label}</span>
    </button>
  );
}

const Divider = () => (
  <div className="h-8 w-px shrink-0 bg-zinc-800 lg:col-span-2 lg:my-1 lg:h-px lg:w-full" />
);

export default function Toolbar(props: ToolbarProps) {
  const { t } = useI18n();
  const { tool, shapeFilled } = props;
  const isShape = tool === "rectangle" || tool === "circle";

  return (
    <div className="flex items-center gap-1 overflow-x-auto p-2 lg:grid lg:grid-cols-2">
      {TOOLS.map((item) => {
        const label = t(item.label);
        const title = item.hint
          ? t(item.hint, { n: item.id === "replace" ? props.tolerance : props.outlineThickness })
          : `${label} (${item.shortcut})`;
        return (
          <ToolButton
            key={item.id}
            icon={item.icon}
            label={label}
            title={title}
            badge={
              item.id === "replace"
                ? props.tolerance
                : item.id === "outline"
                  ? props.outlineThickness
                  : null
            }
            selected={tool === item.id}
            onClick={() => props.onToolChange(item.id)}
          />
        );
      })}

      <Divider />

      <ToolButton
        icon={SquareDashed}
        label={t("Rempli")}
        title={t("Rectangles et ellipses remplis plutôt qu'en contour")}
        pressed={shapeFilled}
        disabled={!isShape}
        onClick={props.onToggleShapeFilled}
      />
      <ToolButton
        icon={Frame}
        label={t("Dedans")}
        title={t("Contour vers l'intérieur du dessin plutôt qu'autour")}
        pressed={props.outlineInside}
        disabled={tool !== "outline"}
        onClick={props.onToggleOutlineInside}
      />
      <ToolButton
        icon={FlipVertical2}
        label={t("Symétrie")}
        title={t("Dessiner en symétrie gauche-droite (trait par trait). Pour retourner tout le dessin, voir « Miroir H » plus bas.")}
        pressed={props.mirror}
        onClick={props.onToggleMirror}
      />
      <ToolButton
        icon={Grid3x3}
        label={t("Grille")}
        title={t("Afficher la grille (visible à partir du zoom 4×)")}
        pressed={props.showGrid}
        onClick={props.onToggleGrid}
      />
      <ToolButton icon={Trash2} label={t("Effacer")} title={t("Effacer toute la toile")} onClick={props.onClear} />

      <Divider />

      <ToolButton
        icon={FlipHorizontal2}
        label={t("Miroir H")}
        title={t("Miroir horizontal : retourner tout le dessin gauche ↔ droite (le relief suit)")}
        onClick={() => props.onTransform("flip-h")}
      />
      <ToolButton
        icon={FlipVertical2}
        label={t("Miroir V")}
        title={t("Miroir vertical : retourner tout le dessin haut ↔ bas (le relief suit)")}
        onClick={() => props.onTransform("flip-v")}
      />
      <ToolButton
        icon={RotateCw}
        label={t("Tourner ↻")}
        title={t("Rotation de 90° dans le sens horaire (largeur et hauteur s'échangent)")}
        onClick={() => props.onTransform("rotate-cw")}
      />
      <ToolButton
        icon={RotateCcw}
        label={t("Tourner ↺")}
        title={t("Rotation de 90° dans le sens anti-horaire (largeur et hauteur s'échangent)")}
        onClick={() => props.onTransform("rotate-ccw")}
      />

      <Divider />

      <ToolButton
        icon={Undo2}
        label={t("Annuler#undo")}
        title={t("Annuler (Ctrl+Z)")}
        disabled={!props.canUndo}
        onClick={props.onUndo}
      />
      <ToolButton
        icon={Redo2}
        label={t("Rétablir")}
        title={t("Rétablir (Ctrl+Y)")}
        disabled={!props.canRedo}
        onClick={props.onRedo}
      />
    </div>
  );
}
