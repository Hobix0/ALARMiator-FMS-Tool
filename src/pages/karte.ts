import "../styles/base.css";
import "../styles/map.css";
import { watchVehicles } from "../services/store";
import { h } from "../ui/dom";
import { startPage } from "../ui/gate";
import { createVehicleMap } from "../ui/map";
import { renderBar } from "../ui/shell";

/** Embed (karte-embed.html): ohne Kopfleiste, darf im iframe laufen,
 *  zentriert dauerhaft auf alle Einheiten. Login ist trotzdem noetig
 *  (einmalig pro Anzeigegeraet, z. B. mit einem "Ansehen"-Konto). */
const embed = document.body.classList.contains("embed");

startPage({
  minRole: "viewer",
  allowFrame: embed,
  onReady(session) {
    const bar = embed ? null : renderBar(session, "karte", "Fahrzeugkarte");
    const mapEl = h("div", { id: "map", role: "region", "aria-label": "Fahrzeugkarte" });
    const wrap = h("div", { class: "map-wrap" }, mapEl);
    if (bar) document.body.append(bar);
    document.body.append(wrap);
    const vm = createVehicleMap(mapEl, { autoFit: embed });
    const unsub = watchVehicles((s) => vm.update(s));
    return () => {
      unsub();
      vm.destroy();
      bar?.remove();
      wrap.remove();
    };
  },
});
