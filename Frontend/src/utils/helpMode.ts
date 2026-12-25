import { useSyncExternalStore } from "react";

/**
 * Help mode: the small "?" explanations are switched on with one button in the header instead of
 * standing next to every field all the time. The choice is remembered on this device.
 */
const KEY = "odin.helpMode";
const listeners = new Set<() => void>();
let on = (() => { try { return localStorage.getItem(KEY) === "1"; } catch { return false; } })();

export function setHelpMode(next: boolean) {
  on = next;
  try { localStorage.setItem(KEY, next ? "1" : "0"); } catch { /* private mode: only for this visit */ }
  listeners.forEach((listener) => listener());
}

const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };

export const useHelpMode = () => useSyncExternalStore(subscribe, () => on, () => false);
