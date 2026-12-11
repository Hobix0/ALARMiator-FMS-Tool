import { resolve } from "node:path";
import type { Plugin } from "vite";
import { defineConfig } from "vitest/config";

const page = (name: string) => resolve(import.meta.dirname, name);

/** Muss zu ALARMINATOR_ORIGIN / FIREBASE_CONFIG in src/config.ts passen. */
const ALARMINATOR = "https://alarm.thw-remscheid.de";
/** Cloud Function fuer die Anmeldung mit Alarminator-Zugangsdaten. */
const FUNCTIONS = "https://europe-west1-fmstool.cloudfunctions.net";

/** Content-Security-Policy: nur eigene Skripte; Verbindungen nur zu Firebase,
 *  Alarminator und den OSM-Kartenkacheln. Verhindert, dass eingeschleuster
 *  Code nachgeladen wird oder Daten an fremde Server schickt. */
const CSP = [
  "default-src 'self'",
  // RTDB nutzt bei blockiertem WebSocket einen Long-Polling-Fallback per <script>
  "script-src 'self' https://*.firebasedatabase.app https://*.firebaseio.com",
  "style-src 'self'",
  "img-src 'self' data: https://tile.openstreetmap.org",
  "font-src 'self'",
  `connect-src 'self' ${ALARMINATOR} ${FUNCTIONS} https://*.firebasedatabase.app wss://*.firebasedatabase.app https://*.firebaseio.com wss://*.firebaseio.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com`,
  "frame-src 'none'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "worker-src 'self'",
  "manifest-src 'self'",
].join("; ");

function cspPlugin(): Plugin {
  return {
    name: "fms-csp",
    apply: "build",
    transformIndexHtml(html) {
      return html.replace(
        '<meta charset="utf-8">',
        `<meta charset="utf-8">\n<meta http-equiv="Content-Security-Policy" content="${CSP}">`,
      );
    },
  };
}

export default defineConfig({
  base: "./",
  plugins: [cspPlugin()],
  build: {
    target: "es2022",
    sourcemap: false,
    assetsInlineLimit: 0,
    rollupOptions: {
      input: {
        index: page("index.html"),
        karte: page("karte.html"),
        embed: page("karte-embed.html"),
        uebersicht: page("uebersicht.html"),
        admin: page("admin.html"),
      },
    },
  },
  test: {
    environment: "jsdom",
    include: ["tests/**/*.test.ts"],
    exclude: ["tests/rules/**", "node_modules/**"],
  },
});
