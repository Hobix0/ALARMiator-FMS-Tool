/* ==========================================================================
   Zentrale, NICHT geheime Konfiguration.
   Geheimnisse (Alarminator-Token, ISSIs) liegen NICHT hier, sondern
   geschuetzt in der Firebase-Datenbank (nur fuer berechtigte Nutzer lesbar).
   ========================================================================== */

/** Firebase-Web-Konfiguration. Diese Werte sind laut Firebase oeffentlich;
 *  der Schutz laeuft ueber Login + Datenbank-Regeln (database.rules.json).
 *  Werte aus: Firebase-Konsole -> Projekteinstellungen -> Web-App. */
export const FIREBASE_CONFIG = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY ?? "AIzaSyCU0Bg1fh5RKKaVY8W27OyVWR6kSgqhmRI",
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN ?? "fmstool.firebaseapp.com",
  databaseURL:
    import.meta.env.VITE_FIREBASE_DATABASE_URL ??
    "https://fmstool-default-rtdb.europe-west1.firebasedatabase.app",
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID ?? "fmstool",
  appId: import.meta.env.VITE_FIREBASE_APP_ID ?? "1:345646995186:web:1082192efe5c132f91226b",
} as const;

/** Bereich in der Datenbank (trennt z. B. mehrere Ortsverbaende). */
export const OV_KEY = "remscheid";

/** Alarminator-Server. Fest eingebaut (nicht in der App aenderbar), damit
 *  der Token niemals an einen fremden Server geschickt werden kann.
 *  Muss mit der Content-Security-Policy (connect-src) in den HTML-Seiten
 *  uebereinstimmen. */
export const ALARMINATOR_ORIGIN = "https://alarm.thw-remscheid.de";

/** Alarminator-Abfrage (nur Geraete mit Rolle "operator"/"admin"). */
export const POLL_INTERVAL_MS = 15_000;

/** Unterkunft / Wache (THW OV Remscheid, Auf dem Knapp 21). */
export const BASE_LOCATION = { lat: 51.182937, lng: 7.2301839 } as const;

export const MAP_CONFIG = {
  /** Fahrzeuge mit diesem Status im Radius um die Wache werden ausgeblendet. */
  hideAtBase: { enabled: true, status: 2, radiusM: 100 },
  /** Positionen aelter als X Minuten werden abgeblendet (0 = aus). */
  staleMinutes: 30,
  /** Pixel-Abstand, ab dem Fahrzeuge zu einer Liste zusammengefasst werden. */
  clusterRadiusPx: 70,
  maxZoomOnFit: 16,
  initialZoom: 13,
} as const;

/** Cloud Function "alarminatorLogin" (Region muss zu functions/src/index.ts passen). */
export const LOGIN_FUNCTION_URL =
  `https://europe-west1-${FIREBASE_CONFIG.projectId}.cloudfunctions.net/alarminatorLogin`;
