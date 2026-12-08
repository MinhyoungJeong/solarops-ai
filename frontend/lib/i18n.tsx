"use client";

import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { translate, type Lang } from "@/lib/i18n-dict";

const STORAGE_KEY = "solarops.lang";

export type TFunc = (key: string, vars?: Record<string, string | number>) => string;

type I18nValue = {
  lang: Lang;
  setLang: (lang: Lang) => void;
  t: TFunc;
};

const I18nContext = createContext<I18nValue>({
  lang: "en",
  setLang: () => {},
  t: (key, vars) => translate("en", key, vars),
});

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = useState<Lang>("en");

  useEffect(() => {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (stored === "ko" || stored === "en") setLangState(stored);
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang === "ko" ? "ko" : "en";
  }, [lang]);

  const value = useMemo<I18nValue>(() => {
    const setLang = (next: Lang) => {
      setLangState(next);
      window.localStorage.setItem(STORAGE_KEY, next);
    };
    return { lang, setLang, t: (key, vars) => translate(lang, key, vars) };
  }, [lang]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  return useContext(I18nContext);
}

export function formatStamp(iso: string, lang: Lang, mode: "time" | "datetime" = "time") {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const locale = lang === "ko" ? "ko-KR" : "en-US";
  return mode === "time" ? date.toLocaleTimeString(locale) : date.toLocaleString(locale);
}
