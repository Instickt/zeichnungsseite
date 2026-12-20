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

## Nur Desktop (Wunsch des Betreibers, 15.12.2026)

- Es wird nur noch die Desktop-Ansicht gepflegt. Alle Seiten haben `<meta name="viewport" content="width=1400" />`,
  damit Handy und Tablet die Desktop-Ansicht (verkleinert) zeigen. Keine eigenen Handy-Layouts mehr bauen oder testen.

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
