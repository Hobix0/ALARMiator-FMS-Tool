/* ==========================================================================
   Bedienteil: Fahrzeug/Gruppe waehlen, Status senden, Position melden.
   ========================================================================== */
import "../styles/base.css";
import "../styles/bedienteil.css";
import { GROUPS, VEHICLES } from "../data/vehicles";
import { CONFIRM_STATUS, DISABLED_STATUS, KEYPAD_ORDER, STATUS, statusInfo } from "../domain/status";
import type { AlarminatorSecrets, StatusCode, Vehicle, VehicleState } from "../domain/types";
import { sendStatus } from "../services/alarminator";
import { hasRole } from "../services/auth";
import { currentPosition, initLocation } from "../services/geolocation";
import { startPoller } from "../services/poller";
import { watchIssis, watchSecrets, watchVehicles, writePosition, writeStatus } from "../services/store";
import { badge, confirmDialog, formatAge, h, paintStatus, replaceChildren, toast } from "../ui/dom";
import { type ReadySession, startPage } from "../ui/gate";
import { loadPrefs } from "../ui/prefs";
import { checkRow, renderBar, updatePrefs } from "../ui/shell";

const byKey = new Map(VEHICLES.map((v) => [v.key, v]));

startPage({ minRole: "viewer", onReady: mount });

