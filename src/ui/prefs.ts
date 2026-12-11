/* Geraete-Einstellungen (NICHT geheim). Tokens o. ae. werden nie lokal gespeichert. */
export interface Prefs {
  dark: boolean;
  test: boolean;
  sendPosition: boolean;
  mode: "fahrzeuge" | "gruppen";
  selected: string;
}

const KEY = "fms.prefs.v3";
const DEFAULTS: Prefs = { dark: true, test: false, sendPosition: true, mode: "fahrzeuge", selected: "" };

/** Alte Versionen haben Tokens im localStorage abgelegt -> entfernen. */
const LEGACY_KEYS = ["fmsCfg", "FMS_CONFIG", "fms_config", "FMS_VEHICLE_POSITIONS", "FMS_VEHICLE_STATUSES"];

export function purgeLegacyStorage(): void {
  try {
    LEGACY_KEYS.forEach((k) => localStorage.removeItem(k));
  } catch {
    /* Speicher gesperrt */
  }
}

export function loadPrefs(): Prefs {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(KEY) ?? "null");
    if (typeof raw !== "object" || raw === null) return { ...DEFAULTS };
    const r = raw as Record<string, unknown>;
    return {
      dark: typeof r.dark === "boolean" ? r.dark : DEFAULTS.dark,
      test: typeof r.test === "boolean" ? r.test : DEFAULTS.test,
      sendPosition: typeof r.sendPosition === "boolean" ? r.sendPosition : DEFAULTS.sendPosition,
      mode: r.mode === "gruppen" ? "gruppen" : "fahrzeuge",
      selected: typeof r.selected === "string" ? r.selected.slice(0, 40) : "",
    };
  } catch {
    return { ...DEFAULTS };
  }
}

export function savePrefs(p: Prefs): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    /* ignorieren */
  }
}

export function applyTheme(dark: boolean): void {
  document.documentElement.classList.toggle("dark-mode", dark);
}
