# Zeichnungsseite

Technische 2D-Zeichnungen im Browser erstellen – ohne CAD-Kenntnisse, ohne Konto, kostenlos.
Man skizziert ein Plattenteil (Außenkontur und Bohrungen), bestätigt die Maße und erhält eine
technische Zeichnung als PDF oder SVG.

> **Wichtig:** Die Anwendung prüft keine Fertigungs- oder Normgerechtheit. Darstellung und Bemaßung
> sind an ISO 128 / ISO 129-1 angelehnt, aber **nicht normgeprüft**. Jede Zeichnung ist ein Entwurf,
> bis eine fachkundige Person sie geprüft hat.

## Inhalt

1. [Was die Anwendung kann (MVP)](#was-die-anwendung-kann-mvp)
2. [Leitungsplanung (auch auf Fotos)](#leitungsplanung-auch-auf-fotos)
3. [Besprechung (bis 6 Personen)](#besprechung-bis-6-personen)
3. [Einrichten und starten](#einrichten-und-starten)
4. [Lokal testen](#lokal-testen)
5. [Veröffentlichen](#veröffentlichen)
6. [Eigenes Firmenlogo in Zeichnungen und Berichten](#eigenes-firmenlogo-in-zeichnungen-und-berichten)
7. [Datenschutz: welche Daten wohin gehen](#datenschutz-welche-daten-wohin-gehen)
8. [Kosten](#kosten)
9. [Grenzen und offene Punkte](#grenzen-und-offene-punkte)
10. [Aufbau des Codes](#aufbau-des-codes)
11. [Lizenz](#lizenz)

## Was die Anwendung kann (MVP)

- **Zeichenfläche** mit Maus, Stift und Touch: Zoom (Mausrad, Knöpfe, zwei Finger), Verschieben, Raster, Einrasten.
- **Werkzeuge:** Freihand-Skizze, Kontur (Eckpunkte antippen), Rechteck, Bohrung, Langloch, Nut, Absatz, offene Nut.
- **Absatz an der Platte** (Werkzeug „Absatz“, Taste A): vom Rand ins Teil ziehen; die Stufe geht über die
  ganze Kante. Breite bestätigen und Tiefe (von oben) eintragen. Das Blatt zeigt die Absatzkante, deren Lage,
  „Absatz tief … (Restdicke …)“ und die Stufe in Vorder-, Seiten- und 3D-Ansicht.
- **Platte oder Welle** (Knöpfe oben): Bei „Welle“ besteht das Teil aus **Absätzen** von links nach
  rechts, je mit Durchmesser, Länge und optional einer Fase (45°) links/rechts. „+ Absatz anhängen“
  bzw. „+ davor“ fügt Absätze hinzu. Das Blatt zeigt die Vorderansicht mit Ø-Maßen, die Längen als
  Kette mit der Gesamtlänge als Hilfsmaß in Klammern, Fasen und die Seitenansicht von links. Gezeichnet
  wird erst, wenn alle Durchmesser und Längen eingetragen sind. **Außengewinde** je Absatz: Bezeichnung
  (z. B. M20), Gewindelänge (leer = ganzer Absatz), Beginn links/rechts und Kerndurchmesser (aus der
  Norm, wird nicht ergänzt). Auf dem Blatt steht dann „M20“ statt des Durchmessers, der Kerndurchmesser
  als schmale Linie, das Gewindeende als breite Linie und die Gewindelänge als Maß.
  Jede Kante kann statt einer **Fase** einen **Radius** bekommen (Auswahl „Fase 45° / Radius“).
  **Innenbohrung** (zentrisch) am linken und/oder rechten Ende: Durchmesser, Bohrtiefe oder durchgehend,
  optional **Flachsenkung** (Ø, Tiefe) oder **Kegelsenkung** (Ø, Winkel der Senkfläche zur Achse –
  Schnellwahl 30°/45° oder frei) und **Innengewinde** (Bezeichnung, Gewindetiefe; der Durchmesser ist
  dann der Kernlochdurchmesser). Auf dem Blatt als verdeckte Kanten mit Beschriftung, in der
  Seitenansicht als Kreise. Fasen an einer Kante zu einem größeren
  Nachbarabsatz oder zu große Fasen werden gemeldet und nicht gezeichnet. Platten-Elemente bleiben
  erhalten, wenn man zurück auf „Platte“ wechselt.
- **Langloch** (Werkzeug „Langloch“, Taste L): durchgehend, mit runden Enden; Breite, Länge und Lage
  bestätigen. Auf dem Blatt „Langloch Breite × Länge“.
- **Nach dem Anlegen zurück auf „Auswahl“:** Ist ein Element fertig (Rechteck, Kontur geschlossen,
  Bohrung, Langloch, Nut, Absatz – in der Leitungsplanung Rohr/Kanal nach „Fertig“, Formteil, Gerät,
  Hinweis, Messstrecke), schaltet das Werkzeug auf „Auswahl“. So legt ein weiterer Klick nichts
  versehentlich an. Nur die Freihand-Skizze bleibt aktiv.
- **Mehr Platz:** Ansicht-Knöpfe (Zoom, Raster, Einrasten, Einheit) schweben oben rechts auf der
  Zeichenfläche; „☰ Leiste“ blendet die Seitenleiste aus und ein.
- **Fasen und Radien:** Kontur auswählen, im rechten Bereich je Ecke (E1, E2 …) „Fase“ oder „Radius“
  wählen und das Maß eingeben. Beschriftung z. B. „5×45°“ oder „R10“. Zu große Werte werden gemeldet.
- **Nut mit runden Enden** (Werkzeug „Nut“, Taste N): vom einen Rundungsmittelpunkt zum anderen ziehen,
  danach Breite, Gesamtlänge und Lage bestätigen. Mit Tiefe (Nut) oder durchgehend (dann heißt sie Langloch).
- **Offene Nut vom Rand** (Werkzeug „Offene Nut“, Taste O): Rechteck vom Rand ins Teil ziehen, danach
  Breite, Länge und Lage bestätigen. Durchgehend (wird aus der Kontur ausgeschnitten) oder mit Tiefe.
- **Bohrungsarten** (Auswahl rechts, bevor man die Bohrung zeichnet): Durchgangsbohrung oder
  Sacklochbohrung, jeweils optional mit Flachsenkung und/oder Gewinde. Tiefen, Senkmaße,
  Gewindebezeichnung und Kernlochdurchmesser gibt der Nutzer ein – die App ergänzt keine Tabellenwerte. Auswählen, Verschieben,
  Eckpunkte ziehen, Löschen, Rückgängig/Wiederholen (Strg+Z / Strg+Y).
- **Drei getrennte Ebenen:**
  1. die ursprüngliche **Skizze** (grau, wird nie verändert),
  2. automatisch erkannte **Vorschläge** (orange gestrichelt, müssen übernommen oder verworfen werden),
  3. **Geometrie mit Maßen**, jedes Maß sichtbar als *geschätzt* (orange, „≈“) oder *bestätigt* (grün).
- **Maßeingabe** in mm, cm oder Zoll (intern immer mm, 1 in = 25,4 mm). Dezimalkomma oder -punkt.
- **„Fehlende Angaben“**: listet alles, was für eine vollständige Zeichnung fehlt, und warnt bei
  Bohrungen außerhalb der Kontur oder Überschneidungen.
- **Skizzenerkennung** (lokal, ohne KI-Dienst): macht aus geschlossenen Freihand-Strichen Vorschläge
  für Konturen oder Bohrungen und nennt Unsicherheiten.
- **Zeichnungsblatt** A4/A3 quer mit Rahmen, Schriftfeld, Maßstab (automatisch oder 5:1 … 1:20),
  automatischer Bemaßung (gezeichnete, noch nicht bestätigte Maße mit „≈“ markiert) und deutlichem Status
  („Angaben fehlen“, „Entwurf“, „Fachlich geprüft“). Ein Prüfvermerk kann nur von Hand eingetragen
  werden und verfällt bei jeder späteren Änderung.
- **Export** als PDF und SVG – ohne Wasserzeichen; ein über „Dein Logo“ hinterlegtes Firmenlogo
  des Anwenders steht im Schriftfeld.
- **Projektdatei** (`.zeichnung.json`) speichern und wieder öffnen; zusätzlich automatische Sicherung
  im Browser.

## Leitungsplanung (auch auf Fotos)

Über die Leiste oben gibt es zwei Bereiche: **Zeichnung** (technische Zeichnung von Plattenteilen) und
**Leitungsplanung** (`planung.html`). Fotos vom Objekt werden in der Leitungsplanung als eigenes Blatt
eingefügt; die frühere eigene „Fotoplanung“ gibt es nicht mehr (alte Links mit `#foto` öffnen das erste
Foto-Blatt). Stand jetzt:

- Planungsprojekt mit Projektname, Objekt, Datum, Planstand, Bearbeiter und Notizen; mehrere Blätter.
- Hallenplan, Grundriss oder Foto als Hintergrund einfügen – Knopf „Plan / Bild einfügen“, Datei auf die
  Zeichenfläche ziehen oder mit Strg+V einfügen: **PDF** (Seite wählbar, wird lokal mit pdf.js in ein
  Bild umgewandelt) oder Bild (PNG, JPG, WebP, GIF, BMP, SVG). DWG/DXF bitte vorher als PDF speichern.
  Der Hintergrund ist standardmäßig gesperrt; entsperrt lässt er sich verschieben. Deckkraft einstellbar.
- **Bildgröße in Wirklichkeit** in m oder mm: echte Breite oder Höhe des ganzen Bildes eintragen, der
  andere Wert folgt aus dem Seitenverhältnis; daraus ergibt sich der Maßstab, Gezeichnetes wächst mit.
  Ein Hinweis erinnert daran, den Maßstab an einem bekannten Maß nachzuprüfen (Ränder im Bild).
- **Maßstab** über eine bekannte Strecke („diese Strecke ist 12,5 m“) oder bei maßstäblichen PDFs über
  den Planmaßstab (1:100). Ohne Maßstab werden keine Längen angezeigt („Länge unbekannt“).
- Einheit mm, cm oder m; Raster, Einrasten, Winkelfang (15°), Zoom, Verschieben, Rückgängig/Wiederholen.
- Werkzeug „Messen“ für Strecken; Elemente sind auswählbar, verschiebbar und löschbar.
- Foto-Blätter (Häkchen „Das Bild ist ein Foto“): Foto unverändert laden, Maßstab über bekannte Länge, mit deutlichem Hinweis, dass ein
  nicht entzerrtes Foto nur in einer Ebene ungefähr maßhaltig ist.
- Speichern als `.planung.json` (enthält die Originale der Pläne und Fotos) und automatische Sicherung
  im Browser (IndexedDB).
- **Rohrleitungen** (Taste R) als Bauteile: Leitungstyp (Kältemittel Saug/Flüssig, Kondensat, Heizung,
  Kaltwasser, Trinkwasser, Abwasser, Sonstige), Farbe, Außendurchmesser oder Dimension als Text,
  Material, Dämmung, Strömungsrichtung, Beschriftung. Punkte antippen, mit „Fertig“ oder erneutem
  Antippen des letzten Punkts abschließen.
- **Luftkanäle** (Taste K): Zuluft, Abluft, Außenluft, Fortluft, Umluft; rechteckig (Breite × Höhe) oder
  rund (Durchmesser), Maß ausdrücklich als innen oder außen. Mit Maß und Maßstab wird der Kanal in
  echter Breite gezeichnet.
- **Formteile** (Bogen, Abzweig, Übergang, gerades Stück) als Symbol; auf einem Kanal gesetzt, liegen
  sie auf der Kanalachse und übernehmen Richtung und Luftart.
- **Höhen** (Anfang, Ende, zusätzliche Steig-/Fallstrecke, Bezug) werden nur eingetragen, nie
  geschätzt. Offene Maße und Höhen erscheinen als Hinweis, blockieren aber nichts.
- Die vorgeschlagenen Farben je Leitungstyp und Luftart sind nur Vorschläge und frei änderbar.
- **Geräte** (Taste G): Außengerät, Wandgerät, Deckenkassette, Lüftungsgerät, sonstiges Gerät. Bezeichnung
  wird fortlaufend vergeben (WG 1, WG 2 …). Hersteller/Typ, Größe in der Draufsicht und Montagehöhe trägt
  der Nutzer ein; ohne Größe bleibt das Symbol gestrichelt und nicht maßstäblich.
- **Anschlüsse:** Eine Rohrleitung, die auf einem Gerät beginnt oder endet, ist dort angeschlossen und
  wandert beim Verschieben des Geräts mit. Am Gerät gibt es „Kondensatleitung anschließen“. Bei Wandgeräten
  und Kassetten ohne Kondensatleitung erscheint ein Hinweis.
- **Legende** aller verwendeten Leitungstypen, Luftarten, Formteile und Geräte – in der Seitenleiste und
  (abschaltbar) auf der Zeichenfläche.
- **Hinweis setzen** (Taste H): von der Stelle, auf die der Pfeil zeigen soll, zur Textposition ziehen
  (oder nur antippen). Text mehrzeilig, Farbe wählbar; Pfeilspitze und Text einzeln verschiebbar.
- **Ebenen** je Blatt: Hallenplan/Foto, Luftkanäle und Formteile, Rohrleitungen, Kondensatleitungen,
  Geräte, Hinweise, Messstrecken – jeweils ein-/ausblendbar und sperrbar. Gesperrte Ebenen bleiben
  sichtbar, sind aber nicht auswählbar. Zeichnet man in eine ausgeblendete oder gesperrte Ebene, wird
  sie mit einem Hinweis wieder freigegeben.

- **Stückliste** (Knopf „Stückliste“): neutrale Positionen ohne Preise, gruppiert nach Rohrleitungen,
  Luftkanälen, Formteilen und Geräten. Längen = Planlänge plus eingetragene senkrechte Strecken
  (Höhenunterschied Anfang/Ende und Steig-/Fallstrecke); Bögen aus Richtungswechseln der Kanalachse.
  Keine Zuschläge. Jede Position ist als *berechnet*, *offen* (Maß oder Maßstab fehlt), *von Hand* oder
  *von Hand geändert* gekennzeichnet. Mengen und Bemerkungen änderbar, Positionen weglassbar oder von
  Hand ergänzbar. Export als CSV (Semikolon, deutsches Zahlenformat, für Excel/LibreOffice).

- **Export** (Knopf „Export“) als PDF oder Bild (PNG): Papierformat A4–A1, quer oder hoch, Maßstab
  (1:20 … 1:1000 oder eingepasst), Ausschnitt um den Inhalt oder um die aktuelle Ansicht, mit oder ohne
  Hallenplan und Legende. Schriftfeld mit Projektdaten, Planstand, Maßstab und Maßstabsbalken sowie dem
  Vermerk „Planungsunterlage – nicht geprüft, nicht verbindlich“. Passt der Inhalt im gewählten Maßstab
  nicht aufs Blatt, gibt es eine Warnung. Optional die Stückliste als weitere PDF-Seiten.
  Ein über „Dein Logo im Plan“ hinterlegtes Firmenlogo steht links neben dem Schriftfeld, auf den
  Stücklisten- und Montageplan-Seiten oben rechts. Kein Wasserzeichen.

- **Planstände:** „Stand A abschließen“ friert den aktuellen Stand mit Änderungsvermerk ein; danach geht
  es mit Stand B weiter (Bezeichnung wird vorgeschlagen, doppelte werden abgelehnt). Frühere Stände
  bleiben unverändert im Projekt, zeigen die Unterschiede zum aktuellen Stand (neu/geändert/entfernt),
  lassen sich als eigene Datei speichern oder als Arbeitsstand übernehmen (rückgängig machbar). Im PDF
  steht eine Änderungstabelle über dem Schriftfeld.

- **Bild drehen, ausrichten und entzerren** (aufklappbar unter dem Hintergrund, vor allem für Fotos): um 90° drehen, an einer Kante waagrecht/senkrecht
  ausrichten, Perspektive über eine rechteckige Fläche entzerren – 4 Ecken antippen oder zwei Kantenpaare
  nachziehen (für verdeckte Ecken). Mit Breite und Höhe der Fläche ergibt sich der Maßstab, deutlich
  gekennzeichnet als „gilt nur in dieser Ebene“. Ohne Maße wird nur die Perspektive ungefähr gerade
  gerichtet, ohne Maßstab. Gezeichnetes wird mitgeführt, das Original bleibt erhalten und lässt sich
  wiederherstellen. Mehrere Flächen aus einem Foto: „Weitere Fläche aus diesem Foto“ legt ein neues
  Foto-Blatt mit demselben Original an. Die Bildberechnung läuft vollständig im Browser.

- **Montageplanung** (Knopf „Montage“, freiwillig): Arbeitsschritte mit Bauteilen/Bereich, Beginn, Ende,
  Anzahl Monteure, Personal, Notiz und „erledigt“; Reihenfolge änderbar; allgemeine Montagehinweise.
  „Schritte aus der Planung vorschlagen“ legt nur Titel und betroffene Bauteile an – Termine und Personal
  bleiben offen und werden als offen gemeldet. Export als CSV oder als PDF (Montageplan allein oder mit
  Stückliste, mit eigenem Firmenlogo falls hinterlegt); im Plan-Export kann der Montageplan angehängt werden.

- **Assistent** (lokal, ohne Internet): listet fehlende Angaben und Widersprüche in den eigenen Eingaben
  (z. B. offene Maße, steigende Kondensatleitung laut Höhen, doppelte Gerätebezeichnungen, Geräte ohne
  Kondensatanschluss) und nennt den nächsten sinnvollen Schritt. „Zeigen“ springt zum Bauteil und öffnet
  das passende Feld. Er ergänzt keine Werte, ersetzt keine Fachplanung und erklärt den Plan nie für
  geprüft. Ein KI-Chat mit einem externen Dienst ist bewusst **nicht** eingebaut (siehe Grenzen).

## Kühllast (erste Orientierung)

Eigener Bereich **Kühllast** (`kuehllast.html`), erreichbar über die Kopfleiste und über den Knopf **„Kühllast berechnen“** in der Leitungsplanung.

- **Pflichtangaben** (deutlich markiert): Raumfläche, Raumhöhe, Ausrichtung der Außenflächen, Fenster (Richtung, Anzahl, Breite × Höhe), Sonnenschutz ja/nein, Anzahl Personen. Damit ist bereits eine Berechnung möglich.
- **Optionale Angaben** in aufklappbaren Gruppen: Raumvolumen (sonst Fläche × Höhe), Raumname, Nutzung, Standort/Breitengrad, Verglasung (g-Wert), U-Wert der Fenster, Art des Sonnenschutzes (F_C), Wände/Dach/Decke/Nachbarräume mit Fläche und U-Wert, Aufenthaltsdauer, Geräte, Beleuchtung, sonstige Wärmequellen, Lüftung, Raum- und Außentemperatur, Luftfeuchte, Nutzungszeiten, Zuschlag. Fehlende Angaben werden nicht abgefragt, sondern im Ergebnis mit „ergänzen“ angeboten.
- **Ergebnis**: Kühllast des Raums (trocken + feucht) und daraus die erforderliche Kühlleistung in kW (nur mit einem selbst gewählten Zuschlag, sonst gleich). Getrennt davon ein Hinweis, warum das nicht die Nennleistung eines Klimageräts ist. Dazu Lastanteile mit Rechenweg, verwendete Annahmen mit Quelle, fehlende Angaben, Einschätzung der Ergebnisqualität (Erste Orientierung / Verfeinert / Weitgehend vollständig).
- **Speichern/Export**: Eingaben und Ergebnis als `.kuehllast.json`, Bericht als HTML und als PDF – ohne Wasserzeichen; das eigene Firmenlogo (Kasten „Dein Logo im Bericht“ oben im Formular) steht oben rechts. Autospeicher nur im Browser.

**Verfahren und VDI 2078:** Aktuell ist VDI 2078:2015-06. Sie verlangt ein dynamisches Verfahren (Rechenkern VDI 6007 Blatt 1) und für Software ein Validierungsverfahren. Dieses Werkzeug ist **nicht** danach geprüft oder validiert und behauptet keine Normkonformität. Es rechnet vereinfacht: Sonne bei klarem Himmel (Meinel-Formel, Luftmasse nach Kasten & Young, Diffusanteil 10 %, Bodenreflexion 0,2 als Annahme), stundenweise über den 21. Mai bis 21. September; keine Speicherwirkung der Bauteile; Wärmedurchgang mit fester Temperaturdifferenz ohne Sonnenerwärmung der Außenflächen; Lüftung nur trocken. Alle Quellen stehen im Ergebnis und im Bericht.

## Besprechung (bis 6 Personen)

Eigener Bereich `besprechung.html` (grüner Reiter, grün = online gemeinsam). Die Leitung startet eine Besprechung,
legt die Spielregeln fest (Warteraum, neue zuerst stumm, Chat, Kamera, Bildschirm, höchstens 2–6 Personen) und schickt
den Link. Gäste brauchen kein Konto. Leitung und Sitzungsadmins stellen per Klick auf eine Person ein, wer sprechen,
chatten, die Kamera oder den Bildschirm zeigen darf, schalten stumm, erteilen das Wort, machen jemanden zum
Sitzungsadmin oder entfernen ihn. Jede Person kann Nachrichten oder Personen beim Betreiber melden.

- **Ton und Bild** laufen direkt von Gerät zu Gerät (WebRTC). Bis 6 Personen geht das ohne Medien-Server.
  Zum Finden des Weges wird der STUN-Dienst von Cloudflare gefragt. In sehr strengen Firmennetzen kann eine
  Verbindung ohne TURN-Server scheitern.
- **Raum-Server** (`server/besprechung/worker.js`, Cloudflare Worker mit Durable Objects): reicht nur
  Verbindungsdaten weiter, verteilt den Chat und achtet auf die Spielregeln. Der Chat wird gelöscht, wenn der Raum
  leer ist oder beendet wird. Unbenutzte Räume verschwinden nach 30 Tagen.
- **Betreiber-Übersicht:** In „Befehl suchen“ den Betreiber-Code eintippen → „Betreiber-Zugang öffnen“. Zeigt offene
  Räume, Meldungen und die Sperrliste. Der Betreiber kann Räume beenden, Personen ausschließen und sperren
  (24 Stunden, 1 Woche, 1 Monat, für immer), Sperren aufheben und einem Raum **sichtbar** beitreten (alle sehen
  „Der Betreiber ist beigetreten“). Gesperrt werden Gerät und Internet-Anschluss (als Prüfsumme).
  Der Code wird nur auf dem Server geprüft (Geheimnis `BETREIBER_CODE`); nach 5 Fehlversuchen ist ein Anschluss
  15 Minuten gesperrt.

**Server einrichten (einmalig, auf dem eigenen PC):**

```bash
cd server/besprechung
npx wrangler login
npx wrangler deploy                      # legt bkb-besprechung.<konto>.workers.dev an
npx wrangler secret put BETREIBER_CODE   # Betreiber-Code eingeben (wird nicht angezeigt)
# Ton/Bild auch im Handy-Netz: im Cloudflare-Dashboard unter Realtime → TURN Server einen Schlüssel anlegen, dann
npx wrangler secret put TURN_KEY_ID      # „Turn Token ID“
npx wrangler secret put TURN_KEY_TOKEN   # „API Token“ des TURN-Schlüssels
```

Ohne TURN-Schlüssel nutzt die Seite nur STUN; dann klappt Ton/Bild zwischen manchen Netzen nicht (Chat geht trotzdem).
TURN-Zugänge gibt es nur für eingelassene Teilnehmer über die Raumverbindung (3 Stunden gültig, alle 2 Stunden erneuert);
das offene `/ice` liefert nur STUN.

**Kostensicherung:** TURN wird nur ausgegeben, solange der Monatsverbrauch (laut Cloudflare-Analytics, hinein + hinaus)
unter `TURN_LIMIT_GB` liegt (Standard 700 GB, höchstens 950; der Freibetrag sind 1.000 GB für TURN und SFU zusammen).
Dafür braucht der Worker zwei weitere Secrets: `CF_ACCOUNT_ID` (Konto-ID) und `CF_ANALYTICS_TOKEN` (API-Token mit
„Account Analytics: Read“). Fehlen sie oder antwortet die Abfrage nicht, gibt es **kein** TURN (im Zweifel aus).
Im neuen Monat geht es von selbst wieder an. Die Betreiber-Übersicht zeigt „Umweg an: … von … GB“ bzw. „Umweg aus: Grund“.
Haben alle den Raum verlassen, schließt er sich nach 2 Minuten von selbst (`LEER_MS`, lokal zum Testen z. B. `LEER_MS=3000` in `.dev.vars`).
Geht nur die Leitung, bleiben die anderen im Raum; „Für alle beenden“ schließt ihn sofort.
Während einer Besprechung öffnen sich andere Bereiche in einem neuen Tab (`src/besprechung/aktiv.ts`); dort zeigt „Besprechung läuft“ den Weg zurück.
Prüfung: `node tests/e2e/besprechungTabs.mjs`.

**Steuern von der Startseite:** Links auf der Startseite (`src/home/meetPanel.ts`) startet man eine Besprechung; sie läuft in einem eigenen
Tab (im Windows-Programm: Fenster) weiter. Die Startseite schaltet Mikro und Kamera, meldet, lässt ein und verlässt. Beide Tabs sprechen nur im selben Browser
miteinander (`src/besprechung/fern.ts`). Rechts steht ab 1700 px die Mindmap als Roadmap (`src/home/roadSide.ts`).
Prüfung: `node tests/e2e/startseiteSeiten.mjs`.

Die Adresse steht in `src/besprechung/api.ts` (`DEFAULT_API`). Lokal testen: `wrangler dev --port 8787` mit einer
Datei `.dev.vars` (`BETREIBER_CODE="testcode123"`, nur Buchstaben und Ziffern), dann `besprechung.html?server=http://127.0.0.1:8787`.
Prüfungen: `node tests/e2e/besprechungServer.mjs`, `node tests/e2e/besprechung.mjs` und am Handy mit echten
Fingertipps `node tests/e2e/besprechungHandy.mjs`.

## Mein Studium (Testfassung, nirgends verlinkt)

`studium.html` (`src/studium/`) begleitet durch Abschlussarbeit und Studium. Alles liegt in IndexedDB auf dem Gerät, ohne KI. Mit Kundenkonto und nach „Verbinden“ auch dort.

- **Alles hochladen** (`einsortieren.ts`, `leser.ts`, `pdf.ts`, `word.ts`): liest Word, PDF, Text, Bilder und RIS, erkennt mit festen Regeln, was es ist, fragt nach und zeigt
  das Ergebnis rechts als Vorschau. `ablegen()` ist eine reine Funktion, überschreibt nie Vorhandenes und lässt sich rückgängig machen.
- **Seiten** (`satz.ts`, `seiten.ts`): dieselben A4-Seiten rechts und im PDF; Word über `word.ts`. Belege stehen als `[Muster 2022, S. 31]` im Text.
- **Teilen** (`teilen.ts`, `hilfe.ts`): Teil der Arbeit über einen Live-Raum, Ende zu Ende verschlüsselt. Über den Link kommen nur Hinweise und Vorschläge an.
- **Begleiten** (`faden.ts`, `bewertung.ts`, `ki.ts`, `formulieren.ts`): roter Faden, Bewertung je Bereich, Hinweise auf KI-Merkmale und andere Wendungen, alles feste Regeln.
- **So geht’s** (`WEG`, `BEREICHE` in `texte.ts`): Anleitung in der App. Neue Bereiche dort immer mit eintragen.
- Nach außen gehen nur Suchwörter und DOIs an Crossref.
- **PC und Handy** (`konto.ts`, `abgleich.ts`): Man meldet sich mit dem Shop-Konto an und fragt Zugang als Schüler oder Student an, der Betreiber
  schaltet im Master-Konto frei. Erst „Verbinden“ lädt etwas hoch. Danach kommen Änderungen nach wenigen Sekunden auf den anderen Geräten an.
  Interviews und anderes Material bleiben auf dem Gerät, bis man sie als anonym bestätigt, Links mit ihren Schlüsseln immer.
  Verglichen wird dreifach, nichts wird überschrieben. Der Shop antwortet unter `/api/studium` (Quelltext im Shop-Projekt). Gibt es die
  Adresse nicht, läuft die App nur auf dem Gerät.

„App und Programm“ (`#geraete`) legt die Seite über den Browser als eigene App ab, am Handy und am PC. Angaben dazu in `public/studium/app.json`.

Prüfungen: `tests/studium.test.ts`, `tests/e2e/step213.mjs` (Konto, Shop nachgestellt) und `tests/e2e/step212.mjs` (mit `VITE_LIVE_URL=http://localhost:8787` und laufendem `server/live`).

## Einrichten und starten

Voraussetzung: [Node.js](https://nodejs.org/) Version 22 (enthält `npm`).

```bash
npm install        # einmalig: Abhängigkeiten installieren
npm run dev        # Entwicklungsserver starten
```

Dann die angezeigte Adresse öffnen (normalerweise <http://localhost:5173/>).


## Lokal testen

```bash
npm test             # automatische Tests der Rechenlogik (Einheiten, Maße, Erkennung, Export, Speichern)
npm run typecheck    # Typprüfung
```

Browser-Prüfungen (bedienen die echte Oberfläche in Chrome, ohne Bildschirm):

```bash
npm run dev                  # in einem zweiten Terminal laufen lassen
npm run test:e2e             # alle Browser-Prüfungen
```

Die Browser-Prüfungen brauchen ein installiertes Google Chrome (Pfad über `CHROME_PATH` änderbar,
Standard `/usr/bin/google-chrome`). Einige Prüfungen nutzen zusätzlich `pdftotext`, `pdftoppm`
(Poppler) und Python mit `pypdf`, um die exportierten PDFs **unabhängig** von der App zu kontrollieren.
Den fertigen Build kann man so prüfen:

```bash
npm run build && npm run preview     # Build unter http://localhost:4173/
APP_URL=http://localhost:4173/ npm run test:e2e
```

## Veröffentlichen

`npm run build` erzeugt den Ordner `dist/`. Er enthält nur statische Dateien und kann bei jedem
Static-Hoster liegen. Die Betreiber-Seite und die Speicherfunktion sind **nicht** enthalten.

**Variante A – GitHub Pages (empfohlen):**

1. Repository auf **öffentlich** stellen (*Settings → General → Danger Zone → Change visibility*).
   Für private Repositories ist GitHub Pages nur mit bezahltem Plan verfügbar.
2. *Settings → Pages → Build and deployment → Source: GitHub Actions*.
3. *Settings → Secrets and variables → Actions → Variables*: Variable `PAGES_ENABLED` mit Wert `true` anlegen.
4. Jeder Push auf `main` startet `.github/workflows/pages.yml`: Tests, Build und – mit Schritt 3 – Veröffentlichung.
   Ohne Schritt 3 läuft nur die Prüfung (Tests + Build).

Unter `instickt.github.io/zeichnungsseite` arbeitet niemand mehr: Jede Seite leitet auf dieselbe Seite unter `www.shop-bkb.de/cad` um
(`scripts/umzug.js`, Zwischenhalt für noch Gespeichertes in `public/umzug/`). Die Veröffentlichung dort muss trotzdem weiterlaufen, denn das
Windows-Programm holt von dort seine Updates, und die Links für Kunden von Lieferanten (`?k=`, `?f=`) bleiben ohne Shop in der Adresse.

**Variante B – andere Static-Hoster** (z. B. Netlify, Cloudflare Pages): Build-Befehl `npm run build`,
Ausgabeordner `dist`.

**Variante C – eigener Webserver:** Inhalt von `dist/` hochladen.

Die App nutzt relative Pfade und funktioniert daher auch in Unterordnern
(z. B. `https://name.github.io/zeichnungsseite/`).

> Stand: Tests und Build laufen im GitHub-Workflow erfolgreich. Die Veröffentlichung über Pages ist noch nicht ausprobiert.

## Eigenes Firmenlogo in Zeichnungen und Berichten

Die erzeugten Dateien tragen kein Wasserzeichen. Die Webseite selbst (Name „bkbCAD X“, Programm-Logo,
Shop-BKB-Logo auf der Startseite) ist fest und lässt sich von Besuchern nicht ändern.

Jeder Anwender kann aber für **seine erzeugten Dateien** ein eigenes Firmenlogo (PNG, JPG oder SVG)
hochladen und seinen Firmennamen eintragen – dort, wo die Datei entsteht:

- Zeichnung: Knopf **„Dein Logo“** im Fenster „Technische Zeichnung“ → Logo im Schriftfeld (Vorschau, PDF, SVG),
- Leitungsplanung: Kasten **„Dein Logo im Plan“** im Export-Fenster → links neben dem Schriftfeld, auf Stückliste und Montageplan oben rechts,
- Kühllast: Kasten **„Dein Logo im Bericht“** oben im Formular → oben rechts im Bericht (PDF und HTML),
- Angebot/Rechnung: wie bisher in den Firmendaten (gleiches Logo).

Logo und Name werden nur im Browser des Anwenders gespeichert (`localStorage`) und nirgends
hochgeladen. Ohne hinterlegtes Logo enthalten die Dateien gar kein Kennzeichen.

## Datenschutz: welche Daten wohin gehen

| Daten | Wo sie bleiben |
| --- | --- |
| Skizze, Geometrie, Maße, Angaben | nur im Browser (Arbeitsspeicher + `localStorage` als automatische Sicherung) |
| Projektdatei, PDF, SVG | als Download auf dem eigenen Gerät |
| Hallenpläne und Fotos der Planung | werden nur im Browser geöffnet; automatische Sicherung in der IndexedDB des Browsers, sonst nur in der heruntergeladenen `.planung.json` |
| Eigenes Firmenlogo und Firmenname | nur im Browser (`localStorage`), werden nicht hochgeladen |
| Zugriffsdaten (z. B. IP-Adresse) | sieht der Hoster beim Abruf der Seite, wie bei jeder Webseite |

Die App sendet keine Zeichnungen an Server oder KI-Dienste, setzt selbst keine Cookies (unter shop-bkb.de setzt der Anbieter Wix technisch notwendige) und lädt nichts von
fremden Servern (in den Browser-Prüfungen kontrolliert). Die automatische Sicherung im Browser lässt
sich über „Neu“ oder das Löschen der Website-Daten im Browser entfernen.

## Kosten

- **Für Nutzer:** kostenlos, kein Konto, keine Bezahlschranke.
- **Für den Betreiber:**
  - Hosting: GitHub Pages ist für öffentliche Repositories mit dem kostenlosen GitHub-Konto nutzbar
    (laut GitHub-Dokumentation; für private Repositories ist ein bezahlter Plan nötig). Netlify und
    Cloudflare Pages haben Gratis-Tarife; deren aktuelle Bedingungen bitte vor der Wahl prüfen.
  - Eigene Domain (optional): jährliche Gebühr beim Domain-Anbieter.
  - KI-Dienste: keine. Es gibt keine externe KI-Funktion und damit keine API-Kosten.

## Grenzen und offene Punkte

- Wellen: zylindrische Absätze mit Fasen/Radien, Außengewinden und zentrischen Innenbohrungen;
  keine Schnittdarstellung (Bohrungen erscheinen als verdeckte Kanten), keine Bohrerspitze, keine
  Freistiche, Hohlkehlen, Querbohrungen, Passfedernuten und Toleranzen an Wellen sind noch nicht möglich. Keine 3D-Ansicht für Wellen.
- Platten: eine Außenkontur aus Geraden plus runde Bohrungen. Bearbeitet wird
  immer die **Draufsicht**. Sobald die Dicke eingetragen ist, erzeugt das Blatt daraus
  automatisch die **Vorderansicht** (darüber) und die **Seitenansicht von links** (rechts daneben)
  nach Projektionsmethode 1, mit verdeckten Kanten als Strichlinien, sowie unten rechts eine
  kleine **3D-Ansicht**. Die 3D-Ansicht dient nur der Veranschaulichung und ist nicht bemaßt.
  Ohne Dicke gibt es keine Seitenansichten (die Dicke wird nie geschätzt). Bohrungsspitzen
  (Bohrerspitzenwinkel) werden nicht gezeichnet, weil die App keinen Winkel annimmt.
- Radien gibt es nur an Konturecken; frei gezeichnete Bögen nicht. Nuten liegen waagrecht oder senkrecht
  (schräge Nuten werden gezeichnet, ihr Winkel aber nicht bemaßt). Offene Nuten beginnen am
  umschreibenden Rechteck der Kontur. Bei Fasen und Radien beziehen sich die Längenmaße auf die
  gedachten scharfen Ecken (schmale Hilfslinien).
- Nicht unterstützt: frei wählbare Ansichten, Schnitte, freie Bögen, Kegelsenkungen,
  Passungen, Form- und Lagetoleranzen, Oberflächenangaben, Baugruppen.
- Bohrungen werden in der Draufsicht beschriftet; Tiefen, Senkungen und Gewinde stehen als
  Klartext an der Hinweislinie (z. B. „M8 Gewindetiefe 12“, „Flachsenkung Ø15 tief 9“). Diese
  Schreibweise ist an verbreitete Praxis angelehnt, aber nicht normgeprüft; ein Schnitt durch die
  Bohrung wird noch nicht erzeugt.
- **Schräge Kanten** werden gezeichnet, aber ihr Winkel lässt sich noch nicht bemaßen; die Zeichnung
  gilt dann als unvollständig.
- Bohrungslagen werden von der linken unteren Ecke des umschreibenden Rechtecks der Kontur bemaßt.
- Die Skizzenerkennung arbeitet mit festen Regeln und erkennt nur geschlossene Einzelstriche.
- Normbezug: Linienbreiten, Blattrand und Schriftfeld sind gängige Konventionen, aber nicht gegen
  die (kostenpflichtigen) Normtexte geprüft. Die geltenden Ausgaben (u. a. ISO 128-1:2020,
  ISO 129-1:2018 mit Änderung 1:2020) sollten vor einem produktiven Einsatz fachlich abgeglichen werden.
- **DXF-Export** ist nicht enthalten, weil die Kompatibilität mit CAD-Programmen hier nicht geprüft
  werden konnte.
- Touch-Bedienung wurde nur simuliert, nicht auf echten Geräten getestet.
- **Planung:** Der Export ist ein Bild in der Seite (PDF mit Rasterbild, 120–200 dpi je Format), keine
  Vektorgrafik. Höhen werden nur eingetragen, es gibt keinen Schnitt und keine 3D-Leitungsführung.
  Druckverlust, Kanal- oder Rohrdimensionierung und Kältemittelmengen werden nicht berechnet. Die
  Foto-Entzerrung gilt nur für eine ebene Fläche; Linsenverzeichnung wird nicht korrigiert.
- **KI:** Der Assistent arbeitet mit festen Regeln im Browser. Eine Anbindung an einen KI-Dienst würde
  Zeichnungsdaten an einen fremden Server senden und einen API-Schlüssel brauchen, der nicht in
  öffentlichem Browsercode stehen darf – das ist deshalb nicht eingebaut.

## Aufbau des Codes

| Datei | Aufgabe |
| --- | --- |
| `src/model.ts` | Datenmodell (Skizze, Vorschläge, Geometrie, Maß-Status) |
| `src/units.ts` | Einheiten und Eingabe-Prüfung |
| `src/viewport.ts`, `src/canvas.ts` | Ansicht, Zoom, Raster, Maus/Touch |
| `src/tools.ts`, `src/editor.ts` | Werkzeuge, Auswahl, Rückgängig |
| `src/measure.ts`, `src/panel.ts` | Maße setzen, fehlende Angaben, Seitenleiste |
| `src/recognize.ts` | lokale Skizzenerkennung |
| `src/sheet.ts`, `src/sheetSvg.ts`, `src/status.ts` | Zeichnungsblatt, Bemaßung, Status |
| `src/views.ts` | Vorder- und Seitenansicht, kleine 3D-Ansicht |
| `src/corners.ts`, `src/slot.ts`, `src/notch.ts` | Fasen/Radien, Nut, offene Nut |
| `planung.html`, `src/plan/` | Leitungsplanung (auch auf Fotos) |
| `src/branding.ts`, `src/brandingDialog.ts`, `src/exporter.ts` | eigenes Firmenlogo, PDF/SVG-Export |
| `src/cad/` | 3D-CAD: Modell (`model3d.ts`), Rechenkern (`build.ts`, `solids.ts`, `worker.ts`), Skizzen-Bedingungen (`constraints.ts`), Oberfläche (`ws3d.ts`, `bodyWin.ts`, `conUi.ts`, `treeUi.ts`) |
| `src/storage.ts` | Projektdatei und automatische Sicherung |
| `index.html`, `src/home/` | Startseite (Home) |
| `zeichnen.html` | 2D-Zeichnung und 3D-CAD |

## Lizenz

Noch nicht festgelegt (Empfehlung: AGPL-3.0, Alternative: MIT). Die mitgelieferten Pakete stehen unter
MIT, Apache-2.0 bzw. (MPL-2.0 OR Apache-2.0) und sind mit beiden Optionen vereinbar; `npm run licenses`
prüft das bei jedem Build und legt die Lizenztexte als `THIRD-PARTY-NOTICES.txt` bei.

## Was ist neu? (Startseite)

Die Startseite zeigt immer die zwei neuesten Neuheiten mit Bild, kurzem Text und Link in den
jeweiligen Bereich. Neue Einträge stehen in `src/home/news.ts` (Bild in `public/news/`).

## Übungsheft

`npm run uebungen` (etwa 1,5 Minuten) spielt die Übungen aus `scripts/uebungen/aufgaben/` im Browser durch und schreibt
`public/uebungen/bkbcadx-uebungsheft.pdf`, das Titelbild und `src/home/uebungen.json`. Text und Handgriff stehen je Schritt zusammen:
`[Knopf]` muss auf dem Bildschirm stehen, `**Wert**` wird eingetippt. Nur prüfen: `npm run uebungen -- --nur klima,decke`.
Nur das Aussehen geändert (`heft.mjs`): `npm run uebungen -- --gestaltung`. Für die Besprechung startet der Server aus
`server/besprechung` auf dem eigenen Rechner (`npx wrangler dev`).

## 3D-CAD: Körper aus Skizzen

Die Gruppe „Körper“ im Menüband legt Drehkörper, Bahnkörper (Rohr, Griff, Nut entlang einer Linie), Übergänge,
Rippen/Stege, Formschrägen, Spiegelungen und verrechnete Körper an. Jeder Befehl öffnet ein kleines Fenster mit
goldener Vorschau; benötigte Profile und Linien werden von dort aus gezeichnet und stehen als „Vorlage“ im Baum.
Ein neues Teil lässt sich auch als Drehteil beginnen (Hilfslinie in der Grundskizze = Drehachse).

- **Mehrere Körper:** „Eigener Körper“ hält ein Stück getrennt. Körper lassen sich benennen, ausblenden und verrechnen
  (vereinigen, abziehen, Schnittmenge). Der STEP-Export enthält sie einzeln mit Namen.
- **Bedingungen in Skizzen:** waagrecht, senkrecht, parallel, rechtwinklig, gleich groß, Abstand, Länge usw. Passt eine
  neue Bedingung nicht zu den vorhandenen, wird nichts geändert und der Grund genannt.
- **Baum:** Über „⋯“ bearbeiten, umbenennen, unterdrücken, verschieben und löschen. Hängen spätere Schritte daran, werden
  sie vorher aufgezählt; fehlerhafte Schritte nennen ihre Ursache.
- **Werte:** Volumen und Schwerpunkt sind berechnet, die Dichte ist eingegeben oder ein Richtwert (dann gilt die Masse als
  „geschätzt“).
- **Grenzen:** STEP-Dateien sind Volumenmodelle mit exakten Flächen, aber ohne die Schritte des anderen Programms.
  STL-Dateien sind Dreiecksnetze: Ergänzen und Abziehen geht, vorhandene Maße und Rundungen lassen sich nicht ändern.
  Formschrägen gehören vor die Verrundungen. Spiegeln einzelner Schritte gilt nicht für Radien und Fasen.

## FEM-Analyse (Reiter im 3D-CAD)

Festigkeit (auch große Verformung, Fließen, Dauerfestigkeit), Schwingung, Knicken, Wärme (auch zeitlicher Verlauf) und Leichtbau. Gerechnet
wird im Browser, nichts verlässt das Gerät. Eingaben stehen als `model3d.fem` im Projekt, Ergebnisse werden nicht gespeichert.

- `src/cad/fem/`: Eingaben und Oberfläche (`reiter.ts`), Auftrag an den Kern (`auftrag.ts`), Farben am Teil (`anzeige.ts`), Bericht (`bericht.ts`).
- `fem/kern/` (C++): Oberflächennetz, 10-Knoten-Tetraeder, Löser. Fertig gebaut in `src/cad/fem/kern/`; neu bauen nur nach Änderungen:
  `bash fem/bauen.sh nur-loeser`. Das räumliche Netz macht Netgen (LGPL 2.1, eigene Datei `netz.wasm`, siehe `fem/lizenzen/`).
- `tests/fem.test.ts` prüft den Kern gegen Aufgaben mit bekannter Lösung, `tests/e2e/step177.mjs` den Reiter im Programm.
- **Grenzen:** Werkstoffwerte sind Richtwerte. An scharfen Innenkanten gibt es keinen festen Spannungswert, das Programm sagt es dazu.
  Kontakt ohne Reibung. Kein Nachweis nach Norm.

## Leitungsplanung: Maßstab zuerst

Nach dem Hochladen eines Plans oder Fotos wird das Bild groß eingepasst, „Maßstab festlegen“ ist
sofort aktiv und links erklärt eine kleine Animation, warum der Maßstab wichtig ist. Leitungen,
Kanäle, Formteile, Geräte und Hinweise lassen sich erst nach dem Maßstab setzen (Messen geht
weiterhin, Längen bleiben dann als „unbekannt“ markiert).

## Leitungsplanung: Platzhaltergröße und „Bitte Größe anpassen“

Neu gesetzte Geräte, Kanäle, Leitungen und Formteile werden ohne eingetragene Größe mit einer
gestrichelten Platzhaltergröße in Millimetern gezeichnet (z. B. Wandgerät 900 × 250 mm, Kanal
300 mm). Sie wächst beim Zoomen maßstäblich mit. Rechts steht „Bitte Größe anpassen“, bis die echte
Größe eingetragen ist. Der Platzhalter wird nicht gespeichert und zählt nicht als Maß
(Stückliste und Angebot bleiben „Maß offen“).
