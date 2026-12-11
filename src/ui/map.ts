/* ==========================================================================
   Fahrzeugkarte (Leaflet). Marker werden komplett per DOM gebaut (kein HTML
   aus Daten). Neu gezeichnet wird nur bei Datenaenderung, Zoom oder jede
   Minute (Abblenden alter Positionen) - kein Dauer-Polling.
   ========================================================================== */
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { BASE_LOCATION, MAP_CONFIG } from "../config";
import { VEHICLES } from "../data/vehicles";
import { clusterByDistance, distanceMeters } from "../domain/geo";
import { KEYPAD_ORDER, STATUS, statusInfo } from "../domain/status";
import type { Vehicle, VehicleState } from "../domain/types";
import { badge, formatAge, formatTime, h, paintStatus } from "./dom";

interface Placed {
  v: Vehicle;
  s: VehicleState;
  lat: number;
  lng: number;
  stale: boolean;
}

export interface VehicleMap {
  update(states: ReadonlyMap<string, VehicleState>): void;
  destroy(): void;
}

const ICON_BASE = "icons/fahrzeuge/";

export function createVehicleMap(container: HTMLElement, opts: { autoFit: boolean }): VehicleMap {
  const map = L.map(container, { zoomControl: true, attributionControl: true })
    .setView([BASE_LOCATION.lat, BASE_LOCATION.lng], MAP_CONFIG.initialZoom);
  L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    attribution: "© OpenStreetMap",
    // OSM verlangt einen Referer (Tile-Policy). Nur die Domain wird gesendet, kein Pfad.
    referrerPolicy: "strict-origin",
  }).addTo(map);

  L.circleMarker([BASE_LOCATION.lat, BASE_LOCATION.lng], {
    radius: 6, color: "#ffffff", weight: 2, fillColor: "#c1121f", fillOpacity: 1,
  }).bindTooltip("Unterkunft", { direction: "top", offset: [0, -6] }).addTo(map);

  const layer = L.layerGroup().addTo(map);
  let states: ReadonlyMap<string, VehicleState> = new Map();
  let lastFitSig = "";
  const noPos = h("div", { class: "note" });
  const legend = buildLegend(noPos);
  container.parentElement?.appendChild(legend);

  function placed(): Placed[] {
    const now = Date.now();
    const hb = MAP_CONFIG.hideAtBase;
    const out: Placed[] = [];
    for (const v of VEHICLES) {
      const s = states.get(v.key);
      if (!s || s.lat === undefined || s.lng === undefined) continue;
      if (hb.enabled && s.status === hb.status &&
        distanceMeters(s.lat, s.lng, BASE_LOCATION.lat, BASE_LOCATION.lng) <= hb.radiusM) continue;
      const stale = MAP_CONFIG.staleMinutes > 0 && !!s.posTs && now - s.posTs > MAP_CONFIG.staleMinutes * 60_000;
      out.push({ v, s, lat: s.lat, lng: s.lng, stale });
    }
    return out;
  }

  function render(fit: boolean): void {
    layer.clearLayers();
    const items = placed();
    const withoutPos = VEHICLES.filter((v) => states.get(v.key)?.lat === undefined).length;
    noPos.textContent = withoutPos ? `${withoutPos} Fahrzeug(e) ohne Position` : "";

    const clusters = clusterByDistance(items, (p) => map.latLngToContainerPoint([p.lat, p.lng]), MAP_CONFIG.clusterRadiusPx);
    for (const c of clusters) {
      if (c.length === 1) layer.addLayer(vehicleMarker(c[0]!));
      else layer.addLayer(clusterMarker(c));
    }

    if (fit && items.length) {
      const sig = items.map((p) => `${p.v.key}:${p.lat.toFixed(4)},${p.lng.toFixed(4)}`).sort().join("|");
      if (sig !== lastFitSig) {
        lastFitSig = sig;
        map.fitBounds(L.latLngBounds(items.map((p) => [p.lat, p.lng] as [number, number])), {
          paddingTopLeft: [50, 120], paddingBottomRight: [50, 60], maxZoom: MAP_CONFIG.maxZoomOnFit, animate: false,
        });
      }
    }
  }

  let first = true;
  const update = (s: ReadonlyMap<string, VehicleState>) => {
    states = s;
    // Erstes Laden: immer einpassen; danach nur die Embed-Karte (Wandanzeige).
    render(first || opts.autoFit);
    first = false;
  };

  map.on("zoomend", () => render(false));
  const tick = window.setInterval(() => render(opts.autoFit), 60_000);
  const ro = new ResizeObserver(() => map.invalidateSize());
  ro.observe(container);

  return {
    update,
    destroy() {
      window.clearInterval(tick);
      ro.disconnect();
      legend.remove();
      map.remove();
    },
  };
}

function vehicleMarker(p: Placed): L.Marker {
  const img = h("img", { src: ICON_BASE + p.v.icon, alt: "", draggable: "false" });
  const tagB = h("b", null, p.s.status ?? "?");
  const tag = h("div", { class: "tag" }, tagB, h("span", null, p.v.name));
  paintStatus(tag, p.s.status);
  const el = h("div", { class: "veh" + (p.stale ? " stale" : "") }, img, tag);
  const W = 76, H = 60 + 26;
  return L.marker([p.lat, p.lng], {
    icon: L.divIcon({ className: "veh-marker", html: el, iconSize: [W, H], iconAnchor: [W / 2, 30] }),
    keyboard: true,
    title: p.v.name,
  }).bindPopup(() => popup(p));
}

function popup(p: Placed): HTMLElement {
  const info = statusInfo(p.s.status);
  return h("div", { class: "popup" },
    h("strong", null, p.v.name),
    h("div", { class: "line" }, badge(p.s.status), info.label),
    p.s.ts ? h("div", { class: "meta" }, `Status ${formatAge(p.s.ts)}`) : null,
    p.s.posTs ? h("div", { class: "meta" + (p.stale ? " stale" : "") },
      `Position ${formatTime(p.s.posTs)} Uhr${p.stale ? " (veraltet)" : ""}`) : null);
}

function clusterMarker(c: Placed[]): L.Marker {
  const cols = c.length > 16 ? 3 : c.length > 8 ? 2 : 1;
  const rows = Math.ceil(c.length / cols);
  const grid = h("div", { class: "grid" },
    ...c.map((p) => h("div", { class: "item" + (p.stale ? " stale" : "") }, badge(p.s.status), p.v.name)));
  grid.style.gridTemplateColumns = `repeat(${cols}, max-content)`;
  const el = h("div", { class: "cluster" },
    h("div", { class: "box" }, h("div", { class: "head" }, `${c.length} Fahrzeuge`), grid),
    h("div", { class: "tail" }));
  const W = cols * 150 + 20, H = rows * 21 + 40;
  const lat = c.reduce((s, p) => s + p.lat, 0) / c.length;
  const lng = c.reduce((s, p) => s + p.lng, 0) / c.length;
  return L.marker([lat, lng], {
    icon: L.divIcon({ className: "veh-marker", html: el, iconSize: [W, H], iconAnchor: [W / 2, H] }),
  });
}

function buildLegend(note: HTMLElement): HTMLElement {
  return h("details", { class: "legend" },
    h("summary", null, "Legende"),
    h("ul", null, ...KEYPAD_ORDER.map((n) => h("li", null, badge(n), STATUS[n].label))),
    note);
}
