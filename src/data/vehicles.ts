/* ==========================================================================
   Fahrzeuge und Gruppen  -  DIESE DATEI pflegen.
   Bewusst OHNE ISSI: Die ISSIs sind nicht oeffentlich und werden von einem
   Admin in der App (admin.html) gepflegt; sie liegen geschuetzt in der DB.

   key:  eindeutige, stabile Kennung (nur a-z, 0-9, _). Nicht nachtraeglich
         aendern, sonst gehen gespeicherte Status/ISSI-Zuordnungen verloren.
   icon: Dateiname unter public/icons/fahrzeuge/
   ========================================================================== */
import type { Group, Vehicle } from "../domain/types";

export const VEHICLES: readonly Vehicle[] = [
  { key: "rs_21_10", name: "Heros RS 21/10", icon: "heros_21_10.svg" },
  { key: "rs_22_51", name: "Heros RS 22/51", icon: "heros_22_51.svg" },
  { key: "rs_24_54", name: "Heros RS 24/54", icon: "heros_24_54.svg" },
  { key: "rs_39_55", name: "Heros RS 39/55", icon: "heros_39_55.svg" },
  { key: "rs_39_75", name: "Heros RS 39/75", icon: "heros_39_75.svg" },
  { key: "rs_58_34", name: "Heros RS 58/34", icon: "heros_58_34.svg" },
  { key: "rs_75_25", name: "Heros RS 75/25", icon: "heros_75_25.svg" },
  { key: "rs_86_21", name: "Heros RS 86/21", icon: "heros_86_21.svg" },
  { key: "rs_86_25", name: "Heros RS 86/25", icon: "heros_86_25.svg" },
  { key: "rs_86_31", name: "Heros RS 86/31", icon: "heros_86_31.svg" },
  { key: "rs_86_45", name: "Heros RS 86/45", icon: "heros_86_45.svg" },
  { key: "rs_86_73", name: "Heros RS 86/73", icon: "heros_86_73.svg" },
  { key: "anh_egs", name: "Anh EGS", icon: "anh_egs.svg" },
  { key: "anh_lima", name: "Anh LiMa", icon: "anh_lima.svg" },
  { key: "anh_wb", name: "Anh WB", icon: "anh_wb.svg" },
  { key: "anh_brmg", name: "Anh BRmG klein", icon: "anh_brmg.svg" },
  { key: "anh_ers", name: "Anh ERS", icon: "anh_ers.svg" },
  { key: "anh_pkw", name: "Anh PKW", icon: "anh_pkw.svg" },
  { key: "anh_boot", name: "Anh Boot", icon: "anh_boot.svg" },
];

export const GROUPS: readonly Group[] = [
  { key: "ztr", name: "ZTr", vehicles: ["rs_21_10"] },
  { key: "b", name: "B", vehicles: ["rs_22_51", "rs_86_73", "anh_egs", "anh_brmg"] },
  { key: "n", name: "N", vehicles: ["rs_24_54", "anh_lima", "anh_wb"] },
  { key: "sb", name: "SB", vehicles: ["rs_39_55", "rs_86_45", "rs_39_75", "anh_ers"] },
  { key: "bt", name: "BT", vehicles: ["rs_58_34", "anh_boot"] },
  { key: "ess", name: "ESS", vehicles: ["rs_75_25"] },
  { key: "stab", name: "STAB", vehicles: ["rs_86_21", "rs_86_25", "rs_86_31", "anh_pkw"] },
];

