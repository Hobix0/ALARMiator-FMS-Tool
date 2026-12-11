import type { StatusCode } from "./types";

export interface StatusInfo {
  readonly label: string;
  /** Hintergrundfarbe (einziges Farbschema fuer App, Karte und Uebersicht) */
  readonly color: string;
  /** Schriftfarbe auf dieser Hintergrundfarbe (Kontrast) */
  readonly text: string;
}

/** FMS-Kennungen (THW). Einzige Quelle fuer Bezeichnungen und Farben. */
export const STATUS: Readonly<Record<StatusCode, StatusInfo>> = {
  0: { label: "Eigener Notruf", color: "#dc2626", text: "#ffffff" },
  1: { label: "Einsatzbereit auf Funk", color: "#2563eb", text: "#ffffff" },
  2: { label: "Einsatzbereit Unterkunft", color: "#16a34a", text: "#ffffff" },
  3: { label: "Einsatzauftrag übernommen", color: "#facc15", text: "#111827" },
  4: { label: "Ankunft Einsatzstelle", color: "#f97316", text: "#111827" },
  5: { label: "Sprechwunsch", color: "#9333ea", text: "#ffffff" },
  6: { label: "Außer Dienst / nicht einsatzbereit", color: "#64748b", text: "#ffffff" },
  7: { label: "Einsatzgebunden", color: "#0891b2", text: "#ffffff" },
  8: { label: "Bedingt einsatzbereit", color: "#65a30d", text: "#ffffff" },
  9: { label: "Verstanden / Bestätigung", color: "#db2777", text: "#ffffff" },
};

export const UNKNOWN_STATUS: StatusInfo = { label: "Unbekannt", color: "#475569", text: "#ffffff" };

/** Reihenfolge im Tastenfeld (klassisch, 0 unten mittig). */
export const KEYPAD_ORDER: readonly StatusCode[] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 0];

/** Ausgegraute, nicht sendbare Status. Zum Aktivieren Zahl entfernen. */
export const DISABLED_STATUS: readonly StatusCode[] = [7, 8, 9];

/** Status, die vor dem Senden bestaetigt werden muessen. */
export const CONFIRM_STATUS: readonly StatusCode[] = [0];

export function isStatusCode(v: unknown): v is StatusCode {
  return typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 9;
}

/** Wandelt Zahl/String robust in einen Status um (sonst undefined). */
export function toStatusCode(v: unknown): StatusCode | undefined {
  if (isStatusCode(v)) return v;
  if (typeof v === "string" && /^\s*\d\s*$/.test(v)) {
    const n = Number(v.trim());
    return isStatusCode(n) ? n : undefined;
  }
  return undefined;
}

export function statusInfo(s: StatusCode | undefined): StatusInfo {
  return s === undefined ? UNKNOWN_STATUS : STATUS[s];
}
