"use client";

import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { defaultLocale, locales, type Locale } from "./config";
import enUS from "./locales/en-US.json";

// Each language has two files: the short, nested common set (hi.json) and the flat one for the rest of the app (hi-app.json, key -> text).
// A key that is missing from a language shows its English text, so a gap never shows a raw key.
const load = (nested: Promise<{ default: unknown }>, flat: Promise<{ default: unknown }>) =>
  Promise.all([nested, flat]).then(([n, f]) => ({ default: { ...(n.default as Messages), ...(f.default as Messages) } as Messages }));

const messageModules: Record<Locale, () => Promise<{ default: Messages }>> = {
  "en-US": () => Promise.resolve({ default: enUS as Messages }),
  hi: () => load(import("./locales/hi.json"), import("./locales/hi-app.json")),
  bn: () => load(import("./locales/bn.json"), import("./locales/bn-app.json")),
};

type Messages = { [key: string]: string | Messages };

const STORAGE_KEY = "intime-locale";

function lookup(messages: Messages, key: string): string | undefined {
  const flat = messages[key];
  if (typeof flat === "string") return flat;
  let node: string | Messages = messages;
  for (const part of key.split(".")) {
    if (typeof node !== "object" || node === null || !(part in node)) return undefined;
    node = node[part];
  }
  return typeof node === "string" ? node : undefined;
}

interface LanguageContextValue {
  locale: Locale;
  setLocale: (locale: Locale) => void;
  t: (key: string, fallback?: string) => string;
}

const LanguageContext = createContext<LanguageContextValue | null>(null);

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(defaultLocale);
  const [messages, setMessages] = useState<Messages>(enUS as Messages);
  const [fallbackMessages] = useState<Messages>(enUS as Messages);

  useEffect(() => {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (stored && (locales as readonly string[]).includes(stored)) {
      // Read after mount (not in the initial state) so the first render matches the server's.
      // eslint-disable-next-line react-hooks/set-state-in-effect -- reads localStorage, which only exists in the browser
      setLocaleState(stored as Locale);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    messageModules[locale]().then(({ default: loaded }) => {
      if (!cancelled) setMessages(loaded);
    });
    return () => {
      cancelled = true;
    };
  }, [locale]);

  useEffect(() => {
    document.documentElement.lang = locale === "en-US" ? "en" : locale;
  }, [locale]);

  const setLocale = (next: Locale) => {
    setLocaleState(next);
    window.localStorage.setItem(STORAGE_KEY, next);
  };

  const t = useMemo(() => {
    return (key: string, fallback?: string) =>
      lookup(messages, key) ?? lookup(fallbackMessages, key) ?? fallback ?? key;
  }, [messages, fallbackMessages]);

  const value: LanguageContextValue = { locale, setLocale, t };

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage() {
  const ctx = useContext(LanguageContext);
  if (!ctx) throw new Error("useLanguage must be used within LanguageProvider");
  return ctx;
}

export function useT() {
  return useLanguage().t;
}
