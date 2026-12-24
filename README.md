# RIDEFRAME

Open-Source-Indoor-Cycling mit deinen eigenen GoPro-Videos. Lade ein POV-Video mit GPS hoch, verbinde deinen Smart-Trainer (z. B. Wahoo KICKR) und fahr die echte Strecke nach:

- **Widerstand aus GPS:** Die Steigung der Strecke wird per Bluetooth (FTMS) an den Trainer geschickt.
- **Video im echten Tempo:** Deine Geschwindigkeit wird aus Watt, Gewicht und Steigung berechnet (wie draußen). Das Video läuft genau so schnell, wie du fährst. 60-fps-Material bleibt auch bei halbem Tempo flüssig.
- **Overlay:** Watt, W/kg, km/h, Trittfrequenz, Puls, Distanz, Höhe, Steigung, Höhenprofil, nächster Anstieg.
- **Rekorde:** Bestzeit pro Strecke, Ghost-Vergleich live (vor/hinter Bestzeit), beste 20-Minuten-Leistung, Verlauf.
- **Bibliothek:** Videos bleiben im Browser gespeichert (IndexedDB), ein Klick genügt zum Losfahren.

## Starten (Mac)

1. Ordner irgendwo ablegen, Doppelklick auf `start.command` (beim ersten Mal: Rechtsklick > Öffnen).
2. Chrome öffnet `http://localhost:8765`.
3. Oben rechts **KICKR verbinden**, GoPro-MP4 in die Bibliothek ziehen, losfahren.

Alternativ im Terminal: `node serve.mjs` oder `python3 -m http.server 8765`.

Wichtig: **Chrome oder Edge** verwenden (Safari kann kein Web Bluetooth). Immer denselben Port nutzen, sonst sieht der Browser die gespeicherten Strecken nicht.

## Bedienung beim Fahren

| Taste | Funktion |
|---|---|
| Leertaste / Esc | Pause (Weiterfahren, Speichern, Verwerfen) |
| ↑ / ↓ | Watt ohne Trainer (Testmodus), mit Shift ±50 W |
| F | Vollbild |
| Q / E (oder , / .) | Virtuell leichter / schwerer schalten |
| Gamepad LB / RB | Virtuell schalten, Start = Pause |
| X / Gamepad D-Pad → | Workout: nächster Schritt (wie die Lap-Taste am Radcomputer) |

## Eigene Workouts (Workout-Builder)

Profil → **My workouts** → **New workout**, oder auf einer Strecke **Customise** bei einem Standard-Workout. Der Builder arbeitet wie die Workout-Editoren bekannter Radcomputer-Plattformen:

- **Schritte** mit Typ (Warm up, Bike, Recover, Rest, Cool down, Other; farbige Karten), **Dauer** (Zeit als `mm:ss` oder `h:mm:ss`, Distanz, Lap-Taste, Kalorien, Puls über/unter, Leistung über/unter) und **Ziel** (keins, Leistungszone, Watt-Bereich, % FTP mit Rampe, Pulszone, Puls-Bereich, Trittfrequenz, Tempo). Dazu ein zweites Anzeige-Ziel (Puls, Trittfrequenz, Tempo) und eine Notiz pro Schritt.
- **Wiederholungen** (× 1–99, eine Ebene, bis 20 Schritte im Block) mit „letzte Erholung auslassen“. Schritte per Griff (Maus, Touch, Pfeiltasten ↑ ↓) in einen Block hinein- und herausziehen, ganze Blöcke verschieben.
- Zusammenfassung und Diagramm laufen live mit; Löschen lässt sich per Toast rückgängig machen. Höchstens 200 Schritte nach dem Ausklappen der Wiederholungen.
- Neues Workout: Warm up bis Lap-Taste, 10:00 Bike, Cool down bis Lap-Taste, alles ohne Ziel.

Beim Fahren: ERG nur bei Leistungszielen (Zone/Bereich: Mitte des Bereichs). Puls-, Trittfrequenz- und Tempoziele werden nur angezeigt (Band, „zu hoch / im Bereich“). Offene Schritte (Lap, Distanz, Kalorien, Puls, Leistung) enden live; **Next step** in der Leiste, Taste X, Gamepad → oder die Handy-Fernbedienung beenden jeden Schritt sofort. Für Gesamtzeit und Diagramm werden offene Schritte geschätzt (`~`): Lap 5 min, Puls 5 min, Leistung 3 min, Distanz bei 30 km/h, Kalorien aus den Watt des Schritts (1 kcal ≈ 1 kJ mechanisch). Puls/Leistung beenden einen Schritt, wenn der Wert 2 s über/unter der Grenze bleibt. Alte Workouts (ohne Versionsfeld) laden unverändert, gespeichert wird im neuen Format (`v: 2`).

