"use client";

import { useEffect, useState } from "react";
import { store } from "./store";

/** Re-render the calling component whenever the store changes. Returns the store. */
export function useStore() {
  const [, setTick] = useState(0);
  useEffect(() => store.subscribe(() => setTick((n) => n + 1)), []);
  return store;
}
