# bkbCAD X als Windows-Programm

Hülle (Electron) um die fertige Webseite. Die Seiten liegen im Programm und laufen ohne Internet; nur gemeinsame
Räume, Besprechungen und Kurzlinks brauchen eine Verbindung. Das Programm liefert seine Seiten unter der
Online-Adresse aus, deshalb gehen Einladungslinks auch auf dem Handy und im Browser auf.

| Befehl (in `desktop/`) | Zweck |
| --- | --- |
| `npm install` | einmalig, auch im Hauptordner |
| `npm start` | Webseite bauen und Programm starten |
| `npm run setup` | Setup-Datei nach `release/` bauen (Windows) |
| `npm run setup:linux` | dasselbe unter Linux, ohne Wine |
| `npm test` | Programm prüfen, Einzelheiten in `test.mjs` |

- **Aufbau:** `start.cjs` ist der feste Kern der Setup-Datei. Das eigentliche Programm (Fenster, Menü, Ladebild, Updates) liegt in
  `programm/` und wird mit der Webseite veröffentlicht. Nach Änderungen dort `npm run web`, sonst startet der alte Stand.
- **Updates:** Beim Start und jede Stunde vergleicht sich das Programm mit `programm.json` auf der Webseite, lädt geänderte
  Dateien und zeigt in jedem Bereich „Update verfügbar“ mit „Jetzt installieren“ (`programm/aktualisieren.cjs`,
  `programm/preload.cjs`, Prüfung: `test-update.mjs`). Ohne Klick gilt der neue Stand beim nächsten Start.
- Was ein Update bringt, kommt von selbst aus `src/home/news.ts` („Was ist neu?“ und Hotfix-Kasten): vorher in „Update verfügbar“,
  danach auf der Startseite unter „Letztes Update“ (`src/home/lastUpdate.ts`).
- Startet ein neuer Stand nicht, nimmt `start.cjs` den vorigen und sperrt den fehlerhaften.
- `npm run build` bricht ab, wenn etwas nicht ins Programm passt, und jeder Pull Request an der Webseite wird im Programm
  geprüft (`.github/workflows/programm.yml`).
- Eine neue Setup-Datei ist nur für `start.cjs` oder ein neues Electron nötig (Version in `package.json` erhöhen). Brauchen Seiten
  oder Programm davon etwas Neues, `NEEDS` in `scripts/programm-liste.mjs` und `LEVEL` in `start.cjs` erhöhen.
- **„Mein Studium“** ist ein zweites, eigenes Programm: `studium/` (Setup) und `programm/studium.cjs`. Kern, Updates, Konto und Anzeige sind
  dieselben. Seine Seiten und Updates stehen in `studium/programm.json` auf der Webseite, das sind nur `studium.html` und was sie lädt.
  Die Rechtschreibprüfung ist aus, bis man zustimmt: Electron holt das Wörterbuch bei Google (`programm/rechtschreibung.cjs`, gilt auch für bkbCAD X).
  Was ein Update bringt, steht in `src/studium/neues.ts`. Setup-Datei: `npm run setup:studium`, Prüfung: `test-studium.mjs`.
- „Zuletzt geöffnet“ auf der Startseite: Stand und Vorschaubild jedes Projekts liegen in den Benutzerdaten unter `projekte/`
  (`programm/projekte.cjs`, Gegenstück in `src/desktop.ts` und `src/home/recentFiles.ts`). Gespeichert wird in „Dokumente\bkbCAD X“.
- Zeichnungen aus dem Browser erscheinen nicht von selbst im Programm: dort als Datei speichern, hier öffnen.
- Die Setup-Datei ist nicht signiert, Windows warnt deshalb beim ersten Start.
- Öffentlich gibt es sie als ZIP unter www.shop-bkb.de/programme. Bei einer neuen Datei dort Version, Datum, Größe und Prüfsumme mit ändern.
- **Shop-Konto:** `programm/konto.cjs` meldet sich im eigenen Fenster beim Shop an (getrennter Speicher `persist:shop`), erneuert die Anmeldung
  und reicht nur die Wege `/api/app`, `/api/app-mappe` und `/api/zugang` weiter. Die Seiten sehen nie die Anmeldung selbst, nur ein Kennzeichen
  davon (`bkbDesktop.account`). Links auf `/app` öffnen „Mein Betrieb“ im Programm, Links mit `?browser` den Browser. Prüfung: `test-konto.mjs`
  mit nachgestelltem Shop.