## Fitnesstests und „My numbers“ (24.12.)
- FTP, Max-Puls, Ruhepuls, Geburtsjahr und Gewicht haben eine Stelle: Profile → My numbers (auch in den Indoor-Einstellungen). Am Laptop stehen dieselben Werte unter Settings → Rider. Je Wert gilt der neueste, egal von welchem Gerät (`js/numbers.js`, `PUT /api/account/numbers`).
- Drei Tests auf der Indoor-Seite: Easy test (3-Minuten-Stufen nach Art des YMCA-Fahrradtests, endet von selbst bei 85 % vom Max-Puls, FTP aus Puls und Watt geschätzt, nur mit Pulsgurt), Ramp test (75 % der besten Minute), 20-min test (95 % der freien 20 Minuten). Ergebnis sofort, „Apply“ übernimmt es überall.
- Ohne echte FTP schätzt die App die Startwatt vorsichtig (2 W/kg oder aus den Fahrten); vor dem Start anpassbar.
- Prüfen: `node --test tools/numbers-test.mjs`, `NODE_PATH=$(npm root -g) node tools/fitnesstest-ui.cjs`.

## Schaltung

- **Echte Schaltung** (Standard): Du schaltest am Rad. Der KICKR stellt nur den Widerstand der Steigung ein, die Trittfrequenz bestimmst du selbst. Die App schätzt deinen Gang aus Tempo und Trittfrequenz und sagt dir, wann du schalten solltest (Lieblings-Trittfrequenz in den Einstellungen).
- **Virtuelle Schaltung**: Rad bleibt in einem Gang (z. B. 50×17). Du schaltest in der App (15 Gänge aus deinen Kettenblättern und der Kassette), der KICKR ändert dafür den Widerstand.

## Eingebaute Strecken

- **Felsenküste** (3D-Welt, Lofoten-Stil, Serpentinen an Kirchturm-Rampe und Burgberg): 37 km, ca. 660 hm, für Schwellen-Intervalle. Vier Anstiege (Kirchturm-Rampe 8 min, Mühlenpass 10 min, Klippenstraße 12 min, Burgberg 10 min) bei FTP, dazwischen ca. 5 min Abfahrt und Küste. Im Anstieg zeigt die App Intervall, Restzeit und Zielbereich 95–105 % FTP.
- **Passo Demo**: 12 km Alpenanstieg zum Ausprobieren.

## Footage-Tipps

- GoPro mit **GPS an** filmen (HERO5 bis HERO13 schreiben GPS ins MP4). Lange Fahrten teilt die GoPro in Kapitel (GX01…, GX02…): alle Kapitel zusammen auswählen.
- Kamera ruhig am Lenker oder Brustgurt, 60 fps, Linear-Modus.
- GoPro-Höhendaten sind ungenau. Beim Import holt die App die Höhe aus einem Geländemodell (Open-Meteo, kostenlos). Ohne Internet wird die GPS-Höhe stark geglättet.
- Andere Kameras: Video plus GPX-Datei zusammen auswählen (Start von Video und GPX sollte gleich sein).

## Claude-Connector: Claude als Coach, Uhr-Workouts per Chat

RIDEFRAME hat einen eigenen MCP-Server (`tools/mcp-api.mjs`, Streamable HTTP unter `/mcp/<token>`, ohne SDK). Seit 25.11. sieht Claude darüber alle Daten des Kontos (nur lesend): Profilwerte, alle Aktivitäten, Fitness/Form, Gewicht und die Erholungswerte der Uhr, und berät auf dieser Grundlage. Schreiben kann Claude weiterhin nur die Uhr-Workouts: Claude baut Kraft-Workouts direkt in dein Konto, z. B. „Mach mir ein Push-Workout mit 4 Übungen, orientier dich an meinen letzten Gewichten“. Sie erscheinen in der App (Strength → Watch workouts, Settings → Devices → Watch screens & workouts) und auf der Garmin-Uhr bei ihrer nächsten Synchronisierung.

1. In RIDEFRAME angemeldet, **über die öffentliche https-Adresse** (z. B. den Tailscale-Funnel-Link): Settings → Devices → **Claude connector** → **Create link** → **Copy**. Der Link wird nur dieses eine Mal angezeigt.
2. In Claude (claude.ai oder App): Settings → Connectors → **Add custom connector**, Namen eingeben (z. B. RIDEFRAME), Link einfügen, hinzufügen.
3. Im Chat den Connector einschalten und loslegen.

