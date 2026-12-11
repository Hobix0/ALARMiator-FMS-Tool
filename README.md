# FMS-Statusgeber (THW OV Remscheid)

Web-App fürs Handy, mit der Einsatzkräfte den FMS-Status ihres Fahrzeugs an
[Alarminator](https://alarm.thw-remscheid.de) senden. Dazu kommen eine Karte und eine
Statusliste aller Fahrzeuge. Installierbar als App (PWA), geschrieben in TypeScript.

| Seite | Zweck | Wer |
|---|---|---|
| `index.html` | Bedienteil: Fahrzeug/Gruppe wählen, Status senden, Position melden | Status senden |
| `karte.html` | Fahrzeugkarte | alle Freigeschalteten |
| `karte-embed.html` | Karte für Wandbildschirme/iframes (ohne Kopfleiste) | alle Freigeschalteten |
| `uebersicht.html` | Statusliste nach Gruppen | alle Freigeschalteten |
| `admin.html` | Freigaben, Rollen, ISSIs, Alarminator-Zugang, Protokoll | Admin |

## Sicherheit in Kürze

- **Anmeldung pro Person** (E-Mail + Passwort, Firebase Auth). Man meldet sich einmal pro Gerät an
  und bleibt angemeldet. Passwort-Manager und „Passwort vergessen“ funktionieren.
- **Freigabe durch Admins:** Neue Konten sehen nichts, bis ein Admin eine Rolle vergibt:
  *Ansehen*, *Status senden* oder *Admin*.
- **Die Rechte prüft der Server**, nicht der Browser: [`database.rules.json`](database.rules.json).
  Die Regeln prüfen außerdem jeden Wert (Status nur 0–9, Koordinaten im gültigen Bereich, keine
  Fremdfelder) und den Absender (`by` = angemeldete Person, Zeitstempel vom Server).
- **Geheimes liegt nicht im Repo:** ISSIs und Alarminator-Zugangsdaten stehen geschützt in der
  Datenbank. Lesen dürfen sie nur Konten mit *Status senden* oder *Admin*, ändern nur Admins.
  Im Browser werden sie nie gespeichert.
- **Kein eingeschleuster Code:** Alle Daten werden als Text ins DOM geschrieben, nie als HTML.
  Eine Content-Security-Policy lässt nur eigene Skripte zu. Verbindungen sind nur zu Firebase,
  Alarminator und den Kartenkacheln erlaubt.
- **Der Alarminator-Server ist fest eingebaut** (`src/config.ts`). Der Token kann so nicht an
  einen fremden Server umgeleitet werden.
- **Notruf (Status 0)** muss bestätigt werden.
- Jeder Statuswechsel landet im **Protokoll** (wer, wann, welches Fahrzeug).
- Bedienseiten lassen sich nicht in fremde Seiten einbetten (Schutz vor Clickjacking).

Was bleibt: Die Alarminator-API erwartet den Token in der URL (`?token=`). Wer *Status senden*
darf, kann den Token technisch aus dem Browser auslesen. Deshalb sollte der Token nur die
nötigen Rechte haben.

## Einrichtung (einmalig)

### 1. Firebase

In der [Firebase-Konsole](https://console.firebase.google.com) im Projekt `fmstool`:

1. **Authentication → Sign-in method:** *E-Mail/Passwort* aktivieren.
   Unter *Settings* den Schutz vor E-Mail-Auflistung aktivieren und eine Passwortrichtlinie
   (mindestens 10 Zeichen) setzen.
2. **Authentication → Settings → Autorisierte Domains:** `hobix0.github.io` hinzufügen.
3. **Projekteinstellungen → Allgemein → Web-App:** `apiKey` und `appId` in
   [`src/config.ts`](src/config.ts) eintragen (`FIREBASE_CONFIG`). Diese Werte sind nicht geheim.
4. **Realtime Database → Daten:** Den alten Knoten `fms` löschen. Er stammt aus der Vorversion
   und war offen beschreibbar.
5. **Realtime Database → Regeln:** den Inhalt von [`database.rules.json`](database.rules.json)
   einfügen und veröffentlichen. Alternativ `npx firebase deploy --only database`.
6. Empfohlen: in der Google Cloud Console den API-Schlüssel auf HTTP-Referrer
   `https://hobix0.github.io/*` beschränken.

### 2. Ersten Admin anlegen

1. App öffnen, **Konto erstellen**, danach **Zugang beantragen**.
2. In der Firebase-Konsole unter *Authentication → Users* die **User UID** kopieren.
3. Unter *Realtime Database → Daten* anlegen:
   `fms/remscheid/users/<UID>` mit `role: "admin"` und `name: "Vor- und Nachname"`.
4. Die App lädt automatisch weiter. Alle weiteren Freigaben laufen über `admin.html`.

### 3. In der App (als Admin)

- **Alarminator-Zugang:** API-Token zum Senden. Optional Basic-Auth `benutzer:passwort` zum
  Abgleich, also für Status, die direkt am Funkgerät gesetzt wurden.
- **ISSIs** je Fahrzeug eintragen.

### 4. GitHub Pages

*Settings → Pages → Source:* **GitHub Actions** auswählen. Jeder Push auf `main` wird dann
geprüft (Typen, Tests, Regeln) und veröffentlicht.

## Updates

Die App lädt beim Öffnen immer zuerst die neueste Version. Der Zwischenspeicher dient nur als
Offline-Rückfall. Ist die App gerade offen, wenn eine neue Version erscheint, kommt der Hinweis
„Neue Version verfügbar – Neu laden“. Installierte Apps auf Handys bekommen Änderungen also
automatisch.

## Schnittstelle für andere Apps

Status und Positionen lassen sich von anderen Apps lesen (nur lesen, eigenes Konto mit Rolle
„Ansehen“). Anleitung: [`docs/API.md`](docs/API.md).

## Fahrzeuge und Gruppen pflegen

[`src/data/vehicles.ts`](src/data/vehicles.ts) – Name, Icon (`public/icons/fahrzeuge/`) und
Gruppenzuordnung. Die `key`-Werte nach dem Anlegen nicht mehr ändern. ISSIs gehören **nicht**
in diese Datei.

Bezeichnungen und Farben der Status: [`src/domain/status.ts`](src/domain/status.ts) (eine Quelle
für App, Karte und Liste). Wie viele Status ausgeblendet sind, steht in `DISABLED_STATUS`.

## Entwickeln

```bash
npm install
```

```bash
npm run dev          # Entwicklungsserver
```

```bash
npm run check        # Typprüfung + Unit-Tests
```

```bash
npm run test:rules   # Datenbank-Regeln gegen den Firebase-Emulator (braucht Java)
```

```bash
npm run build        # fertige Seite nach dist/
```

Lokal ohne echtes Firebase: Emulator starten (`npx firebase emulators:start --only auth,database
--project demo-fms`) und `VITE_USE_EMULATOR=1 npm run dev`.

### Aufbau

```
src/
  config.ts            nicht geheime Einstellungen (Firebase, Alarminator, Wache, Karte)
  data/vehicles.ts     Fahrzeuge und Gruppen
  domain/              Typen, Status-Tabelle, Prüfung externer Daten, Geometrie
  services/            Firebase, Anmeldung, Datenbank, Alarminator, Abgleich, GPS
  ui/                  DOM-Helfer, Anmeldeseite, Kopfleiste, Karte, Einstellungen
  pages/               je Seite ein Einstiegspunkt
  styles/              Gestaltung
public/                Icons, Manifest, Service-Worker
tests/                 Unit-Tests und Regel-Tests
database.rules.json    Zugriffsregeln der Datenbank
```

## Lizenz

MIT – siehe [LICENSE](LICENSE).
