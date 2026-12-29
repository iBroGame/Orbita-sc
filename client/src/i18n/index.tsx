import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { en, type Dict } from "./en";

export type { Dict };
import { ru } from "./ru";

export type Lang = "en" | "ru";

const dictionaries: Record<Lang, Dict> = { en, ru };

function detect(): Lang {
  try {
    const saved = localStorage.getItem("orbita.lang");
    if (saved === "ru" || saved === "en") return saved;
  } catch {
    /* private mode */
  }
  if (typeof navigator !== "undefined" && navigator.language.toLowerCase().startsWith("ru")) return "ru";
  return "en";
}

interface I18nValue {
  lang: Lang;
  t: Dict;
  setLang: (lang: Lang) => void;
}

const Ctx = createContext<I18nValue | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(detect);
  const setLang = (next: Lang) => {
    setLangState(next);
    try {
      localStorage.setItem("orbita.lang", next);
    } catch {
      /* ignore */
    }
    try {
      window.OrbitaNative?.setUiLang?.(next);
    } catch {
      /* not running inside the APK */
    }
  };
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);
  const value = useMemo(() => ({ lang, t: dictionaries[lang], setLang }), [lang]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useI18n(): I18nValue {
  const value = useContext(Ctx);
  if (!value) throw new Error("i18n");
  return value;
}
