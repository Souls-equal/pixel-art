import { useEffect, useState } from "react";
import { Link2, Unlink2 } from "lucide-react";
import { MAX_SIZE, MIN_SIZE, SIZE_PRESETS, clamp, type ResizeMode } from "../lib/art";
import { useI18n } from "../lib/i18n";
import { cn } from "../utils/cn";
import { Segmented, inputClass } from "./ui";

interface ZoneSizeFormProps {
  width: number;
  height: number;
  onResize: (width: number, height: number, mode: ResizeMode) => void;
}

const parse = (v: string) => (/^\d+$/.test(v.trim()) ? Number(v) : NaN);
const isValid = (n: number) => n >= MIN_SIZE && n <= MAX_SIZE;

export default function ZoneSizeForm({ width, height, onResize }: ZoneSizeFormProps) {
  const { t } = useI18n();
  const [w, setW] = useState(String(width));
  const [h, setH] = useState(String(height));
  const [locked, setLocked] = useState(false);
  const [mode, setMode] = useState<ResizeMode>("crop");

  useEffect(() => {
    setW(String(width));
    setH(String(height));
  }, [width, height]);

  const nextW = parse(w);
  const nextH = parse(h);
  const valid = isValid(nextW) && isValid(nextH);
  const changed = nextW !== width || nextH !== height;

  const follow = (v: string, ratio: number, set: (s: string) => void) => {
    const n = parse(v);
    if (locked && n > 0) set(String(clamp(Math.round(n * ratio), MIN_SIZE, MAX_SIZE)));
  };

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (valid && changed) onResize(nextW, nextH, mode);
      }}
    >
      <div className="flex items-end gap-2">
        <label className="min-w-0 flex-1 text-xs text-zinc-300">
          {t("Largeur")}
          <input
            inputMode="numeric"
            value={w}
            aria-invalid={!isValid(nextW)}
            onChange={(e) => {
              setW(e.target.value);
              follow(e.target.value, height / width, setH);
            }}
            className={cn(inputClass, "mt-1 tabular-nums", !isValid(nextW) && "border-rose-400")}
          />
        </label>
        <button
          type="button"
          aria-pressed={locked}
          aria-label={t("Conserver les proportions")}
          title={t("Conserver les proportions")}
          onClick={() => setLocked((v) => !v)}
          className={cn(
            "mb-px rounded-lg p-2 transition-colors hover:bg-zinc-800",
            locked ? "text-lime-400" : "text-zinc-400"
          )}
        >
          {locked ? <Link2 className="h-4 w-4" /> : <Unlink2 className="h-4 w-4" />}
        </button>
        <label className="min-w-0 flex-1 text-xs text-zinc-300">
          {t("Hauteur")}
          <input
            inputMode="numeric"
            value={h}
            aria-invalid={!isValid(nextH)}
            onChange={(e) => {
              setH(e.target.value);
              follow(e.target.value, width / height, setW);
            }}
            className={cn(inputClass, "mt-1 tabular-nums", !isValid(nextH) && "border-rose-400")}
          />
        </label>
        <button
          type="submit"
          disabled={!valid || !changed}
          className="rounded-lg bg-lime-400 px-3 py-1.5 text-sm font-bold text-zinc-950 transition-colors hover:bg-lime-300 disabled:cursor-not-allowed disabled:bg-zinc-800 disabled:text-zinc-500"
        >
          OK
        </button>
      </div>
      <p className={cn("mt-1.5 text-xs", valid ? "text-zinc-400" : "text-rose-400")}>
        {t("En pixels, de {min} à {max}. Le PNG aura cette taille.", { min: MIN_SIZE, max: MAX_SIZE })}
      </p>

      <div className="mt-3 grid grid-cols-3 gap-1.5">
        {SIZE_PRESETS.map(([pw, ph]) => (
          <button
            key={`${pw}x${ph}`}
            type="button"
            onClick={() => onResize(pw, ph, mode)}
            className={cn(
              "rounded-lg py-1.5 text-xs font-semibold tabular-nums transition-colors",
              pw === width && ph === height
                ? "bg-lime-400 text-zinc-950"
                : "bg-zinc-800 text-zinc-200 hover:bg-zinc-700"
            )}
          >
            {pw} × {ph}
          </button>
        ))}
      </div>

      <p className="mb-1.5 mt-4 text-xs text-zinc-300">{t("Si un dessin est déjà présent")}</p>
      <Segmented
        label={t("Comportement du dessin au changement de taille")}
        value={mode}
        onChange={setMode}
        options={[
          { value: "crop", label: t("Garder sa taille") },
          { value: "scale", label: t("L'étirer") },
        ]}
      />
    </form>
  );
}