function mount(session: ReadySession): () => void {
  const canSend = hasRole(session.role, "operator");
  let prefs = loadPrefs();
  let states = new Map<string, VehicleState>();
  let issis: ReadonlyMap<string, string> = new Map();
  let secrets: AlarminatorSecrets | null = null;
  let busy = false;

  /* ---------- Aufbau ---------- */
  const settingsExtra = () => canSend ? [
    checkRow("Testmodus", "Nichts wird gesendet oder gespeichert", prefs.test, (v) => { prefs = updatePrefs({ test: v }); render(); }),
    checkRow("Standort mitsenden", "Beim Statuswechsel GPS-Position melden", prefs.sendPosition,
      (v) => { prefs = updatePrefs({ sendPosition: v }); }),
  ] : [];
  const bar = renderBar(session, "bedienteil", "Statusgeber", settingsExtra);

  const pCode = h("div", { class: "code", "aria-hidden": "true" });
  const pTarget = h("div", { class: "target" });
  const pLabel = h("div", { class: "slabel" });
  const pMembers = h("div", { class: "members" });
  const pTest = h("div", { class: "test" }, "Testmodus – es wird nichts gesendet");
  const plate = h("section", { class: "plate", "aria-live": "polite", "aria-label": "Aktueller Status" },
    pCode, pTarget, pLabel, pMembers, pTest);

  const segV = h("button", { type: "button", role: "tab" }, "Fahrzeug");
  const segG = h("button", { type: "button", role: "tab" }, "Gruppe");
  const select = h("select", { "aria-label": "Fahrzeug oder Gruppe wählen" });
  const controls = h("div", { class: "controls" },
    h("div", { class: "seg", role: "tablist" }, segV, segG),
    h("div", { class: "picker" }, select));

  const posBtn = h("button", { type: "button", class: "btn" }, "Position melden");
  const tools = canSend
    ? h("div", { class: "tools" }, posBtn)
    : h("p", { class: "readonly-note" }, "Nur Ansicht – dein Konto darf keinen Status senden.");

  const keypad = h("div", { class: "keypad", role: "group", "aria-label": "Status senden" });
  const keys = new Map<StatusCode, HTMLButtonElement>();
  // Deaktivierte Status (DISABLED_STATUS) werden gar nicht erst angezeigt,
  // dadurch werden die uebrigen Tasten groesser.
  const shown = KEYPAD_ORDER.filter((n) => !DISABLED_STATUS.includes(n));
  keypad.style.setProperty("--rows", String(Math.ceil(shown.filter((n) => n !== 0).length / 3) + 1));
  for (const n of shown) {
    const disabled = !canSend;
    const b = h("button", {
      type: "button", class: "key" + (n === 0 ? " zero" : ""), disabled,
      "aria-label": `Status ${n}: ${STATUS[n].label}`, "aria-pressed": "false",
    }, h("span", { class: "key-num" }, n), h("span", { class: "key-label" }, STATUS[n].label));
    paintStatus(b, n);
    b.addEventListener("click", () => void onKey(n));
    keys.set(n, b);
    keypad.appendChild(b);
  }

  const main = h("main", { class: "app" }, plate, controls, tools, keypad);
  document.body.classList.add("bedienteil");
  document.body.append(bar, main);

  /* ---------- Auswahl ---------- */
  function members(): Vehicle[] {
    if (prefs.mode === "gruppen") {
      const g = GROUPS.find((x) => x.key === prefs.selected);
      return g ? g.vehicles.map((k) => byKey.get(k)).filter((v): v is Vehicle => Boolean(v)) : [];
    }
    const v = byKey.get(prefs.selected);
    return v ? [v] : [];
  }

  function fillSelect(): void {
    const list = prefs.mode === "gruppen" ? GROUPS : VEHICLES;
    if (!list.some((i) => i.key === prefs.selected)) prefs = updatePrefs({ selected: list[0]?.key ?? "" });
    replaceChildren(select, ...list.map((i) => {
      const text = "vehicles" in i
        ? `${i.name} (${i.vehicles.length} Fahrzeuge)`
        : i.name;
      const o = h("option", { value: i.key }, text);
      o.selected = i.key === prefs.selected;
      return o;
    }));
    segV.setAttribute("aria-selected", String(prefs.mode === "fahrzeuge"));
    segG.setAttribute("aria-selected", String(prefs.mode === "gruppen"));
  }

  segV.addEventListener("click", () => { prefs = updatePrefs({ mode: "fahrzeuge", selected: "" }); render(); });
  segG.addEventListener("click", () => { prefs = updatePrefs({ mode: "gruppen", selected: "" }); render(); });
  select.addEventListener("change", () => { prefs = updatePrefs({ selected: select.value }); render(); });

  /* ---------- Anzeige ---------- */
  function render(): void {
    fillSelect();
    const ms = members();
    const sts = ms.map((m) => states.get(m.key));
    const first = sts[0]?.status;
    const same = sts.length > 0 && sts.every((s) => s?.status === first) ? first : undefined;
    const label = prefs.mode === "gruppen"
      ? GROUPS.find((g) => g.key === prefs.selected)?.name ?? "–"
      : byKey.get(prefs.selected)?.name ?? "–";

    const mixed = sts.length > 1 && same === undefined;
    pCode.textContent = same === undefined ? (mixed ? "≠" : "–") : String(same);
    paintStatus(plate, same);
    pTarget.textContent = label;
    const ts = Math.max(0, ...sts.map((s) => s?.ts ?? 0));
    replaceChildren(pLabel,
      same !== undefined ? statusInfo(same).label : mixed ? "Unterschiedliche Status" : "Noch kein Status",
      ts ? h("time", null, ", " + formatAge(ts)) : null);
    replaceChildren(pMembers, ...(prefs.mode === "gruppen" ? ms.map((m) =>
      h("span", null, badge(states.get(m.key)?.status), m.name)) : []));
    pTest.hidden = !(prefs.test && canSend);

    keys.forEach((b, n) => b.setAttribute("aria-pressed", String(same === n)));
  }

  /* ---------- Senden ---------- */
  async function onKey(n: StatusCode): Promise<void> {
    if (!canSend || busy || DISABLED_STATUS.includes(n)) return;
    const ms = members();
    if (!ms.length) return toast("Kein Fahrzeug gewählt.", "err");

    if (CONFIRM_STATUS.includes(n)) {
      const ok = await confirmDialog({
        title: `Status ${n} – ${STATUS[n].label}`,
        text: `Wirklich für ${ms.map((m) => m.name).join(", ")} senden?`,
        confirm: `Status ${n} senden`, danger: true,
      });
      if (!ok) return;
    }

    if (prefs.test) {
      keys.forEach((b, k) => b.setAttribute("aria-pressed", String(k === n)));
      return toast(`Testmodus: Status ${n} für ${ms.length} Fahrzeug(e) – nicht gesendet.`);
    }
    if (!secrets) return toast("Keine Alarminator-Zugangsdaten hinterlegt (Admin).", "err");

    busy = true;
    keypad.classList.add("busy");
    toast(`Sende Status ${n} …`);
    try {
      const withIssi = ms.filter((m) => issis.has(m.key));
      const noIssi = ms.length - withIssi.length;
      const results = await Promise.all(withIssi.map((m) => sendStatus(issis.get(m.key)!, n, secrets!)));
      const okKeys = withIssi.filter((_, i) => results[i]!.ok).map((m) => m.key);

      if (okKeys.length) {
        try {
          await writeStatus(okKeys, n, "app");
        } catch {
          toast("An Alarminator gesendet, aber Freigabe-Speicher nicht erreichbar.", "err");
        }
      }

      if (ms.length === 1) {
        const r = results[0];
        if (!r) toast("Für dieses Fahrzeug ist keine ISSI hinterlegt.", "err");
        else toast(r.ok ? `Status ${n} gesendet.` : `Fehler: ${r.message}`, r.ok ? "ok" : "err");
      } else {
        const parts = [`Status ${n}: ${okKeys.length}/${ms.length} gesendet`];
        if (noIssi) parts.push(`${noIssi} ohne ISSI`);
        toast(parts.join(", ") + ".", okKeys.length === ms.length ? "ok" : okKeys.length ? "" : "err");
      }

      if (okKeys.length && prefs.sendPosition) void reportPosition(okKeys, true);
    } finally {
      busy = false;
      keypad.classList.remove("busy");
    }
  }

  async function reportPosition(keysToSet: string[], quiet = false): Promise<void> {
    if (prefs.test) return toast("Testmodus: Position nicht gemeldet.");
    try {
      const fix = await currentPosition();
      await writePosition(keysToSet, fix.lat, fix.lng);
      if (!quiet) toast(`Position gemeldet (±${Math.round(fix.accuracy)} m).`, "ok");
    } catch (e) {
      if (!quiet) toast(e instanceof Error ? e.message : "Position nicht gemeldet.", "err");
    }
  }

  posBtn.addEventListener("click", async () => {
    const ms = members();
    if (!ms.length) return;
    const ok = await confirmDialog({
      title: "Position melden",
      text: `Den aktuellen Standort dieses Handys als Position von ${ms.map((m) => m.name).join(", ")} melden?`,
      confirm: "Melden",
    });
    if (ok) void reportPosition(ms.map((m) => m.key));
  });

  if (canSend && prefs.sendPosition) void initLocation();

  /* ---------- Daten ---------- */
  const unsubs = [watchVehicles((s) => { states = s; render(); })];
  if (canSend) {
    unsubs.push(watchIssis((m) => (issis = m)), watchSecrets((s) => (secrets = s)));
    unsubs.push(startPoller({ secrets: () => secrets, issis: () => issis, states: () => states }));
  }
  const ageTimer = window.setInterval(render, 30_000);
  render();

  return () => {
    unsubs.forEach((u) => u());
    window.clearInterval(ageTimer);
    bar.remove();
    main.remove();
  };
}