Werkzeuge zum Schreiben: `create_workout`, `update_workout`, `delete_workout`. Nur lesend: `list_exercises`, `list_workouts`, `get_strength_history` (Zeitübungen in Sekunden) und seit 25.11. `get_profile` (FTP, Puls, Zonen, Gewicht, Ziel, Größe; nie E-Mail oder Schlüssel), `list_activities` (alle Sportarten und Quellen inkl. Strava-Import, kurze Zeilen mit Belastungspunkten, Filter nach Art und Zeitraum, bis 100), `get_activity` (Runden, Intervalle, km-Splits, Bestwerte, höchstens 60 Punkte Verlauf, nie die Sekunden-Rohdaten), `get_fitness` (Fitness/Ermüdung/Form, VO2max-Schätzung, Wochensummen; serverseitig mit demselben `js/fitness.js` wie das Profil, über `tools/coachdata.mjs`), `get_weight` (`js/bodylib.js`: letzter Wert, Trend, 7/30 Tage, Ziel) und `get_health` (Erholungswerte der Uhr). Geprüft wird mit derselben Regel wie im Uhr-Editor (`js/watchfields.js`): bis 30 Workouts, je bis 20 Übungen, 1–10 Sätze, 1–100 Wiederholungen (bei Zeitübungen Sekunden), 0–500 kg in 0,25er-Schritten, 0–600 s Pause in 5er-Schritten. Unbekannte Übungsnamen werden abgelehnt (mit den ähnlichsten Treffern), nie geraten.

**Wichtig:** Der Link ist ein Geheimnis. Wer ihn kennt, kann ohne weiteres Login alle oben genannten Daten lesen und deine Uhr-Workouts ändern und löschen (keine E-Mail, kein Passwort, nichts von anderen Konten). Links von vor dem 25.11. zeigen in den Einstellungen einmal den Hinweis „This link can now also read activities, weight and recovery“. Also nicht teilen oder posten. Bis zu 3 Links pro Konto; unter Settings → Devices → Claude connector → **Remove** ist ein Link sofort tot. Auf dem Server liegt nur ein SHA-256-Hash, je Link höchstens 60 Aufrufe pro Minute.

### Erholungswerte von der Uhr

Die Uhr-App (`garmin/source/Health.mc`) liest bei jedem Start und vor jedem Hochladen Garmins eigene Werte (Schlafwert, Body Battery, Erholungszeit, Stress, Ruhepuls, VO2max, Trainingszustand, Atmung, SpO2, Schritte) und schickt sie an `POST /api/watch/health`. Der Server (`tools/health-api.mjs`) hält je lokalem Tag einen Eintrag (`users/<id>/health.json`, neuester Wert je Feld, 400 Tage), die App liest `GET /api/account/health?days=`; die Karte „Recovery“ auf der Startseite (`js/healthcard.js`) zeigt sie. Neue Uhr-Berechtigungen: `UserProfile`, `SensorHistory`, `ComplicationSubscriber`. Tests: `node --test tools/health-test.mjs`, UI: `NODE_PATH=$(npm root -g) RIDEFRAME_DATA=$(mktemp -d) node tools/healthcard-ui.cjs [shots]`.

## Routen planen und navigieren (Handy, Draußen)

Draußen-Aufnahme → Routen-Chip auf der Karte (oder Einstellungen → Route) öffnet **Routes**: eine Seite mit drei Wegen hinein und einer Liste.

- **Plan**: Kartenplaner. Start = eigene Position (oder Suche / Tippen auf die Karte), Ziel per Ortssuche oder Tippen, beliebig viele Zwischenpunkte durch Tippen (landen dort, wo sie den Weg am wenigsten verlängern; „+“ für einen gesuchten Zwischenpunkt), Marker ziehen, Rückgängig, **Round trip**, Rad **Road / Gravel / Bike**. Jede Änderung rechnet die Route über unseren Server neu: Distanz, Anstieg, Zeit (aus der üblichen Geschwindigkeit der letzten Ausfahrten, sonst 25 km/h Rennrad, 20 km/h Gravel/Rad, plus 1 h je 1000 Hm), Höhenprofil. **Save** legt sie in die Liste, **Start** speichert und navigiert. Geplante Routen lassen sich in der Vorschau mit **Edit** weiterbearbeiten.
- **Komoot**: Tour-Link einfügen (komoot.com/de, auch mit `share_token`). Geht nur für öffentliche oder geteilte Touren (inoffizielle Schnittstelle; private Touren: „This tour is private …“). Sonst als GPX exportieren und als Datei laden.
- **File**: .gpx / .tcx / .fit wie bisher; **Strava** erscheint, wenn Strava verbunden ist.
- **Liste**: Umriss, km, Hm, Quelle (Planned / Komoot / File / Strava / Ride), „✓ Offline“, Send to watch, Umbenennen, Löschen. Tippen = Vorschau (Karte, Zahlen, Profil, **Navigate**).

