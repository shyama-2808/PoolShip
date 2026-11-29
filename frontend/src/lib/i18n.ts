"use client";

import { useCallback, useEffect, useState } from "react";
import { useStore } from "./useStore";
import { PHRASES } from "@/locales/phrases";
import type { Locale } from "@/locales/translations";

/**
 * Translate one piece of English UI text into the given language.
 * The English text itself is the key (see locales/phrases.ts); anything not in the
 * list stays in English. `{name}` placeholders are filled from `vars`.
 */
export function translate(lang: Locale, text: string, vars?: Record<string, string | number>) {
  const row = PHRASES[text];
  let out = lang === "hi" && row ? row[0] : lang === "kn" && row ? row[1] : text;
  if (vars) for (const [k, v] of Object.entries(vars)) out = out.split(`{${k}}`).join(String(v));
  return out;
}

/**
 * Returns tx(text, vars) for the language picked in the navbar.
 * Starts in English on the first paint so server and browser HTML match, then switches.
 */
export function useTx() {
  const s = useStore();
  const [lang, setLang] = useState<Locale>("en");
  useEffect(() => setLang(s.getLanguage() as Locale));
  return useCallback((text: string, vars?: Record<string, string | number>) => translate(lang, text, vars), [lang]);
}
