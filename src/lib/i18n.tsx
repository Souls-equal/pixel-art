import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { EN } from "./i18nEn";

/**
 * Interface bilingue FR / EN.
 *
 * La clé de traduction est le texte français lui-même : le code reste lisible,
 * et une chaîne absente du dictionnaire s'affiche simplement en français au
 * lieu de casser l'écran.
 */
export type Lang = "fr" | "en";

const STORAGE_KEY = "pixel-studio:lang";

export type TranslateVars = Record<string, string | number>;
export type TFn = (text: string, vars?: TranslateVars) => string;

/**
 * Traduit un texte (français) vers la langue demandée, avec interpolation {clé}.
 *
 * Un `#` dans le texte permet de lever une ambiguïté : `"Annuler#undo"` s'affiche
 * « Annuler » en français et prend la traduction de la clé `"Annuler#undo"`
 * en anglais (utile quand deux boutons français portent le même mot).
 */
export function translate(lang: Lang, text: string, vars?: TranslateVars): string {
  const hash = text.indexOf("#");
  const fallback = hash === -1 ? text : text.slice(0, hash);
  const template = lang === "en" ? (EN[text] ?? fallback) : fallback;
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (match, key: string) =>
    key in vars ? String(vars[key]) : match
  );
}

/** Langue enregistrée, sinon le français (langue d'origine du site) */
function initialLang(): Lang {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === "fr" || saved === "en") return saved;
  } catch {
    /* stockage refusé */
  }
  return "fr";
}

interface I18nValue {
  lang: Lang;
  setLang: (lang: Lang) => void;
  /** English ↔ French */
  toggleLang: () => void;
  t: TFn;
}

const I18nContext = createContext<I18nValue | null>(null);

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [lang, setLang] = useState<Lang>(initialLang);

  useEffect(() => {
    document.documentElement.lang = lang;
    try {
      localStorage.setItem(STORAGE_KEY, lang);
    } catch {
      /* stockage refusé : la langue reste valable pour la session */
    }
  }, [lang]);

  const t = useCallback<TFn>((text, vars) => translate(lang, text, vars), [lang]);
  const toggleLang = useCallback(() => setLang((v) => (v === "fr" ? "en" : "fr")), []);

  const value = useMemo<I18nValue>(
    () => ({ lang, setLang, toggleLang, t }),
    [lang, toggleLang, t]
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nValue {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error("useI18n doit être utilisé dans <LanguageProvider>");
  return ctx;
}