**Navigation** ist eine Schicht auf dem Fahrbildschirm (die Aufnahme bleibt dieselbe): Banner mit gezeichnetem Pfeil (links, rechts, leicht, scharf, geradeaus, Wende, Kreisel mit Ausfahrt, Ziel), Distanz und Straße, „then“-Hinweis, wenn das nächste Manöver binnen 150 m folgt. Karte folgt in Fahrtrichtung (Norden-oben-Schalter, nach Verschieben ein Zentrieren-Knopf), Route vorne orange, gefahrener Teil gedimmt, Straßennamen-Ebene, Zoom nach Tempo und enger vor Abzweigen. Leiste darunter: Rest-km, Rest-Hm, Ankunftszeit, Profil mit Position. Ansagen auf Englisch (Web Speech, Stummschalter im Banner) bei ~300 m und ~50 m (früher bei schnellem Tempo), „You have left the route“, „Back on route“, „You have arrived“, dazu Vibration. Abseits der Route: Pfeil + Abstand zurück, **Reroute** (und automatisch nach 20 s, wenn online und angemeldet): Weg zurück auf die Route *voraus*, der Rest bleibt.

Importierte Routen haben nur eine Linie: beim Speichern/ersten Navigieren holt der Server die Manöver per Map-Matching; offline oder ohne Anmeldung gibt es die Abzweige aus der Form der Linie. Beim Speichern/Navigieren werden die Kartenkacheln entlang der Route (Zoom 12–16, ±250 m, höchstens 1500 Kacheln, sonst ohne Zoom 16, sonst „Too long for the offline map“) in den Cache `rf-navtiles-1` geladen; der Service Worker liefert sie zuerst aus.

Server (`tools/nav-api.mjs`, nur angemeldet, Anbieter-Parser in `tools/nav-providers.mjs`): `/api/nav/route`, `/match`, `/search`, `/reverse`, `/komoot`. Dahinter Valhalla (FOSSGIS, `NAV_VALHALLA`), Photon (`NAV_PHOTON`) und Komoot (`NAV_KOMOOT`); 1 Anfrage/s je Konto (5 auf einmal), 3/s für alle, 15 min Cache, User-Agent „RIDEFRAME (private app)“ ohne persönliche Daten, 12 s Timeout. Karten: Esri Canvas grau + Esri Label-Ebene, eine Stelle: `js/maptiles.js`. Tests: `node --test tools/nav-test.mjs` (mit echten Beispielantworten in `tools/fixtures/nav/`), `NODE_PATH=$(npm root -g) node tools/nav-ui.cjs`.

### Etappen, Höhenprofil und E-Bike (23.12.)

