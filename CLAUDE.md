# Arbeitsregeln für dieses Projekt

## „Was ist neu?“ auf der Startseite (Wunsch des Betreibers, immer einhalten)

- Jede neu hinzugekommene Funktion wird **automatisch und ohne Nachfrage** als Eintrag oben in
  `NEWS` in `src/home/news.ts` ergänzt: Datum, Bereich, kurzer Titel, 2–3 Sätze Erklärung, ein
  kleines echtes Bild (Bildschirmfoto bzw. Grafik, ca. 640 px breit, `.webp` in `public/news/`) und
  ein Link in den passenden Bereich.
- Die Startseite zeigt immer die zwei neuesten Einträge. Ein Eintrag bleibt, bis etwas Neues
  hinzukommt.
- Wird eine Änderung zurückgenommen („ein Schritt zurück“), wird ihr Eintrag **kommentarlos
  gelöscht** (samt Bild). Kein Hinweis auf die Rücknahme; der vorherige Eintrag rückt nach.
- Reine Fehlerbehebungen ohne neue Funktion bekommen keinen Eintrag.
- **Funktionen und Informationen für den Betreiber (Aufsicht, Übersicht, Sperren, Einrichtung) kommen
  niemals in „Was ist neu?“ oder in den Hotfix-Kasten**, auch nicht nebenbei im Text oder Bild.

## Übungsheft (Wunsch des Betreibers, 23.12.2026 – immer einhalten)

- Auf der Startseite liegt das Übungsheft als PDF (`public/uebungen/`). Es bleibt nie stehen: Neue Funktionen kommen als
  Schritt in eine passende Übung oder als neue Übung dazu (`scripts/uebungen/aufgaben/`), geänderte Knöpfe werden angepasst.
- `npm run uebungen` spielt alle Übungen im echten Programm durch, macht die Bilder neu und schreibt die PDF. Der Lauf bricht ab,
  wenn ein Knopf anders heißt oder ein Ergebnis nicht mehr stimmt, und nennt Neuheiten, die noch in keiner Übung vorkommen.
- Die PDF wird beim regelmäßigen Durchgang durchs CAD-Programm neu erstellt, nicht bei jeder kleinen Änderung.
- Danach erneuert der Lauf auch die Schulungsunterlagen, die Lieferanten in ihrem Aussehen herunterladen (`npm run schulung`, Schritte in
  `scripts/schulung/aufgaben.mjs`, Ausgabe `public/schulung/`). Neue Funktionen der Kundenansicht kommen dort als Schritt dazu.
- Nichts für den Betreiber und keine gesperrten Bereiche („Coming Soon“) als Übung. Kein eigener Eintrag in „Was ist neu?“ für
  neue Fassungen vom Heft.

## Handy und Tablet (Wunsch des Betreibers, 20.12.2026 – ersetzt „Nur Desktop“, immer einhalten)

- Es gibt zwei Ansichten, die **immer gemeinsam** gepflegt werden: Desktop und die Touch-Ansicht für Handy und Tablet
  (beides die gleiche Ansicht). Jede Änderung wird in beiden geprüft – ohne Nachfrage.
- Touch-Ansicht = `html.m` (wird im `<head>` gesetzt bei Breite ≤ 900 px oder Finger-Bedienung bis 1400 px;
  `?mobil` / `?desktop` erzwingen sie zum Testen). Code und Gestaltung in `src/mobile/` (`shell.ts`, `wheel.ts`, `mobile.css`).
- Aufbau: Kopfleiste (Menü ☰ mit Bereichen, Suche und Rechtlichem; Titel; Rückgängig/Wiederholen;
  Baum; ?/Infos), unten das Werkzeug-Dock (Menüband als wischbare Leiste, Gruppen als Sprungmarken, Register per
  Drehrad), Baum und rechte Leiste als Leisten von unten (ab 760 px Breite seitlich als Karte).
- Auswahllisten und Zahlenfelder öffnen auf Touch-Geräten das Drehrad (mit Vorschau beim Drehen, „Fertig“ übernimmt,
  „Eintippen“ für Formeln). Neue Felder brauchen dafür nur `inputmode="decimal"` bzw. ein `<select>`.
- Kleine Fenster an der Arbeitsstelle erscheinen auf dem Handy unten über dem Dock. Neue Befehle im Menüband landen
  automatisch im Dock. Ziele für Finger mindestens 44 px.
