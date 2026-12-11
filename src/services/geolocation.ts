import { isLat, isLng } from "../domain/validate";

export interface Fix { lat: number; lng: number; accuracy: number; at: number }

/*
  Standort wird nur EINMAL pro App-Start angefragt: Nach der ersten Freigabe
  laeuft watchPosition im Hintergrund (nur solange die App sichtbar ist) und
  jeder Statuswechsel nutzt die zuletzt bekannte Position – ohne neue Abfrage.
*/
const FRESH_MS = 120_000;
const OPTS: PositionOptions = { enableHighAccuracy: true, maximumAge: 15_000, timeout: 20_000 };

let last: Fix | null = null;
let watchId: number | null = null;
let wanted = false;
let denied = false;

function toFix(p: GeolocationPosition): Fix | null {
  const { latitude: lat, longitude: lng, accuracy } = p.coords;
  if (!isLat(lat) || !isLng(lng) || accuracy > 1000) return null;
  return { lat, lng, accuracy, at: Date.now() };
}

function startWatch(): void {
  if (watchId !== null || denied || document.hidden || !("geolocation" in navigator)) return;
  watchId = navigator.geolocation.watchPosition(
    (p) => { last = toFix(p) ?? last; },
    (err) => { if (err.code === err.PERMISSION_DENIED) { denied = true; stopWatch(); } },
    OPTS,
  );
}

function stopWatch(): void {
  if (watchId !== null) navigator.geolocation.clearWatch(watchId);
  watchId = null;
}

document.addEventListener("visibilitychange", () => {
  if (!wanted) return;
  if (document.hidden) stopWatch(); else startWatch();
});

/** Beim Laden: wenn der Standort schon freigegeben ist, sofort mitlaufen (keine Abfrage). */
export async function initLocation(): Promise<void> {
  try {
    const st = await navigator.permissions.query({ name: "geolocation" });
    const apply = () => {
      denied = st.state === "denied";
      if (st.state === "granted") { wanted = true; startWatch(); }
      if (denied) stopWatch();
    };
    apply();
    st.addEventListener("change", apply);
  } catch {
    /* Permissions-API fehlt – dann erst beim ersten Statuswechsel */
  }
}

/** Aktuelle Position. Nutzt die laufende Ortung; fragt nur, wenn noch nie freigegeben. */
export function currentPosition(): Promise<Fix> {
  if (last && Date.now() - last.at < FRESH_MS) return Promise.resolve(last);
  if (denied) return Promise.reject(new Error("Standortfreigabe verweigert – in den Handy-Einstellungen erlauben."));
  return new Promise((resolve, reject) => {
    if (!("geolocation" in navigator)) return reject(new Error("Kein GPS verfügbar."));
    navigator.geolocation.getCurrentPosition(
      (p) => {
        wanted = true;
        startWatch();
        const f = toFix(p);
        if (!f) return reject(new Error("Position zu ungenau (" + Math.round(p.coords.accuracy) + " m)."));
        last = f;
        resolve(f);
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) denied = true;
        reject(new Error(denied ? "Standortfreigabe verweigert." : "Keine Position ermittelt."));
      },
      OPTS,
    );
  });
}
