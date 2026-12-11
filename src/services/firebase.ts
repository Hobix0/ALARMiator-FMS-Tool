import { type FirebaseApp, initializeApp } from "firebase/app";
import {
  type Auth,
  browserLocalPersistence,
  connectAuthEmulator,
  indexedDBLocalPersistence,
  initializeAuth,
} from "firebase/auth";
import { type Database, connectDatabaseEmulator, getDatabase } from "firebase/database";
import { FIREBASE_CONFIG, OV_KEY } from "../config";

let app: FirebaseApp | undefined;
let auth: Auth | undefined;
let db: Database | undefined;

/** Lokale Entwicklung gegen die Firebase-Emulatoren: VITE_USE_EMULATOR=1 */
const useEmulator = import.meta.env.DEV && import.meta.env.VITE_USE_EMULATOR === "1";

export const usingEmulator = (): boolean => useEmulator;

export function isConfigured(): boolean {
  return useEmulator || (Boolean(FIREBASE_CONFIG.apiKey) && Boolean(FIREBASE_CONFIG.databaseURL));
}

function init(): void {
  if (app) return;
  const cfg = useEmulator
    ? { ...FIREBASE_CONFIG, apiKey: FIREBASE_CONFIG.apiKey || "demo-key", projectId: "demo-fms",
        databaseURL: "http://127.0.0.1:9000?ns=demo-fms" }
    : FIREBASE_CONFIG;
  app = initializeApp(cfg);
  // Dauerhafte Anmeldung pro Geraet (bleibt nach Neustart erhalten).
  // Bewusst ohne Popup/Redirect-Resolver -> keine fremden iframes noetig.
  auth = initializeAuth(app, { persistence: [indexedDBLocalPersistence, browserLocalPersistence] });
  db = getDatabase(app);
  if (useEmulator) {
    connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
    connectDatabaseEmulator(db, "127.0.0.1", 9000);
  }
}

export function getFbAuth(): Auth {
  init();
  return auth!;
}

export function getDb(): Database {
  init();
  return db!;
}

/** Pfad innerhalb des OV-Bereichs */
export const ovPath = (...parts: string[]): string => ["fms", OV_KEY, ...parts].join("/");
