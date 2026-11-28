"use client";

import { useEffect, useState } from "react";
import { store } from "./store";
import { translations, Locale } from "@/locales/translations";

/** Re-render the calling component whenever the store changes. Returns the store. */
export function useStore() {
  const [, setTick] = useState(0);
  useEffect(() => store.subscribe(() => setTick((n) => n + 1)), []);
  return store;
}

/** The text for the language picked in the navbar (English, Hindi or Kannada). */
export function useT() {
  const s = useStore();
  const [lang, setLang] = useState<Locale>("en");
  useEffect(() => setLang(s.getLanguage()));
  return translations[lang] || translations.en;
}
