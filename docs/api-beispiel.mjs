// Beispiel: Fahrzeugpositionen live abrufen (Node.js 18+ oder Browser).
// Aufruf:  FMS_EMAIL=... FMS_PASSWORD=... node docs/api-beispiel.mjs
const API_KEY = process.env.FMS_API_KEY ?? "AIzaSyCU0Bg1fh5RKKaVY8W27OyVWR6kSgqhmRI";
const DB = process.env.FMS_DB ?? "https://fmstool-default-rtdb.europe-west1.firebasedatabase.app";
const AUTH = process.env.FMS_AUTH ?? "https://identitytoolkit.googleapis.com";
const TOKEN = process.env.FMS_TOKEN_URL ?? "https://securetoken.googleapis.com";
const PATH = "/fms/remscheid/vehicles.json";
const NS = process.env.FMS_NS ? `&ns=${process.env.FMS_NS}` : ""; // nur fuer den lokalen Emulator

/** 1. Anmelden: liefert idToken (1 Stunde gültig) und refreshToken. */
async function signIn(email, password) {
  const r = await fetch(`${AUTH}/v1/accounts:signInWithPassword?key=${API_KEY}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password, returnSecureToken: true }),
  });
  if (!r.ok) throw new Error("Anmeldung fehlgeschlagen: " + r.status);
  const j = await r.json();
  return { idToken: j.idToken, refreshToken: j.refreshToken };
}

/** 2. Token erneuern (vor Ablauf, z. B. alle 50 Minuten). */
async function refresh(refreshToken) {
  const r = await fetch(`${TOKEN}/v1/token?key=${API_KEY}`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: refreshToken }),
  });
  if (!r.ok) throw new Error("Token-Erneuerung fehlgeschlagen: " + r.status);
  const j = await r.json();
  return { idToken: j.id_token, refreshToken: j.refresh_token };
}

/** 3a. Einmal abrufen. */
async function getVehicles(idToken) {
  const r = await fetch(`${DB}${PATH}?auth=${encodeURIComponent(idToken)}${NS}`);
  if (!r.ok) throw new Error("Abruf fehlgeschlagen: " + r.status);
  return r.json();
}

const s = await signIn(process.env.FMS_EMAIL, process.env.FMS_PASSWORD);
const vehicles = await getVehicles(s.idToken);
for (const [key, v] of Object.entries(vehicles ?? {})) {
  const pos = typeof v.lat === "number" ? `${v.lat.toFixed(5)}, ${v.lng.toFixed(5)}` : "keine Position";
  console.log(key.padEnd(10), "Status", v.status ?? "-", "|", pos);
}
const r2 = await refresh(s.refreshToken);
console.log("Token erneuert:", typeof r2.idToken === "string");