- Kein Umschalten zwischen den Ansichten (Wunsch des Betreibers, 20.12.2026): Handy/Tablet bekommt immer die Touch-Ansicht,
  der PC immer die Desktop-Ansicht. `?mobil` / `?desktop` nur zum Testen.
- Rückgängig/Wiederholen stehen in der Touch-Ansicht oben und ganz vorn in der unteren Leiste (Gruppe „Rückgängig“).

## Hinweisbild bei jedem Befehl (Wunsch des Betreibers, 16.12.2026 – immer einhalten)

- Jeder Knopf oben im Menüband (z. B. Muster, Nut, Bohrung, Tasche …) zeigt beim Anklicken rechts in der Leiste
  „Schritt für Schritt“ ein bewegtes Hinweisbild (eigene SVG-Animation, GIF-artig) mit kurzer Beschreibung, wie man
  damit vorgeht. Neue Befehle bekommen das immer gleich mit – ohne Nachfrage.

## Rechte Leiste nur noch für Hilfe (Wunsch des Betreibers, 20.12.2026 – für alle künftigen Themen)

- Neue Eingaben (Maße, Höhe, Optionen …) kommen nicht mehr rechts in die Leiste, sondern in ein kleines Fenster an
  der Stelle, wo man gerade arbeitet (wie „Wie hoch?“ oder das Muster-Fenster).
- Rechts steht künftig nur noch Hilfe („Schritt für Schritt“, Hinweisbilder), ein- und ausklappbar.

## Vorschau am 3D-Teil (Grundeinstellung, Wunsch des Betreibers, 20.12.2026 – immer einhalten)

- Alles, was die Form des 3D-Teils verändert (Höhe/Extrudieren, Radius, Fase, Bohrung, Tasche, Nut, Schale, Muster …),
  zeigt beim Eintippen sofort eine Vorschau am Teil. Übernommen wird erst beim Bestätigen (Enter / Knopf).
- Neue Befehle bekommen die Vorschau immer gleich mit – ohne Nachfrage.

## Pop-ups verschiebbar (Wunsch des Betreibers, 21.12.2026 – immer einhalten)

- Geändert am 23.12.2026: Pop-ups stehen fest. Mit dem Finger verschiebt man sie nur am Griff-Symbol über dem Fenster,
  mit der Maus auch an der Kopfzeile. Wischen im Fenster darf es nie bewegen (`src/dragPopups.ts`). Neue Fenster bekommen
  den Griff automatisch, wenn sie ein `<dialog>` sind, `role="dialog"` haben oder `data-drag-popup` tragen.
  Neue Seiten binden `dragPopups` ein.
- Prüfen mit `tests/e2e/step107.mjs` (echte Finger-Gesten, nicht nachgemachte Ereignisse).

## Online-Farbe: leicht grün (Wunsch des Betreibers, 21.12.2026 – immer einhalten)

- Grün ist die Farbe für „gemeinsam/online“. Sobald man in einem gemeinsamen Raum ist (`body.live-on`), ist die Arbeitsfläche
  leicht grünlich, in jedem Bereich gleich (`radial-gradient(circle at 50% 45%, #1d2b24 0%, #17211c 70%)`), am PC und am Handy.
  Ausnahme: Ist man selbst als Betreiber (Aufsicht) im Raum, ist die Fläche leicht rötlich (`body.live-operator`).
- Neue Bereiche, die gemeinsames Arbeiten bekommen (z. B. Baugruppen), bekommen das immer gleich mit – ohne Nachfrage.

## Nach einer Veröffentlichung lädt sich die Seite selbst neu (Wunsch des Betreibers, 27.12.2026 – immer einhalten)

- Fehlt nach einem Update ein Programmteil, kommt keine rote Fehlermeldung: Die Seite sichert sich, lädt sich einmal neu und macht weiter
  (`scripts/frisch.js`, beim Bauen im `<head>` jeder Seite). Es darf nichts verloren gehen: Jeder Bereich sichert vorher mit `onSave` aus `src/fresh.ts`,
  neue Bereiche ebenso. Prüfen mit `npm run build && node tests/e2e/frisch.mjs`.

