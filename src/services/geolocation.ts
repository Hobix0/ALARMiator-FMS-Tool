import { isLat, isLng } from "../domain/validate";

export interface Fix { lat: number; lng: number; accuracy: number }

/** Aktuelle Position (GPS). Lehnt ab bei Fehler, Timeout oder Ungenauigkeit > 1 km. */
export function currentPosition(timeoutMs = 12_000): Promise<Fix> {
  return new Promise((resolve, reject) => {
    if (!("geolocation" in navigator)) return reject(new Error("Kein GPS verfügbar."));
    navigator.geolocation.getCurrentPosition(
      (p) => {
        const { latitude: lat, longitude: lng, accuracy } = p.coords;
        if (!isLat(lat) || !isLng(lng)) return reject(new Error("Ungültige Position."));
        if (accuracy > 1000) return reject(new Error("Position zu ungenau (" + Math.round(accuracy) + " m)."));
        resolve({ lat, lng, accuracy });
      },
      (err) => reject(new Error(err.code === err.PERMISSION_DENIED ? "Standortfreigabe verweigert." : "Keine Position ermittelt.")),
      { enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 15_000 },
    );
  });
}
