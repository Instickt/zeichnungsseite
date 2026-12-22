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

- Änderungen an der Webseite kommen erst mit einer neuen Setup-Datei ins Programm (Version in `package.json` erhöhen).
- „Zuletzt geöffnet“ auf der Startseite: Stand und Vorschaubild jedes Projekts liegen in den Benutzerdaten unter `projekte/`
  (`projekte.cjs`, Gegenstück in `src/desktop.ts` und `src/home/recentFiles.ts`). Gespeichert wird in „Dokumente\bkbCAD X“.
- Zeichnungen aus dem Browser erscheinen nicht von selbst im Programm: dort als Datei speichern, hier öffnen.
- Die Setup-Datei ist nicht signiert, Windows warnt deshalb beim ersten Start.