## Windows-Programm immer mit pflegen (Wunsch des Betreibers, 23.12.2026 – immer einhalten)

- Alles Neue aus dem Browser kommt auch ins Windows-Programm (`desktop/`), ohne Nachfrage. Das geht von selbst: Das Programm
  lädt jede Veröffentlichung der Webseite als Update. Dafür muss jede Änderung auch dort laufen.
- Neue Seiten brauchen im `<head>` denselben Umschalter wie `index.html`; Dateinamen in `public/` ohne Umlaute. Sonst bricht
  `npm run build` ab. Testseiten in Ordnern `…-test/` kommen nicht ins Programm.
- Updates werden im Programm angezeigt und dort installiert („Update verfügbar“, Wunsch des Betreibers, 23.12.2026). Auch das Programm
  selbst (`desktop/programm/`) kommt so an; nur `desktop/start.cjs` und Electron brauchen eine neue Setup-Datei.
- `window.prompt()` gibt es im Programm nicht, eigene Fenster nehmen. Neue Bereiche mit „Öffnen“ und „Speichern“ nutzen
  `setupShare` und werden in `src/desktop.ts` und `src/home/recentFiles.ts` eingetragen, damit sie unter „Zuletzt geöffnet“ stehen.
- Der Ablauf „Im Windows-Programm prüfen“ läuft bei jedem Pull Request und muss grün sein.
- Die Startanimation (`desktop/programm/ladebild.html`) bleibt immer und läuft ganz durch, mindestens 4,9 Sekunden (`SHORTEST` in `main.cjs`), auch wenn das Programm
  schneller bereit ist (Wunsch des Betreibers, 25.12.2026). Hier wird nie Zeit gespart.
- Das Programm ist öffentlich (Freigabe des Betreibers, 25.12.2026): Heruntergeladen wird nur unter www.shop-bkb.de/programme, dort stehen Version,
  Prüfsumme und Hinweise. Die Startseite verlinkt dorthin (`#programme`), im Programm selbst nur auf „Mein Betrieb“. Setup-Dateien nie ins Repository.
- Im Programm werden keine Besuche gezählt (`mayCount` in `src/live/visits.ts`), so steht es in der Datenschutzerklärung.
- Einmal im Monat nachsehen, ob es eine neue Electron-Fassung mit Sicherheitskorrekturen gibt, dann neue Setup-Datei bauen. Electron 45 wird
  nur bis 27.4.2027 gepflegt.

## Leitungsplan und „Mein Betrieb“ gehören zusammen (Wunsch des Betreibers, 27.12.2026 – immer einhalten)

- Angebote, Rechnungen, Kunden, Pläne und eigene Preise sind mit Anmeldung in beiden dieselben, im Browser im Shop und im Windows-Programm.
  Was in einem dazukommt, muss im anderen auch zu sehen sein. Hochgeladen wird erst nach „Verbinden“, vorher bleibt alles auf dem Gerät.
- Eigene Artikel und Stundensätze (`src/plan/ownPrices.ts`): Fehlt ein Preis, steht dort „noch kein Preis eingetragen“, und das Fenster sagt, dass er
  als fester Preis gespeichert wird und wo man ihn ändert. Ein anderer Preis in einem einzelnen Papier ändert den festen Preis nie von selbst.
- Bausätze und Favoriten (`src/plan/kits.ts`, Wunsch des Betreibers, 27.12.2026): Ein Tipp holt alle Zeilen ins Papier, dort sind sie frei, der
  Bausatz bleibt. Gleiche Namen und gleicher Ablauf wie in „Mein Betrieb“. Prüfen mit `tests/e2e/step211.mjs`.
- Prüfen mit `tests/e2e/step210.mjs` (gebaute Fassung, `APP_URL`) und `desktop/test-konto.mjs`.

## „Mein Studium“ als eigenes Programm (Wunsch des Betreibers, 27.12.2026)

- Die Studien-App (`studium.html`) gibt es auch als eigenes Windows-Programm, das sich selbst aktualisiert und zeigt, was neu ist. Jede neue Funktion
  darin kommt als kurzer Satz oben in `src/studium/neues.ts`. Prüfen mit `desktop/test-studium.mjs`.
- Im Shop keine Werbung dafür: nur wer als Schüler oder Student freigeschaltet ist, sieht App und Programm in seinem Konto.
