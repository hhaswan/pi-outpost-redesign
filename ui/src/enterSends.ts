import { useSyncExternalStore } from "react";

/**
 * Whether Enter in the composer sends, as this device's own choice.
 *
 * Per device, not per account: the same person wants Enter to send at a desk and to
 * start a line on a phone. `null` means "not chosen": a fine pointer sends, a touch
 * screen starts a new line.
 */
const KEY = "pi-outpost:enter-sends";
const listeners = new Set<() => void>();

function read(): boolean | null {
  try {
    const value = localStorage.getItem(KEY);
    return value === "1" ? true : value === "0" ? false : null;
  } catch {
    return null;
  }
}

export function setEnterSends(value: boolean | null): void {
  try {
    if (value === null) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, value ? "1" : "0");
  } catch {
    // Private mode without storage: the choice lasts as long as nothing re-reads it.
  }
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => { if (event.key === KEY) listener(); };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

/** This device's explicit choice, or null when it follows the pointer. */
export function useEnterSendsChoice(): boolean | null {
  return useSyncExternalStore(subscribe, read, () => null);
}
