/* ==========================================================================
   Abgleich mit Alarminator: Status, die direkt am Funkgeraet gesetzt wurden,
   kommen so in die geteilte DB. Laeuft nur auf Geraeten mit operator-Rolle,
   nur bei sichtbarer Seite, und schreibt nur echte Aenderungen.
   ========================================================================== */
import { POLL_INTERVAL_MS } from "../config";
import { VEHICLES } from "../data/vehicles";
import type { AlarminatorSecrets, VehicleState } from "../domain/types";
import { distanceMeters } from "../domain/geo";
import { fetchGearStates } from "./alarminator";
import { writePosition, writeStatus } from "./store";

/** Nach einer Aenderung in der App so lange keine Rueckmeldung uebernehmen
 *  (Alarminator braucht einen Moment, sonst "springt" der Status zurueck). */
const GRACE_MS = 45_000;

export interface PollerContext {
  secrets: () => AlarminatorSecrets | null;
  issis: () => ReadonlyMap<string, string>;
  states: () => ReadonlyMap<string, VehicleState>;
}

export function startPoller(ctx: PollerContext): () => void {
  let timer: number | undefined;
  let running = false;

  const tick = async () => {
    const secrets = ctx.secrets();
    if (running || document.hidden || !secrets?.basic) return;
    running = true;
    try {
      const remote = await fetchGearStates(secrets, VEHICLES, ctx.issis());
      if (!remote) return;
      const now = Date.now();
      const states = ctx.states();
      for (const [key, r] of remote) {
        const cur = states.get(key) ?? {};
        const recent = cur.ts !== undefined && now - cur.ts < GRACE_MS && cur.source === "app";
        if (r.status !== undefined && r.status !== cur.status && !recent) {
          await writeStatus([key], r.status, "alarminator");
        }
        if (r.lat !== undefined && r.lng !== undefined) {
          const moved = cur.lat === undefined || cur.lng === undefined ||
            distanceMeters(cur.lat, cur.lng, r.lat, r.lng) > 15;
          if (moved) await writePosition([key], r.lat, r.lng);
        }
      }
    } catch {
      /* naechster Versuch beim naechsten Intervall */
    } finally {
      running = false;
    }
  };

  const onVis = () => { if (!document.hidden) void tick(); };
  document.addEventListener("visibilitychange", onVis);
  timer = window.setInterval(() => void tick(), POLL_INTERVAL_MS);
  window.setTimeout(() => void tick(), 1500);
  return () => {
    window.clearInterval(timer);
    document.removeEventListener("visibilitychange", onVis);
  };
}
