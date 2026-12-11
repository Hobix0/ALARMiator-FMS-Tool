export type StatusCode = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;

export interface Vehicle {
  readonly key: string;
  readonly name: string;
  readonly icon: string;
}

export interface Group {
  readonly key: string;
  readonly name: string;
  /** Fahrzeug-Keys */
  readonly vehicles: readonly string[];
}

export type StateSource = "app" | "alarminator";

/** Geteilter Zustand eines Fahrzeugs (fms/<ov>/vehicles/<key>). */
export interface VehicleState {
  status?: StatusCode;
  /** Zeitpunkt der letzten Statusaenderung (ms) */
  ts?: number;
  lat?: number;
  lng?: number;
  /** Zeitpunkt der letzten Positionsmeldung (ms) */
  posTs?: number;
  source?: StateSource;
}

export type Role = "viewer" | "operator" | "admin";

export interface UserRecord {
  role: Role;
  name: string;
  email?: string;
}

export interface AccessRequest {
  name: string;
  email: string;
  ts: number;
}

/** Zugangsdaten fuer Alarminator (nur operator/admin lesbar). */
export interface AlarminatorSecrets {
  /** API-Token fuer GET /api/gear/setState (?token=) */
  token: string;
  /** Basic-Auth fuer GET /api/gear/getGearAndExternalGear:
   *  "benutzer:passwort" oder bereits Base64-kodiert. */
  basic?: string;
}