- **Etappen**: Im Planer ist jeder Zwischenpunkt entweder ein Formpunkt (Kreis, die Route läuft nur darüber) oder ein **Stopp** (nummeriertes Quadrat = Etappenende). Tippen auf den Punkt links in der Zeile schaltet um; ein per Suche gewählter Ort ist gleich ein Stopp, ein auf die Karte getippter ein Formpunkt. Ab zwei Etappen zeigt der Planer und die Vorschau je Etappe Name, Kilometer und Höhenmeter, das Profil bekommt eine gestrichelte Marke.
- **Höhenprofil** (`js/elevation.js`): aus den Höhen des Routendienstes (Geländemodell mit etwa 30 m Raster), über 120 m geglättet, Steigung auf ±15 % begrenzt, höchstens 600 Punkte. Die Höhenmeter in Liste, Planer, Vorschau und auf der Uhr stammen alle aus diesem einen Profil. Folge der Glättung: kurze Rampen über 15 % und Wellen unter etwa 100 m Länge fehlen, die Summe liegt eher unter der eines Barometers.
- **E-Bike** (Vorschau → Zeile E-bike, `js/ebikeui.js` + `js/ebike.js`): Rad wählen (Cube Nuroad Hybrid C:62 SLT 400X voreingestellt, weitere Modelle, oder „Other“ mit Motor und Radtyp), Akku in Wh, Radgewicht, eigene Leistung (Vorschlag 60 % der FTP), Range Extender wo es ihn gibt. Die Tabelle rechnet die Route je Unterstützungsstufe durch: Restakku im Ziel oder „empty at km …“, dazu die Fahrzeit; der Haken markiert die stärkste Stufe, die bis ins Ziel reicht. **Auto** regelt die Unterstützung so, dass der Akku mit etwa 5 % Rest ankommt. Die gewählte Zeile ist die Stufe, in der die Uhr startet. „Use“ speichert den Plan an der Route; liegt sie schon auf der Uhr, wird sie neu gesendet.
- **Auf die Uhr**: „Send to watch“ schickt Linie, Abbiegehinweise, Höhenprofil, Etappen und E-Bike-Plan. `GET /api/watch/routes` markiert solche Routen mit `h:1` (Höhen) und `eb:1`; `GET /api/watch/profile?id=` liefert das Profil kompakt (unter 8 KB, höchstens 300 Punkte) für die Routenfahrt auf dem Trainer.
- **Grenzen der Prognose**: eine Schätzung, etwa ±15 %. Kein Wind, keine Kälte (ein kalter Akku liefert spürbar weniger), kein Stop-and-go, konstante eigene Leistung, Unterstützung nur bis 25 km/h, Motorwirkungsgrad pauschal 78 %, Stufen-Prozente nach Herstellerangabe (in der Rad-App verstellbar, dann stimmt die Tabelle nicht mehr). Mit 5 % Reserve gerechnet; wer knapp plant, nimmt die Stufe darunter.
- Test: `NODE_PATH=$(npm root -g) node tools/ebike-ui.cjs` (Planer → Etappen → E-Bike → Uhr, mit echten Routendienst-Antworten aus `tools/fixtures/nav/`).

## Technik

Reines HTML/CSS/JavaScript ohne Build-Schritt und ohne Abhängigkeiten.

- `js/gpmf.js` liest die GoPro-Telemetrie (GPMF, GPS5/GPS9) direkt aus dem MP4, ohne die ganze Datei zu laden
- `js/track.js` rechnet GPS in eine Strecke um (Distanz, geglättete Höhe, Steigung, Videozeit)
- `js/physics.js` Rad-Physik (Rollwiderstand, Luftwiderstand, Hangabtrieb)
- `js/trainer.js` Web Bluetooth: FTMS (Indoor Bike Simulation), Wahoo-Legacy-Fallback, Pulsgurt
- `js/ride.js` Fahrmodus: Videotempo-Regelung, HUD, Ghost, Speichern
- `js/demo.js` eingebaute Demo-Strecke ohne Video

Lizenz: MIT

## Sparmodus für schwache Grafik (23.12.)

Laptops mit eingebauter Grafik (Intel HD/UHD/Iris, AMD integriert) bekommen automatisch den Sparmodus (`js/world/perf.js`, Auswahl „Performance“ auf der Streckenseite: Auto / Economy / Full quality, `?lite=1|0` zum Testen). Er ist unabhängig von der Grafikstufe 1–4 (die regelt nur, wie viel Leben die Welt hat): einfacher Boden-Shader ohne Normal-Maps (`terrainmat.js` `liteTerrain`), gescannte Felsen nur an der Straße, dünneres Gras, keine Kantenglättung, Schatten 1024 ohne Weichzeichner, kein Milchglas über dem 3D-Bild (`html.rf-lite`), keine Tempo-Unschärfe. Während der Fahrt folgt die Auflösung der Bildrate (100 → 85 → 72 → 60 → 50 %, bei 72 % gehen vorher die Schatten aus, ganz unten das Gras); das gilt auch ohne Sparmodus auf der untersten Renderstufe, und ein Gerät, das dabei unter 72 % fällt, startet beim nächsten Mal im Sparmodus. `?fps` blendet Bildrate, Stufe und Auflösung ein. Jede Fahrt meldet etwa einmal pro Minute GPU-Name, Stufe, Auflösung und Bildrate an `POST /api/perf` (`tools/perf-api.mjs`, eine Zeile je Meldung in `<Daten>/perf.log`). Messen: `NODE_PATH=$(npm root -g) node tools/world-perf.cjs --query "&lite=1" --variants base,noterrain,nograss --shots <Ordner>` (Software-Renderer: zeigt Anteile, keine echten fps). Tests: `node --test tools/perf-test.mjs`.
