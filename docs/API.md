# Schnittstelle: Fahrzeugpositionen und Status

Andere Apps können Status und Positionen der Fahrzeuge lesen, also dieselben Daten wie die
Karte. Dafür wird die REST-Schnittstelle der Firebase Realtime Database genutzt. Es braucht keinen
zusätzlichen Server und es entstehen keine Kosten.

**Nur lesen.** Status ändern oder ISSIs lesen ist über diesen Zugang nicht möglich. Das verhindern
die Datenbank-Regeln.

## 1. Zugang einrichten (einmalig)

1. In der FMS-App mit E-Mail und Passwort ein eigenes Konto **nur für die fremde App** anlegen
   (z. B. `fms-api-marcel@…`) und „Zugang beantragen“ mit einem eindeutigen Namen
   (z. B. „API Marcel“).
2. Ein Admin schaltet das Konto in `admin.html` mit der Rolle **„Ansehen“** frei.
   Niemals „Status senden“ oder „Admin“ für einen API-Zugang vergeben.
3. Sperren: Admin → Nutzer → „Entziehen“. Danach liefert jeder Abruf `Permission denied`.

E-Mail und Passwort dieses Kontos sind die Zugangsdaten der fremden App. Sie gehören in deren
geschützte Konfiguration und nicht in öffentlichen Code.

## 2. Werte

| | |
|---|---|
| API-Key (öffentlich, kein Geheimnis) | `AIzaSyCU0Bg1fh5RKKaVY8W27OyVWR6kSgqhmRI` |
| Datenbank | `https://fmstool-default-rtdb.europe-west1.firebasedatabase.app` |
| Pfad | `/fms/remscheid/vehicles.json` |

## 3. Ablauf

### Anmelden

```http
POST https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=API_KEY
Content-Type: application/json

{"email": "…", "password": "…", "returnSecureToken": true}
```

Die Antwort enthält `idToken` (1 Stunde gültig) und `refreshToken`.

### Token erneuern (z. B. alle 50 Minuten)

```http
POST https://securetoken.googleapis.com/v1/token?key=API_KEY
Content-Type: application/x-www-form-urlencoded

grant_type=refresh_token&refresh_token=REFRESH_TOKEN
```

Die Antwort enthält `id_token` und `refresh_token`.

### Einmal abrufen

```http
GET https://fmstool-default-rtdb.europe-west1.firebasedatabase.app/fms/remscheid/vehicles.json?auth=ID_TOKEN
```

### Live-Updates (empfohlen statt häufigem Abfragen)

Derselbe Aufruf mit dem Header `Accept: text/event-stream` hält die Verbindung offen
(Server-Sent Events):

- `event: put`: `data` enthält `path` und `data`. Bei `path` = `/` kommt der komplette Stand,
  sonst ersetzt `data` den Teil unter `path` (z. B. `/rs_22_51` oder `/rs_22_51/status`).
- `event: patch`: Mehrere Felder unter `path` werden zusammengeführt.
- `event: keep-alive`: ignorieren.
- `event: auth_revoked`: Das Token ist abgelaufen. Token erneuern und neu verbinden.

Ein lauffähiges Beispiel steht in [`api-beispiel.mjs`](api-beispiel.mjs).

## 4. Datenformat

```json
{
  "rs_22_51": { "status": 3, "ts": 1765440000000, "source": "app", "by": "…",
                "lat": 51.1785, "lng": 7.1905, "posTs": 1765440000000 },
  "rs_58_34": { "status": 6, "ts": 1765400000000, "source": "alarminator", "by": "…" }
}
```

| Feld | Bedeutung |
|---|---|
| `status` | FMS-Status 0–9 |
| `ts` | Zeitpunkt der letzten Statusänderung (Millisekunden seit 1970, UTC) |
| `lat`, `lng` | Letzte gemeldete Position (WGS84). Fehlt, wenn nie eine gemeldet wurde |
| `posTs` | Zeitpunkt der letzten Positionsmeldung. Alte Positionen ggf. ausblenden |
| `source` | `app` (FMS-App) oder `alarminator` (Abgleich) |
| `by` | interne Benutzer-ID der meldenden Person |

Fahrzeuge ohne gespeicherten Status fehlen in der Antwort.

### Status

| | | | |
|---|---|---|---|
| 0 | Eigener Notruf | 5 | Sprechwunsch |
| 1 | Einsatzbereit auf Funk | 6 | Außer Dienst / nicht einsatzbereit |
| 2 | Einsatzbereit Unterkunft | 7 | Einsatzgebunden |
| 3 | Einsatzauftrag übernommen | 8 | Bedingt einsatzbereit |
| 4 | Ankunft Einsatzstelle | 9 | Verstanden / Bestätigung |

### Fahrzeuge

| Key | Name | Gruppe |
|---|---|---|
| `rs_21_10` | Heros RS 21/10 | ZTr |
| `rs_22_51` | Heros RS 22/51 | B |
| `rs_86_73` | Heros RS 86/73 | B |
| `anh_egs` | Anh EGS | B |
| `anh_brmg` | Anh BRmG klein | B |
| `rs_24_54` | Heros RS 24/54 | N |
| `anh_lima` | Anh LiMa | N |
| `anh_wb` | Anh WB | N |
| `rs_39_55` | Heros RS 39/55 | SB |
| `rs_86_45` | Heros RS 86/45 | SB |
| `rs_39_75` | Heros RS 39/75 | SB |
| `anh_ers` | Anh ERS | SB |
| `rs_58_34` | Heros RS 58/34 | BT |
| `anh_boot` | Anh Boot | BT |
| `rs_75_25` | Heros RS 75/25 | ESS |
| `rs_86_21` | Heros RS 86/21 | STAB |
| `rs_86_25` | Heros RS 86/25 | STAB |
| `rs_86_31` | Heros RS 86/31 | STAB |
| `anh_pkw` | Anh PKW | STAB |

Die Liste wird in [`src/data/vehicles.ts`](../src/data/vehicles.ts) gepflegt. Die Keys bleiben
stabil.

## Hinweise

- Wenn der API-Key in der Google Cloud Console auf `https://hobix0.github.io/*` beschränkt wurde,
  scheitern Aufrufe von Servern ohne passenden `Referer`. Dann für die fremde App einen
  eigenen, auf die Identity Toolkit API beschränkten Key anlegen.
- Bitte nicht öfter als alle 10 Sekunden abfragen. Für Live-Daten den Stream nutzen.
