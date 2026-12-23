/**
 * „Was ist neu?“ auf der Startseite. Neueste Einträge zuerst; angezeigt werden immer die
 * zwei neuesten. Für eine neue Neuheit einfach oben einen Eintrag ergänzen (Bild in public/news/).
 */
export interface NewsItem {
  date: string; // JJJJ-MM-TT
  area: "2D-Zeichnung" | "3D-CAD" | "Baugruppen" | "Leitungsplanung" | "Kühllast" | "Mindmap & Struktur" | "Besprechung" | "Alle Bereiche";
  title: string;
  text: string;
  image: string; // relativ zur Seite
  imageAlt: string;
  href: string;
  linkText: string;
}

export const NEWS: NewsItem[] = [
  {
    date: "2026-12-23",
    area: "Leitungsplanung",
    title: "Klimaleitung zeichnen, KlimaSET bestellen",
    text: "Du zeichnest nur die Klimaleitung. Unter „Warenkorb“ wählst du dann das KlimaSET mit allem zusammen oder Kältemittelleitung, Stromkabel und Kondensatleitung einzeln, in Weiß oder Schwarz. Kabelkanal steht darunter für sich, mit eigener Summe.",
    image: "./news/klimaset.webp",
    imageAlt: "Warenkorb aus dem Leitungsplan am PC und am Handy: KlimaSET oder einzelne Leitungen mit Preisen",
    href: "./planung.html",
    linkText: "Leitungsplanung öffnen",
  },
  {
    date: "2026-12-23",
    area: "Leitungsplanung",
    title: "Dein Plan füllt den Warenkorb",
    text: "Zeichne Kältemittelleitung, Kondensat, Kabel oder Kabelkanal, und das Programm sucht die passenden Artikel aus dem Shop mit Länge und Preis. Unter „Warenkorb“ siehst du alles in einer Liste, stellst Weiß oder Schwarz ein und wählst ab, was du nicht brauchst. In den Warenkorb kommt erst etwas, wenn du darauf tippst.",
    image: "./news/warenkorb.webp",
    imageAlt: "Leitungsplan am PC mit Preis-Schild, daneben am Handy die Liste der passenden Artikel aus dem Shop",
    href: "./planung.html",
    linkText: "Leitungsplanung öffnen",
  },
  {
    date: "2026-12-22",
    area: "Leitungsplanung",
    title: "Eine Seite für deinen Kunden",
    text: "Mit „Kundenübersicht“ bekommt dein Kunde einen Link mit Plan, 3D, dem Stand der Arbeiten und offenen Punkten. Du hakst ab und tippst auf „Aktualisieren“, er sieht es unter demselben Link. Preise, Stückliste und Notizen bleiben bei dir.",
    image: "./news/kundenuebersicht.webp",
    imageAlt: "Kundenseite am PC und am Handy: offene Punkte, Stand der Arbeiten und der Plan mit Leitungen",
    href: "./planung.html",
    linkText: "Leitungsplanung öffnen",
  },
  {
    date: "2026-12-22",
    area: "Leitungsplanung",
    title: "Heizung planen, vom Raum bis zur Stückliste",
    text: "Der Bereich Heizung ist da: Räume eintragen oder mit dem Handy aufnehmen, dann zeigt dir das Programm Heizlast, passende Heizkörper, Fußbodenheizung, Wärmepumpe, Rohre und Speicher. Fehlt eine Angabe, bleibt das Ergebnis offen. Es ist eine Vorplanung mit Richtwerten und ersetzt nicht die Heizlast nach DIN EN 12831.",
    image: "./news/heizung.webp",
    imageAlt: "Heizung planen: Haus mit Wärmepumpe und acht Schritten am PC, daneben die Fußbodenheizung am Handy",
    href: "./planung.html",
    linkText: "Leitungsplanung öffnen",
  },
  {
    date: "2026-12-22",
    area: "Leitungsplanung",
    title: "Montageprotokoll mit Unterschrift",
    text: "Druckprobe, Vakuum, Füllmenge und Probelauf trägst du Schritt für Schritt ein, am Handy oder am PC. Geräte und Leitungslänge kommen aus deinem Plan. Fotos dazu, Monteur und Kunde unterschreiben auf dem Bildschirm, fertig ist das PDF.",
    image: "./news/montageprotokoll.webp",
    imageAlt: "Montageprotokoll am PC beim Schritt Druckprobe und am Handy mit beiden Unterschriften",
    href: "./planung.html",
    linkText: "Leitungsplanung öffnen",
  },
  {
    date: "2026-12-22",
    area: "Leitungsplanung",
    title: "Ist das Außengerät leise genug?",
    text: "Trage die Schallleistung aus dem Datenblatt und den Abstand zum Nachbarn ein. „Schall“ zeigt dir sofort, wie viel nachts ankommt und was erlaubt ist. Es ist eine Abschätzung nach dem Leitfaden der Länder, kein Gutachten.",
    image: "./news/schall.webp",
    imageAlt: "Fenster „Schall am Außengerät“: 40 dB(A) kommen in 5 m Abstand beim Nachbarn an",
    href: "./planung.html",
    linkText: "Leitungsplanung öffnen",
  },
  {
    date: "2026-12-22",
    area: "Leitungsplanung",
    title: "Leitungen, die wirklich verbunden sind",
    text: "Leitungen rasten jetzt an Geräten, Formteilen und anderen Leitungen ein und gehen beim Verschieben mit. „Leitungsnetz“ zeigt alle Systeme mit Fließrichtung, Abzweigen, Kreuzungen, Höhenwechseln und Durchbrüchen. T-Stücke, Bögen und Reduzierungen entstehen von selbst und stehen in der Stückliste, und mit „Steigleitung“ geht es auf einer anderen Einbauhöhe weiter.",
    image: "./news/leitungsnetz.webp",
    imageAlt: "Leitungsplan mit geöffneter Übersicht „Leitungsnetz“: ein Kältesystem leuchtet, Abzweige, Fließrichtung und Wanddurchbrüche sind eingezeichnet",
    href: "./planung.html",
    linkText: "Leitungsplan öffnen",
  },
  {
    date: "2026-12-22",
    area: "Leitungsplanung",
    title: "Klima: Größe antippen und loszeichnen",
    text: "Der Bereich Klima zeigt jetzt nur noch, was zur Klimaanlage gehört. Bei „Klimaleitung“ und „Kabelkanal“ tippst du die Größe einfach an, eigene Größen merkt sich das Programm. Doppelleitung oder Einzelleitung wählst du einmal, das bleibt dein Standard. Unter „Geräte“ gibt es sechs weitere mit Bild, zum Beispiel Kanalgerät, Deckengerät und Außengerät mit zwei Lüftern.",
    image: "./news/klima-auswahl.webp",
    imageAlt: "Auswahl „Was möchtest du zeichnen?“ mit Klimaleitung, Doppel- oder Einzelleitung und Größen in Zoll",
    href: "./planung.html",
    linkText: "Leitungsplanung öffnen",
  },
  {
    date: "2026-12-22",
    area: "Alle Bereiche",
    title: "Mit sechs Ziffern in den Raum",
    text: "Statt eines Links reicht jetzt ein Raum-Code. Im Raum auf „Code anzeigen“ tippen und die sechs Ziffern am anderen Gerät eingeben: auf der Startseite, unter „Räume“ oder direkt in „Befehl suchen“. Das geht bei Mindmap, Leitungsplan, Baugruppe und Besprechung. Der Code gilt zehn Minuten.",
    image: "./news/raum-code.webp",
    imageAlt: "Handy mit angezeigtem Raum-Code, daneben die Startseite am PC mit dem Knopf „Raum-Code eingeben“",
    href: "./index.html",
    linkText: "Zur Startseite",
  },
  {
    date: "2026-12-22",
    area: "Leitungsplanung",
    title: "Zwischendurch in 2D und 3D schauen",
    text: "Beim Messen mit der Kamera zeigt dir „2D / 3D“ den bisherigen Stand im Plan oder als 3D-Ansicht. Mit „Zurück zur Kamera“ misst du genau dort weiter. Die Kamera wartet bis zu drei Minuten und nimmt solange kein Bild auf. Danach geht es über „Weiter messen“ am selben Aufmaß weiter.",
    image: "./news/zurueck-kamera.webp",
    imageAlt: "Drei Handys: das Messen mit dem Knopf „2D / 3D“, der Plan und die 3D-Ansicht mit „Zurück zur Kamera“",
    href: "./planung.html",
    linkText: "Leitungsplanung öffnen",
  },
  {
    date: "2026-12-22",
    area: "Leitungsplanung",
    title: "Einzeln oder gemeinsam messen",
    text: "Bei „Maß nehmen mit Kamera“ wählst du jetzt gleich am Anfang: einzeln nur für dich oder gemeinsam. Bei „Gemeinsam“ wird die Oberfläche grün, ein Raum entsteht und du schickst den Link weiter. Wer ihn öffnet, sieht live in 3D zu oder arbeitet im normalen Plan mit, während du misst.",
    image: "./news/gemeinsam-messen.webp",
    imageAlt: "Drei Handys: grüne Auswahl „Gemeinsam“, das Messen mit der Kamera und die 3D-Ansicht beim Zuschauer",
    href: "./planung.html",
    linkText: "Leitungsplanung öffnen",
  },
  {
    date: "2026-12-22",
    area: "Leitungsplanung",
    title: "Raum aufnehmen und live zusehen",
    text: "Ziele mit dem Handy auf die Ecken unten und einmal auf eine Ecke oben, schon steht der ganze Raum mit Maßen im Plan. Arbeitet ihr gemeinsam, sehen die anderen am PC oder auf einem zweiten Handy in der 3D-Ansicht zu, wie Wände, Leitungen und Geräte mitwachsen. Kameramaße sind ungefähr, nachgemessene Längen tippst du einfach ein.",
    image: "./news/raum-live.webp",
    imageAlt: "Links das Handy beim Anzielen einer Raumecke, rechts der PC mit dem Raum in 3D, der gerade mitwächst",
    href: "./planung.html",
    linkText: "Leitungsplanung öffnen",
  },
  {
    date: "2026-12-22",
    area: "Leitungsplanung",
    title: "Geräte und Wände in 3D",
    text: "Außengerät, Wandgerät, Truhengerät und Deckenkassette sehen in der 3D-Ansicht jetzt aus wie echte Geräte, auch in der Ansicht für deine Kunden. Beim Maß nehmen mit Kamera entstehen die Wände von selbst: an jedem Durchbruch und um jede Ecke. Ihre Länge und Höhe dienen nur der Anschauung.",
    image: "./news/geraete-3d.webp",
    imageAlt: "3D-Ansicht: Vom Außengerät läuft eine Leitung an der Wand hoch, durch die Wand und innen um die Ecke, daneben Außengerät, Wandgerät und Deckenkassette einzeln",
    href: "./planung.html",
    linkText: "Leitungsplanung öffnen",
  },
  {
    date: "2026-12-22",
    area: "Leitungsplanung",
    title: "Maß nehmen mit Kamera",
    text: "Miss Klimaleitungen direkt mit dem Handy: am Außengerät hinstellen, bis zur Wand zielen, „Wand“ antippen und das Handy hochziehen. Eine kleine Figur macht jeden Schritt vor. Daraus entstehen Plan, 3D-Ansicht und Stückliste. Im Plan berichtigst du einzelne Maße, die anderen rechnen im Verhältnis mit, und mit „Weiter messen“ geht es zurück in die Kamera. Kameramaße sind ungefähr, wichtige Längen bitte nachmessen.",
    image: "./news/kamera-aufmass.webp",
    imageAlt: "Handyansicht am nachgestellten Haus: Eine Leitung läuft an der Wand hoch und nach rechts, die Länge steht im Bild, oben zeigt eine kleine Figur den Schritt",
    href: "./planung.html",
    linkText: "Leitungsplanung öffnen",
  },
  {
    date: "2026-12-22",
    area: "2D-Zeichnung",
    title: "Zeichnen & Ändern: Linie, Bogen, Kreis, Trimmen, Muster",
    text: "Ein neuer Reiter bringt Linie, Polylinie, Bogen, Kreis, Ellipse und Hilfslinien. Dazu kommen Trimmen, Verlängern, Teilen, Verbinden, Versetzen, Verschieben, Kopieren, Drehen, Spiegeln, Reihe und Kreismuster, alles mit Vorschau und genauen Werten im Fenster an der Arbeitsstelle. Wellen bekommen Passfedernut und Einstich, auf dem Blatt mit Schnitt A–A.",
    image: "./news/zeichnen-aendern.webp",
    imageAlt: "2D-Zeichnung einer Platte: Ein Kreismuster aus sechs Bohrungen erscheint als Vorschau, daneben das Fenster mit Anzahl und Winkel",
    href: "./zeichnen.html#2d",
    linkText: "Ausprobieren",
  },
  {
    date: "2026-12-22",
    area: "3D-CAD",
    title: "Drehkörper, Rohre, Übergänge und Rippen",
    text: "In der neuen Gruppe „Körper“ entstehen Wellen und Flansche durch Drehen, Rohre und Griffe entlang einer Linie, Übergänge von eckig auf rund, Rippen, Stege und Formschrägen. Außerdem spiegelst du Schritte oder ganze Körper, setzt Muster entlang einer Linie und verrechnest mehrere Körper miteinander. Die goldene Vorschau zeigt das Ergebnis schon beim Eintippen.",
    image: "./news/koerperarten.webp",
    imageAlt: "Vier Teile im 3D-CAD: Zylinder mit gedrehter Rille, Platte mit gebogenem Rohr, Übergang von eckig auf rund und Winkel mit Rippe",
    href: "./zeichnen.html#3d",
    linkText: "3D-CAD öffnen",
  },
  {
    date: "2026-12-22",
    area: "3D-CAD",
    title: "Skizzen mit Bedingungen, Baum mit Zusammenhängen",
    text: "Linien und Kreise in der Skizze antippen und festlegen: waagrecht, parallel, rechtwinklig, gleich groß oder mit festem Maß. Die Form bleibt dann beim Ändern erhalten. Im Konstruktionsbaum benennst du Schritte über „⋯“ um oder schaltest sie ab, und du siehst vorher, welche späteren Schritte davon abhängen.",
    image: "./news/bedingungen.webp",
    imageAlt: "Skizze auf einer Platte: Rechteck mit den Bedingungen waagrecht, parallel, rechtwinklig und den Längen 60 und 30",
    href: "./zeichnen.html#3d",
    linkText: "3D-CAD öffnen",
  },
  {
    date: "2026-12-22",
    area: "Baugruppen",
    title: "Von der Baugruppe zur Montageanleitung",
    text: "Explosionsschritte speichern, Positionsnummern zeigen und daraus eine Montageanleitung als PDF machen. Dazu Unterbaugruppen, Teile ersetzen, Abstände und Freigang prüfen und eine Stückliste mit Werkstoff und Gewicht für Excel. Beim Drehen folgt das Teil jetzt genau der Maus oder dem Finger, auch mit eingetipptem Winkel.",
    image: "./news/baugruppe-montage.webp",
    imageAlt: "Auseinandergezogene Baugruppe mit Positionsnummern und Verbindungslinien, links das Fenster mit den Schritten",
    href: "./baugruppe.html",
    linkText: "Baugruppen öffnen",
  },
  {
    date: "2026-12-22",
    area: "Baugruppen",
    title: "Baugruppen gemeinsam bearbeiten",
    text: "„Gemeinsam“ gibt es jetzt auch bei Baugruppen: Link schicken, und alle sehen Teile, Lage, Abhängigkeiten und Schrauben sofort – am PC und am Handy, mit Chat und Sprechen. Deine STEP-Dateien werden verschlüsselt an die anderen im Raum übertragen.",
    image: "./news/baugruppe-gemeinsam.webp",
    imageAlt: "Baugruppe im gemeinsamen Raum mit zwei Teilnehmern links und grün getönter Ansicht",
    href: "./baugruppe.html",
    linkText: "Baugruppen öffnen",
  },
  {
    date: "2026-12-22",
    area: "Mindmap & Struktur",
    title: "Einen Ast für Gäste freigeben",
    text: "Markiere einen Ast, drücke „Für Gast freigeben“ und schicke den Link. Der Gast sieht nur diesen Ast, legt eigene Punkte an und löscht nur seine eigenen. Sein Name steht an jedem Beitrag. Bis zu 3 Gäste kommen zusätzlich zu den Personen im Raum.",
    image: "./news/mindmap-gast.webp",
    imageAlt: "Mindmap mit dem grün markierten Ast „Farben – für Gast offen“ und einem Punkt von Gast Anna",
    href: "./struktur.html",
    linkText: "Mindmap öffnen",
  },
  {
    date: "2026-12-21",
    area: "Alle Bereiche",
    title: "Befehl suchen: alles auf einen Blick",
    text: "Ein Klick auf „Befehl suchen“ (oder Strg+Q) zeigt sofort die Befehle aller Bereiche, nicht mehr nur die vom gerade offenen. Am Handy steht die Suche im Menü ☰, mit Sprungmarken für jeden Bereich. Wählst du einen Befehl aus einem anderen Bereich, öffnet sich dieser und der Befehl startet dort gleich.",
    image: "./news/befehl-suchen.webp",
    imageAlt: "Geöffnete Befehlssuche in der 2D-Zeichnung: Befehle aus 2D, 3D-CAD, Baugruppen, Leitungsplanung, Mindmap und Kühllast in Spalten nebeneinander",
    href: "./zeichnen.html#2d",
    linkText: "Ausprobieren",
  },
  {
    date: "2026-12-21",
    area: "Besprechung",
    title: "Am Handy den Bildschirm oder ein Bild zeigen",
    text: "Kann der Browser am Handy den Bildschirm teilen, etwa auf neueren iPhones, gibt es in der Besprechung jetzt auch dort den Knopf „Bildschirm“. Android-Browser können das noch nicht. Dort zeigst du mit „Bild zeigen“ ein Bildschirmfoto oder Foto, und alle sehen es groß. Mit „Bild aus“ ist es wieder weg.",
    image: "./news/besprechung-bild-zeigen.webp",
    imageAlt: "Besprechung am Handy: in der eigenen Kachel ein gezeigtes Bildschirmfoto, unten in der Leiste der Knopf „Bild aus“",
    href: "./besprechung.html",
    linkText: "Besprechung starten",
  },
  {
    date: "2026-12-21",
    area: "Besprechung",
    title: "Handy: Kamera drehen",
    text: "In der Besprechung wechselst du am Handy mit „Drehen“ unten in der Leiste zwischen Front- und Rückkamera, zum Beispiel um den anderen etwas auf der Baustelle zu zeigen. Die Rückkamera wird dabei nicht gespiegelt. Der Knopf erscheint, sobald deine Kamera an ist.",
    image: "./news/besprechung-drehen.webp",
    imageAlt: "Besprechung am Handy mit eingeschalteter Kamera, unten in der Leiste der Knopf „Drehen“ neben „Kamera“",
    href: "./besprechung.html",
    linkText: "Besprechung starten",
  },
  {
    date: "2026-12-21",
    area: "Besprechung",
    title: "Besprechung läuft weiter, während du arbeitest",
    text: "Tippst du während einer Besprechung oben auf einen anderen Bereich, etwa die Leitungsplanung, öffnet er sich in einem neuen Tab. Die Besprechung läuft weiter. In jedem Bereich zeigt dann eine grüne Anzeige „Besprechung läuft“, und ein Tipp darauf bringt dich zurück. Am Handy steht jetzt auch das bkbCAD-X-Logo oben rechts.",
    image: "./news/besprechung-weiter.webp",
    imageAlt: "Leitungsplanung mit grünem Punkt am Reiter „Besprechung“ und unten links der Anzeige „Besprechung läuft: Montage-Runde“",
    href: "./besprechung.html",
    linkText: "Besprechung starten",
  },
  {
    date: "2026-12-21",
    area: "Leitungsplanung",
    title: "Wände, Türen und Fenster aus dem Grundriss zeichnen",
    text: "Grundriss einfügen, Maßstab festlegen und „Aus Grundriss zeichnen“ antippen: Das Programm sucht Wände, Türen und Fenster und zeigt sie zuerst gelb und schräg im Raum. Du gibst nur noch die Wandhöhe ein, die Wände wachsen dabei mit, dann übernimmst du. Falsches tippst du einfach an. Alles läuft auf deinem Gerät, der Plan wird nirgendwohin geschickt.",
    image: "./news/aus-grundriss-zeichnen.webp",
    imageAlt: "Schräge Vorschau eines Hauses mit gelben Wänden, Türen und Fenstern auf dem Grundriss, daneben das Fenster mit der Frage nach der Wandhöhe",
    href: "./planung.html",
    linkText: "Leitungsplanung öffnen",
  },
  {
    date: "2026-12-21",
    area: "Leitungsplanung",
    title: "Gemeinsam am Leitungsplan arbeiten",
    text: "Der Knopf „Gemeinsam“ ist jetzt auch in der Leitungsplanung: Büro und Baustelle zeichnen gleichzeitig am selben Plan, mit Grundriss, Chat und Sprechen. Du verschickst einen Link zum Mitarbeiten oder nur zum Ansehen. Was dazukommt, wird erst gelb gezeigt und dann übernommen oder verworfen. Alles wird vorher auf deinem Gerät verschlüsselt.",
    image: "./news/leitungsplan-gemeinsam.webp",
    imageAlt: "Leitungsplan im gemeinsamen Raum: links die Teilnehmer, in der Mitte der Grundriss mit Leitungen, daneben der Chat",
    href: "./planung.html",
    linkText: "Leitungsplanung öffnen",
  },
  {
    date: "2026-12-21",
    area: "Besprechung",
    title: "Besprechung schließt sich, wenn alle weg sind",
    text: "Haben alle die Besprechung verlassen, schließt sie sich nach 2 Minuten von selbst. Kurzes Neuladen oder ein Funkloch schadet also nicht. Für ein neues Treffen startest du einfach eine neue Besprechung. Gehst du als Leitung, fragt die Seite: „Für alle beenden“ oder „Nur ich gehe“, dann bleiben die anderen drin.",
    image: "./news/besprechung-verlassen.webp",
    imageAlt: "Besprechung mit drei Personen und dem Fenster „Besprechung verlassen?“ mit „Für alle beenden“ und „Nur ich gehe – die anderen bleiben“",
    href: "./besprechung.html",
    linkText: "Besprechung starten",
  },
  {
    date: "2026-12-21",
    area: "Besprechung",
    title: "Besprechung: Regeln im Raum ändern, Leitung am Handy",
    text: "Als Leitung änderst du die Spielregeln jetzt auch während der Besprechung, unten über „Regeln“. Mit „Leitung aufs andere Gerät“ bekommst du einen Link nur für dich, damit du die Besprechung auch am Handy mit allen Rechten leitest. Ton und Bild kommen jetzt auch im Handy-Netz an, und an jeder Person siehst du, ob die Verbindung steht.",
    image: "./news/besprechung-regeln.webp",
    imageAlt: "Besprechung mit dem Fenster „Spielregeln“: Titel, Schalter für Warteraum, Stummschaltung, Chat, Kamera und Bildschirm, darunter „Übernehmen“ und „Leitung aufs andere Gerät“",
    href: "./besprechung.html",
    linkText: "Besprechung starten",
  },
  {
    date: "2026-12-21",
    area: "Mindmap & Struktur",
    title: "Gemeinsam an einer Mindmap arbeiten",
    text: "Mit dem Knopf „Gemeinsam“ arbeitest du mit anderen gleichzeitig an derselben Mindmap, egal ob am Handy oder am PC. Du verschickst einfach einen Link, ein Konto braucht niemand. Im Raum könnt ihr chatten und sprechen, und du legst fest, wer bearbeiten oder nur ansehen darf. Der Inhalt wird vorher auf deinem Gerät verschlüsselt.",
    image: "./news/mindmap-gemeinsam.webp",
    imageAlt: "Mindmap „Umbau Kühlraum“ im gemeinsamen Raum: links die Teilnehmer, in der Mitte die Mindmap, daneben der Chat",
    href: "./struktur.html",
    linkText: "Mindmap öffnen",
  },
  {
    date: "2026-12-21",
    area: "Besprechung",
    title: "Neu: Besprechung mit bis zu 6 Personen",
    text: "Der neue grüne Bereich „Besprechung“: starten, Link verschicken, und bis zu 6 Personen sprechen, sehen sich per Kamera und chatten – ohne Konto. Du legst die Spielregeln fest, lässt Gäste aus dem Warteraum herein und bestimmst per Klick auf eine Person, wer sprechen und chatten darf, wer stumm ist und wer Sitzungsadmin wird.",
    image: "./news/besprechung.webp",
    imageAlt: "Besprechung mit vier Personen, rechts der Chat, an einer Person das Fenster mit „Darf sprechen“, „Darf chatten“ und „Zum Sitzungsadmin machen“",
    href: "./besprechung.html",
    linkText: "Besprechung starten",
  },
  {
    date: "2026-12-21",
    area: "Alle Bereiche",
    title: "Pop-up-Fenster verschieben",
    text: "Jedes Pop-up-Fenster lässt sich jetzt ein Stück zur Seite schieben, falls es gerade etwas verdeckt – mit der Maus oder am Handy mit dem Finger. Du ziehst es einfach an der Kopfzeile oder am Rand; Felder, Knöpfe und Listen im Fenster bleiben ganz normal bedienbar. Das gilt überall und für alle Fenster.",
    image: "./news/popups-verschieben.webp",
    imageAlt: "Das Pop-up-Fenster „Womit möchtest du starten?“ ist mit dem Mauszeiger nach rechts zur Seite geschoben, sodass der Bereich dahinter frei wird",
    href: "./struktur.html",
    linkText: "Ausprobieren",
  },
  {
    date: "2026-12-21",
    area: "Alle Bereiche",
    title: "Teilen mit kurzem Link und Vorschau",
    text: "„Teilen“ macht jetzt in jedem Bereich einen kurzen Link, der sich in WhatsApp und Mail ganz normal antippen lässt. Der Stand wird vorher auf deinem Gerät verschlüsselt. Wer den Link öffnet, sieht zuerst eine Vorschau und entscheidet dann: „Übernehmen“ oder „Abbrechen“ – was dazukommt, ist gelb markiert, und beim Abbrechen bleibt alles wie gehabt.",
    image: "./news/teilen-vorschau.webp",
    imageAlt: "Mindmap mit der Leiste „Vorschau – Übernehmen? Übernehmen / Verwerfen“ oben",
    href: "./struktur.html",
    linkText: "Ausprobieren",
  },
  {
    date: "2026-12-20",
    area: "Leitungsplanung",
    title: "Kurzer Link für die Kunden-3D-Ansicht",
    text: "„Für Kunden teilen“ macht jetzt einen kurzen Link, der sich in WhatsApp und Mail ganz normal antippen lässt. Der Plan wird vorher auf deinem Gerät verschlüsselt und nur verschlüsselt auf deinem eigenen Server abgelegt – der Schlüssel steht allein im Link.",
    image: "./news/kurzer-kundenlink.webp",
    imageAlt: "Fenster „3D-Ansicht für Kunden teilen“ mit kurzem Link und dem Knopf „Kurzen Link kopieren“",
    href: "./planung.html",
    linkText: "Ausprobieren",
  },
  {
    date: "2026-12-20",
    area: "Alle Bereiche",
    title: "Eigene Ansicht für Handy und Tablet",
    text: "Auf Handy und Tablet hat bkbCAD X jetzt eine eigene Bedienung für Finger: Die Werkzeuge liegen unten in einer wischbaren Leiste, Baum und Hilfe kommen per Knopf von unten (Tablet: seitlich) herein, und Zahlen oder Auswahllisten stellst du mit einem Drehrad wie beim iPhone ein – die Vorschau am Teil läuft beim Drehen mit. Zwei Finger verschieben und zoomen, in 3D dreht ein Finger.",
    image: "./news/handy-tablet.webp",
    imageAlt: "Drei Handy-Bildschirme: Startseite mit App-Symbolen, 2D-Zeichnung mit Werkzeugleiste unten und 3D-Teil mit Drehrad für die Höhe",
    href: "./zeichnen.html#3d",
    linkText: "Am Handy ausprobieren",
  },
  {
    date: "2026-12-20",
    area: "Leitungsplanung",
    title: "3D-Ansicht für Kunden, Umgebung und Zusammenführen",
    text: "In der 3D-Ansicht gibt es jetzt „Für Kunden teilen“: Der Kunde sieht nur den Plan zum Drehen, ohne Notizen, Preise oder Stückliste, und kann nichts ändern. Vorher fragt das Programm Projektname, Firma und Logo ab. Neu sind auch der Knopf „Umgebung“ (Wiese, Bäume, Himmel, Berge) und Maße an jedem Wanddurchgang: Höhe ab Boden und Abstand zur Kante. Mindmaps und Baugruppen aus einem Link lassen sich jetzt mit dem eigenen Stand zusammenführen. Die rechte Leiste klappt oben mit einem Knopf ganz ein und aus.",
    image: "./news/kunde-3d-umgebung.webp",
    imageAlt: "Kundenansicht in 3D mit Wänden auf grüner Wiese, Bäumen und dem Maß „2,42 m ab Boden · 2,00 m ab Kante“ am Wanddurchgang",
    href: "./planung.html",
    linkText: "Ausprobieren",
  },
  {
    date: "2026-12-20",
    area: "Alle Bereiche",
    title: "Teilen per Link",
    text: "Neuer Knopf „Teilen“ neben „Speichern“ in jedem Bereich: Er macht aus dem aktuellen Stand einen Link – zum Beispiel vom PC aufs Handy oder an einen Kollegen. Wer ihn öffnet, bekommt nach einer Rückfrage eine Kopie; der Link geht über keinen Server dieser Seite. Ist der Stand für einen Link zu groß (etwa mit Grundriss-Foto), geht er als Datei.",
    image: "./news/teilen-link.webp",
    imageAlt: "Fenster „Teilen“ mit Hinweisbild PC zu Handy, Erklärung und Knopf „Link kopieren“",
    href: "./struktur.html",
    linkText: "Ausprobieren",
  },
  {
    date: "2026-12-20",
    area: "Leitungsplanung",
    title: "Gebäudeelemente und 3D-Ansicht",
    text: "Mit „Gebäudeelemente“ zeichnest du Wände (Rechteck, rund oder Kontur), Türen (Standard 90 × 220 cm, Öffnungsrichtung mit der Leertaste drehbar), Fenster und Decken. Ab der zweiten Ebene leuchtet der Knopf „3D-Ansicht“ goldgelb: Dort drehst du den Plan von allen Seiten, auch von unten, und siehst, wo Leitungen durch Wände und Decken gehen.",
    image: "./news/gebaeude-3d.webp",
    imageAlt: "3D-Ansicht eines Grundrisses mit grauen Wänden, grüner Decke und den Hinweisen Wanddurchgang und Deckendurchgang",
    href: "./planung.html",
    linkText: "Ausprobieren",
  },
  {
    date: "2026-12-20",
    area: "3D-CAD",
    title: "Vorschau bei Radius, Fase und allen Werten",
    text: "Wer einen Wert eintippt, der die Form ändert – Radius oder Fase an der Kante, Bohrung, Tasche, Nut, Schale … –, sieht das Ergebnis sofort golden am Teil. Übernommen wird erst mit Enter oder OK; Esc oder Weiterklicken lässt das Teil unverändert.",
    image: "./news/vorschau-radius.webp",
    imageAlt: "Goldene Vorschau eines Quaders mit gerundeter Kante, daneben das Eingabefeld Radius 8 mm",
    href: "./zeichnen.html",
    linkText: "Ausprobieren",
  },
  {
    date: "2026-12-20",
    area: "2D-Zeichnung",
    title: "Höhe des Teils im eigenen Fenster",
    text: "Sobald die Außenkontur geschlossen ist, fragt ein kleines Fenster „Wie hoch ist das Teil?“ – bei einem angebauten Stück entsprechend dessen Höhe. Ändern geht jederzeit über das Schild „Höhe“ oben links auf der Zeichenfläche; rechts in der Leiste steht dafür kein Feld mehr.",
    image: "./news/2d-hoehe-fenster.webp",
    imageAlt: "Rechteck in der 2D-Zeichnung mit dem orangefarbenen Fenster „Wie hoch ist das Teil?“ und dem Schild Höhe oben links",
    href: "./zeichnen.html",
    linkText: "Ausprobieren",
  },
  {
    date: "2026-12-20",
    area: "3D-CAD",
    title: "„Wie hoch?“ mit Schrägvorschau und Bereiche wählen",
    text: "Nach dem Zeichnen fragt ein kleines Fenster nach Höhe und Richtung (Aufsetzen, Ausschneiden, Durch alles); die Ansicht dreht sich dabei schräg und zeigt den Körper golden, danach steht sie wieder wie vorher. Mit „Kanten übernehmen“ wird der Flächenrand Teil der Skizze: Bereich anklicken (Strg = mehrere) – z. B. die Fläche um einen Kreis oder nur den Kreis.",
    image: "./news/extrudieren-vorschau.webp",
    imageAlt: "Platte schräg von oben, goldene Vorschau: die Fläche um einen Kreis wird 5 mm ausgeschnitten, daneben das Fenster „wie hoch?“",
    href: "./zeichnen.html",
    linkText: "Ausprobieren",
  },
  {
    date: "2026-12-20",
    area: "Alle Bereiche",
    title: "Erinnerung: Stand als Datei speichern",
    text: "Der Browser sichert deine Arbeit nur auf diesem Gerät. Gibt es seit 30 Minuten Änderungen ohne gespeicherte Datei, erscheint unten ein Hinweis mit „Jetzt als Datei speichern“. Die Datei öffnest du später über „Öffnen“ und arbeitest einfach weiter – in 2D/3D, Baugruppen, Leitungsplanung, Kühllast und Mindmap. Angebote und Rechnungen haben jetzt ebenfalls „Als Datei speichern“ und „Datei öffnen“.",
    image: "./news/speichern-erinnerung.webp",
    imageAlt: "Orangefarbener Hinweis unten im Bild: Zeit zum Speichern, mit den Knöpfen Jetzt als Datei speichern und In 30 Minuten erinnern",
    href: "./zeichnen.html",
    linkText: "Ausprobieren",
  },
  {
    date: "2026-12-20",
    area: "Mindmap & Struktur",
    title: "Roadmap auf der Startseite, Aufgaben in jedem Bereich",
    text: "Themen der Mindmap mit Termin erscheinen auf der Startseite als Roadmap. Ist ein Thema mit einem Bereich verknüpft (z. B. 2D-Zeichnung), steht es dort klein unter „Befehl suchen“ – mit Termin als Zeitraum, sonst als Aufgabe. Abhaken setzt es in der Mindmap auf „erledigt“, dann verschwindet es.",
    image: "./news/mindmap-roadmap.webp",
    imageAlt: "Roadmap mit farbigen Balken und Linie für heute, darunter die kleine Liste „Punkte aus der Mindmap“ im Bereich 2D",
    href: "./struktur.html",
    linkText: "Zur Mindmap",
  },
  {
    date: "2026-12-19",
    area: "3D-CAD",
    title: "Bohrung im Winkel",
    text: "Nach dem Setzen einer Bohrung erscheint links das Fenster „Bohrung im Winkel“. Haken setzen, eine Kante oder Fläche als Bezug antippen und den Winkel eintragen – die Bohrung beginnt am gesetzten Punkt und läuft schräg ins Teil. „andere Richtung“ kippt sie zur anderen Seite.",
    image: "./news/bohrung-im-winkel.webp",
    imageAlt: "Durchsichtiges Teil mit schräg verlaufender Bohrung, links das Fenster Bohrung im Winkel mit Bezug Kante und 60 Grad",
    href: "./zeichnen.html#3d",
    linkText: "Zum 3D-CAD",
  },
  {
    date: "2026-12-19",
    area: "Leitungsplanung",
    title: "Verbinden prüft Geräte und Leitungsenden",
    text: "„Verbinden“ zeigt alle Geräte ohne Leitung rot umrandet und oben als Liste – ein Name führt direkt zum Gerät. Offene Leitungsenden blinken orange; die Kondensatpumpe braucht keine Leitung. „Geräte“ öffnet eine Übersicht aller Gerätearten zum Antippen.",
    image: "./news/verbinden.webp",
    imageAlt: "Hallenplan mit Meldung „1 Gerät ohne Leitung“, rot umrandetem Wandgerät und orange blinkendem Leitungsende",
    href: "./planung.html",
    linkText: "Zur Leitungsplanung",
  },
  {
    date: "2026-12-19",
    area: "2D-Zeichnung",
    title: "Hilfe-Bilder mit einem Schalter ausblenden",
    text: "Rechts in „Schritt für Schritt“ sitzt ein kleiner orangener Schalter „Hilfe“. Ausgeschaltet verschwinden die bewegten Bilder und Beschreibungen – auch beim Wechsel zwischen 2D, 3D, Baugruppen und Leitungsplanung. Nach dem Neuladen der Seite oder bei einem neuen Teil ist die Hilfe wieder an.",
    image: "./news/hilfe-schalter.webp",
    imageAlt: "Rechte Leiste links mit Hilfe-Bild und eingeschaltetem orangenem Schalter, rechts ausgeschaltet ohne Bilder",
    href: "./zeichnen.html",
    linkText: "Ausprobieren",
  },
  {
    date: "2026-12-19",
    area: "Baugruppen",
    title: "Teile gezielt verschieben – im Raum, auf einer Achse, zurückholen",
    text: "Verschieben ist jetzt aus, bis du es einschaltest: „Im Raum“ zieht ein Teil frei, „Auf Achse“ zeigt drei Pfeile (X rot, Y grün, Z blau), an denen du das Teil genau in eine Richtung ziehst. Nochmal klicken, Esc oder ein Klick ins Leere schaltet es wieder aus. Ist ein Teil weit weggeflogen, holt „Zurückholen“ in der Teileliste es gerade ausgerichtet zum Nullpunkt.",
    image: "./news/baugruppe-achse.webp",
    imageAlt: "Baugruppe mit einem Teil, an dem drei farbige Pfeile zum Verschieben entlang X, Y und Z zu sehen sind",
    href: "./baugruppe.html",
    linkText: "Zu den Baugruppen",
  },
  {
    date: "2026-12-16",
    area: "3D-CAD",
    title: "Muster Schritt für Schritt – mit goldener Vorschau",
    text: "Oben „Muster“ antippen: Ein Fenster an der Maus führt durch drei Schritte – Vorlage am Teil antippen, rechteckig oder rund wählen, Anzahl und Abstand eintragen. Goldene Umrisse zeigen vorher, wo die Kopien hinkommen. Jede Kopie übernimmt Gewinde, Senkung und Fase; Muster gehen jetzt auch mit Nuten, Absätzen und Einstichen.",
    image: "./news/muster-assistent.webp",
    imageAlt: "Muster-Fenster mit Anzahl und Abstand, auf dem Teil goldene Kreise als Vorschau der Kopien",
    href: "./zeichnen.html#3d",
    linkText: "Zum 3D-CAD",
  },
  {
    date: "2026-12-16",
    area: "3D-CAD",
    title: "Bohrung und Tasche direkt auf der Fläche setzen",
    text: "Fläche antippen, „Bohrung“ oder „Tasche“ wählen: Die Ansicht dreht sich auf die Fläche, die Bohrung sitzt an der angetippten Stelle und lässt sich ziehen. Die Maße zu den Kanten stehen am Teil und lassen sich dort ändern. Neu: Kegelsenkung mit Winkel, Fase, Spitzenwinkel, Gewinde mit Kernloch nach ISO und Gewindetiefe.",
    image: "./news/bohrung-auf-flaeche.webp",
    imageAlt: "Bohrung auf der Oberseite eines Teils mit Maßen 20 und 25 zu den Kanten",
    href: "./zeichnen.html#3d",
    linkText: "Zum 3D-CAD",
  },
  {
    date: "2026-12-16",
    area: "Baugruppen",
    title: "Messen in der Baugruppe",
    text: "Neuer Knopf „Messen“: Flächen, Kanten, Bohrungen oder Kreise antippen – auch über verschiedene Teile. Angezeigt werden Ø, Länge, Abstand der Flächen, Achsabstand von Bohrungen, Mittelpunkt zu Mittelpunkt und Winkel, dazu eine Maßlinie mit Wert im Bild.",
    image: "./news/baugruppe-messen.webp",
    imageAlt: "Baugruppe mit gelber Maßlinie 120 mm zwischen zwei Bohrungen der Grundplatte",
    href: "./baugruppe.html",
    linkText: "Zu den Baugruppen",
  },
  {
    date: "2026-12-16",
    area: "3D-CAD",
    title: "Fremde Dateien öffnen: STEP, STL und DXF",
    text: "Teile aus anderen CAD-Programmen weiterbearbeiten: STEP- oder STL-Datei im 3D-CAD öffnen und direkt Bohrungen, Skizzen, Radien oder Fasen ergänzen. DXF-Zeichnungen öffnen sich im 2D als bearbeitbare Platte – Konturen, Eckenradien, Bohrungen, Langlöcher und Mittellinien werden übernommen. Alles wird nur im Browser gelesen.",
    image: "./news/step-stl-dxf-oeffnen.webp",
    imageAlt: "Lagerbock aus einer STL-Datei im 3D-CAD mit nachträglich gebohrtem Loch",
    href: "./zeichnen.html#3d",
    linkText: "Zum 3D-CAD",
  },
  {
    date: "2026-12-16",
    area: "Baugruppen",
    title: "Baugruppe als PDF-Zeichnung und STL",
    text: "Der Export der Baugruppe kann jetzt mehr: eine A3-Zeichnung als PDF mit vier Ansichten, Positionsnummern, Stückliste und Schriftfeld – und eine STL-Datei aller sichtbaren Teile, z. B. für den 3D-Druck. STEP mit Farben gibt es weiterhin.",
    image: "./news/baugruppe-pdf.webp",
    imageAlt: "PDF-Zeichnung einer Baugruppe mit Isometrie, Vorder-, Drauf- und Seitenansicht und Stückliste",
    href: "./baugruppe.html",
    linkText: "Zu den Baugruppen",
  },
  {
    date: "2026-12-16",
    area: "Baugruppen",
    title: "Neuer Bereich: Baugruppen",
    text: "Gespeicherte 3D-Teile als STEP laden und zusammensetzen: zwei Elemente antippen, und es erscheinen nur die Abhängigkeiten, die passen – Fläche auf Fläche, Konzentrisch, Kante auf Kante. Das erste Teil ist fixiert, Widersprüche werden mit klarem Grund gemeldet. „Schrauben automatisch“ füllt fluchtende Bohrungen mit Schraube, Scheiben und Mutter.",
    image: "./news/baugruppen.webp",
    imageAlt: "Explosionsansicht einer Baugruppe aus Platte, Winkel und Lasche mit Schrauben, Scheiben und Muttern",
    href: "./baugruppe.html",
    linkText: "Zu den Baugruppen",
  },
  {
    date: "2026-12-16",
    area: "3D-CAD",
    title: "3D-Ansicht drehen wie in CAD-Programmen",
    text: "Mausrad gedrückt halten und ziehen dreht die Ansicht – auch mit gedrückter Strg-Taste. Die rechte Maustaste verschiebt, das Mausrad zoomt. Der Hinweis steht immer unten in der 3D-Ansicht, und „Schritt für Schritt“ steht jetzt in allen Bereichen rechts ganz oben.",
    image: "./news/3d-mausrad-drehen.webp",
    imageAlt: "3D-Ansicht mit Hinweis zur Mausbedienung am unteren Rand",
    href: "./zeichnen.html#3d",
    linkText: "Zum 3D-CAD",
  },
  {
    date: "2026-12-16",
    area: "Mindmap & Struktur",
    title: "Neuer Bereich: Mindmap & Struktur",
    text: "Ideen und Projekte ordnen – als Mindmap, Strukturplan, Roadmap oder Fischgräte. Es bleiben dieselben Themen, beim Umschalten gleiten sie an ihren neuen Platz. Tab legt ein Unterthema an, Enter ein Nachbarthema, Ziehen hängt um. Aus Aufgaben mit Termin werden in der Roadmap Balken. Export als PDF, Bild, Gliederung oder CSV.",
    image: "./news/mindmap-struktur.webp",
    imageAlt: "Fischgräte mit farbigen Gräten und Aufgaben zum Thema „Projekt Klimatisierung“",
    href: "./struktur.html",
    linkText: "Zu Mindmap & Struktur",
  },
  {
    date: "2026-12-16",
    area: "3D-CAD",
    title: "3D: Farben, Rahmenauswahl und Schritt-für-Schritt-Hilfe",
    text: "Neben dem Teil einen Rahmen aufziehen markiert das ganze Bauteil, „Farbe“ färbt es ein oder macht es durchsichtig. Eine einzelne Fläche färbst du direkt beim Antippen. Rechts erklärt „Schritt für Schritt“ mit bewegten Bildern alles von der ersten Skizze bis zum Export – auch in der 2D-Zeichnung.",
    image: "./news/3d-farbe-erklaerungen.webp",
    imageAlt: "3D-Teil mit Farbfenster unter dem Knopf „Farbe“ und markiertem Bauteil",
    href: "./zeichnen.html#3d",
    linkText: "Zum 3D-CAD",
  },
  {
    date: "2026-12-16",
    area: "Leitungsplanung",
    title: "Begleitleitungen nachträglich ergänzen",
    text: "Nach jeder Leitung fragt das Menü „Was läuft mit?“: Kabelkanal, Kondensat, Strom oder die zweite Leitung (z. B. Rücklauf). Auch später geht das: Leitung auswählen, rechts „Begleitleitungen ergänzen …“ – auf allen Ebenen des Strangs. Das Menü lässt sich mit gedrückter Maus verschieben, und ohne graue Hinweisleiste gibt es mehr Platz zum Zeichnen.",
    image: "./news/begleitleitungen-ergaenzen.webp",
    imageAlt: "Menü „Begleitleitungen ergänzen“ mit bereits vorhandenen und neu wählbaren Begleitleitungen neben einer Kältemittelleitung",
    href: "./planung.html",
    linkText: "Zur Leitungsplanung",
  },
  {
    date: "2026-12-16",
    area: "Leitungsplanung",
    title: "Ebenen: Leitungen über mehrere Einbauhöhen",
    text: "Mit „+ Ebene hinzufügen“ legst du weitere Einbauhöhen an, jede in eigener Farbe und auf Wunsch mit eigenem Grundriss. Auf der neuen Ebene leuchtet das freie Ende der Leitung darunter auf: dort weiterzeichnen, das senkrechte Stück kommt automatisch in die Stückliste. Das PDF zeigt ab zwei Ebenen vorne eine 3D-Übersicht und danach jede Ebene einzeln.",
    image: "./news/ebenen-leitungen.webp",
    imageAlt: "Leitungsplanung mit zwei Ebenen: Stapel der Ebenen neben dem Grundriss und eine aufleuchtende Leitung aus Ebene 1",
    href: "./planung.html",
    linkText: "Zur Leitungsplanung",
  },
  {
    date: "2026-12-15",
    area: "3D-CAD",
    title: "Skizze: Kanten hervorheben und daran bemaßen",
    text: "In der 3D-Skizze gibt es „Kanten hervorheben“, oben in der Leiste und an der Maus. Die Kanten des Bauteils in dieser Ebene erscheinen dann orange, bei einer Ebene im Inneren der Schnitt des Teils. Ein Element anklicken: Die Abstände zur nächsten Kante stehen daneben und lassen sich per Doppelklick ändern.",
    image: "./news/kanten-hervorheben.webp",
    imageAlt: "Skizze auf einer Platte mit orange hervorgehobenen Außenkanten und Abständen eines Rechtecks zu den Kanten",
    href: "./zeichnen.html#3d",
    linkText: "Zum 3D-CAD",
  },
  {
    date: "2026-12-15",
    area: "3D-CAD",
    title: "Ebenen: im Teil skizzieren, Hohlräume ausschneiden",
    text: "Eine Fläche antippen und „Ebene erstellen von Fläche“ wählen, dann den Abstand eintragen: minus geht ins Teil hinein, plus vom Teil weg. Bei runden Flächen gibt es „Ebene durch Achse“ mit frei wählbarem Winkel. Auf der Ebene wird skizziert; das Teil ist dabei dort aufgeschnitten, so entstehen Hohlräume im Inneren oder zusätzliche Körper.",
    image: "./news/ebene-hohlraum.webp",
    imageAlt: "Quader, an einer Ebene 5 mm unter der Oberseite aufgeschnitten, mit Rechteck 20 × 10 für einen Hohlraum",
    href: "./zeichnen.html#3d",
    linkText: "Zum 3D-CAD",
  },
  {
    date: "2026-12-15",
    area: "3D-CAD",
    title: "Befehle direkt an der angetippten Fläche",
    text: "Wer im 3D eine Fläche antippt, bekommt die passenden Befehle gleich neben der Maus: bei ebenen Flächen „Skizze erstellen“ und „Bohrung“, bei runden Flächen „Gewinde“. „Gewinde“ gibt es außerdem oben im Menü; der Knopf leuchtet, sobald eine runde Fläche gewählt ist.",
    image: "./news/flaeche-popup.webp",
    imageAlt: "Zylinder mit Auswahlfenster „Gewinde (außen Ø20)“ neben der Maus",
    href: "./zeichnen.html#3d",
    linkText: "Zum 3D-CAD",
  },
  {
    date: "2026-12-15",
    area: "3D-CAD",
    title: "Gewinde auf runden Flächen",
    text: "Eine runde Fläche antippen, zum Beispiel einen Wellenabsatz oder eine Bohrung, dann auf „Gewinde“ klicken. Passt der Durchmesser zu einem ISO-Regelgewinde, wird es vorgeschlagen (Ø8 → M8, Bohrung Ø6,8 → M8). Wählbar sind die ganze Fläche oder eine Länge ab einem Ende. Das Gewinde erscheint sofort als Bild auf der Fläche.",
    image: "./news/gewinde.webp",
    imageAlt: "Welle mit Außengewinde M20",
    href: "./zeichnen.html#3d",
    linkText: "Zum 3D-CAD",
  },
  {
    date: "2026-12-15",
    area: "3D-CAD",
    title: "Text im 3D: graviert oder erhaben",
    text: "In der 3D-Skizze gibt es jetzt „Text“. Text und Schrifthöhe eintragen, auf die Fläche klicken, fertig. Mit „Ausschneiden“ wird er eingraviert, mit „Aufsetzen“ steht er erhaben. Die Schrift liegt bei der Anwendung, es geht nichts ins Internet.",
    image: "./news/text-3d.webp",
    imageAlt: "Platte mit erhabenem Text „Ölwanne Ø8“",
    href: "./zeichnen.html#3d",
    linkText: "Zum 3D-CAD",
  },
  {
    date: "2026-12-15",
    area: "2D-Zeichnung",
    title: "Vieleck: Sechskant, Fünfeck, Achteck …",
    text: "Neues Werkzeug „Vieleck“: Eckenzahl wählen, Mitte anklicken und aufziehen. Seitenlänge und Schlüsselweite stehen dabei am Vieleck, ein Klick bestätigt. Oder die Schlüsselweite eintragen, zum Beispiel 13 für einen Sechskant. In der 3D-Skizze geht das genauso, danach einfach extrudieren.",
    image: "./news/vieleck.webp",
    imageAlt: "Sechseck beim Aufziehen mit Seitenlänge und Schlüsselweite, daneben als 3D-Körper",
    href: "./zeichnen.html#2d",
    linkText: "Zur 2D-Zeichnung",
  },
  {
    date: "2026-12-15",
    area: "2D-Zeichnung",
    title: "Text auf der Zeichnung mit Schriftart und Stil",
    text: "In der Leiste „Ergänzen“ gibt es jetzt „Text“. Damit setzt du freie Hinweise auf das Blatt, in Helvetica, Times oder Courier, in Schrifthöhen nach ISO 3098. Fett, kursiv, unterstrichen und durchgestrichen sind möglich. Ein Doppelklick ändert den Text, und er steht auch im PDF und SVG.",
    image: "./news/text-blatt.webp",
    imageAlt: "Textfenster mit Schriftart, Größe und Stilknöpfen über dem Zeichnungsblatt",
    href: "./zeichnen.html#2d",
    linkText: "Zur 2D-Zeichnung",
  },
  {
    date: "2026-12-15",
    area: "3D-CAD",
    title: "Radius oder Fase aus zwei Linien",
    text: "Zwei Linien anklicken, die sich in einer Ecke treffen, zum Beispiel links und unten beim Rechteck. Oben leuchten dann „Radius“ und „Fase“ auf. Maß eintragen, fertig. Im 3D wird das Teil gleich mit dieser Kante extrudiert, in 2D steht sie auf der Zeichnung.",
    image: "./news/ecke-radius-fase.webp",
    imageAlt: "3D-Teil mit verrundeter und gefaster Ecke",
    href: "./zeichnen.html#3d",
    linkText: "Zum 3D-CAD",
  },
  {
    date: "2026-12-15",
    area: "2D-Zeichnung",
    title: "Konturen mit Länge und Winkel zeichnen",
    text: "Beim Zeichnen einer Kontur trägst du für den nächsten Eckpunkt einfach Länge und Winkel ein (0° = nach rechts, 90° = nach oben). Der aktuelle Winkel steht dabei am Mauszeiger. Das geht in der 2D-Zeichnung und in der 3D-Skizze.",
    image: "./news/kontur-winkel.webp",
    imageAlt: "Kontur mit schräger Kante, gezeichnet über Länge und Winkel",
    href: "./zeichnen.html#2d",
    linkText: "Zur 2D-Zeichnung",
  },
  {
    date: "2026-12-15",
    area: "Leitungsplanung",
    title: "Mehr Platz zum Zeichnen, schnell zurück zum ganzen Plan",
    text: "Plus, Minus, Einpassen, Raster, Einrasten und Winkelfang hängen jetzt als schmale Lasche direkt unter dem Menüband. Die Zeichenfläche bleibt frei. Ein Doppelklick mit dem Mausrad zeigt jederzeit wieder den ganzen Plan, auch mitten im Zeichnen.",
    image: "./news/ansicht-lasche.webp",
    imageAlt: "Leitungsplanung mit der Ansichtsleiste als Lasche unter dem Menüband",
    href: "./planung.html",
    linkText: "Zur Leitungsplanung",
  },
  {
    date: "2026-12-15",
    area: "Leitungsplanung",
    title: "Teile wachsen beim Zoomen richtig mit",
    text: "Ein neu gesetztes Gerät, ein Kanal, eine Leitung oder ein Formteil bekommt zuerst eine gestrichelte Platzhaltergröße in echten Millimetern und wächst beim Zoomen im Verhältnis mit. Rechts erscheint so lange „Bitte Größe anpassen“, bis du die echte Größe einträgst.",
    image: "./news/groesse-anpassen.webp",
    imageAlt: "Gerät mit gestrichelter Platzhaltergröße und Hinweis „Bitte die Größe des Geräts anpassen“",
    href: "./planung.html",
    linkText: "Zur Leitungsplanung",
  },
  {
    date: "2026-12-15",
    area: "Leitungsplanung",
    title: "Erst der Maßstab, dann wird gezeichnet",
    text: "Nach dem Hochladen eines Plans oder Grundrisses wird das Bild groß eingepasst und „Maßstab festlegen“ ist sofort aktiv. Links erklärt eine kleine Animation, warum das wichtig ist. So stimmen Leitungslängen, Gerätegrößen und Stückliste von Anfang an.",
    image: "./news/massstab-zuerst.webp",
    imageAlt: "Leitungsplanung mit Erklärung „Zuerst den Maßstab festlegen“ links neben dem Plan",
    href: "./planung.html",
    linkText: "Zur Leitungsplanung",
  },
  {
    date: "2026-12-15",
    area: "2D-Zeichnung",
    title: "Zeichnung übernimmt alle gezeichneten Maße",
    text: "Was du zeichnest, steht sofort bemaßt auf dem Zeichnungsblatt. Noch nicht bestätigte Werte sind mit „≈“ markiert. Über die Leiste „Ergänzen“ setzt du zusätzlich Maße, Durchmesser, Mittellinien und Hinweispfeile.",
    image: "./news/zeichnung-masse.webp",
    imageAlt: "Zeichnungsblatt mit Kontur, Bohrung und Maßen mit ≈-Zeichen",
    href: "./zeichnen.html#2d",
    linkText: "Zur 2D-Zeichnung",
  },
];

/**
 * „Letzter Hotfix“ auf der Startseite (Wunsch des Betreibers): kurz und knapp die letzte Nachbesserung.
 * Bei einem neuen Hotfix diesen Eintrag ersetzen.
 */
export interface HotfixItem { date: string; area: NewsItem["area"]; title: string; points: string[]; href: string; linkText: string }
export const HOTFIX: HotfixItem = {
  date: "2026-12-23",
  area: "Leitungsplanung",
  title: "Mehr Platz für deinen Plan, und du siehst, was noch fehlt",
  points: [
    "Fehlende Angaben sind golden hinterlegt, bis du etwas einträgst; ein kleiner Pfeil zeigt, wohin du scrollen musst",
    "Der Warenkorb-Knopf ist klein, erscheint erst mit passenden Artikeln und sucht sich selbst eine freie Stelle",
    "In der 3D-Ansicht verdecken keine durchsichtigen Ebenen mehr deine Leitungen und Geräte",
    "Ebenen und Maße liegen in 3D als kleine Laschen am Rand: antippen oder aufschieben",
  ],
  href: "./planung.html",
  linkText: "Ausprobieren",
};

export function renderHotfix(host: HTMLElement, it: HotfixItem = HOTFIX): void {
  const head = document.createElement("div");
  head.className = "hotfix-head";
  const badge = document.createElement("span");
  badge.className = "hotfix-badge";
  badge.textContent = "Letzter Hotfix";
  const meta = document.createElement("span");
  meta.className = "hotfix-meta";
  meta.textContent = `${it.area} · ${formatNewsDate(it.date)}`;
  const h = document.createElement("h2");
  h.id = "hotfix-title";
  h.textContent = it.title;
  head.append(badge, meta);
  const ul = document.createElement("ul");
  ul.className = "hotfix-points";
  for (const t of it.points) { const li = document.createElement("li"); li.textContent = t; ul.append(li); }
  const a = document.createElement("a");
  a.className = "hotfix-go";
  a.href = it.href;
  a.textContent = `${it.linkText} →`;
  host.replaceChildren(head, h, ul, a);
}

/** Die zwei neuesten Einträge (nach Datum, bei Gleichstand Reihenfolge der Liste). */
export function latestNews(items: NewsItem[] = NEWS, n = 2): NewsItem[] {
  return items.map((it, i) => ({ it, i })).sort((a, b) => b.it.date.localeCompare(a.it.date) || a.i - b.i).slice(0, n).map((x) => x.it);
}

export function formatNewsDate(iso: string): string {
  const [y, m, d] = iso.split("-");
  return `${d}.${m}.${y}`;
}

export function renderNews(host: HTMLElement, items = latestNews()): void {
  host.replaceChildren(...items.map((it, i) => {
    const a = document.createElement("a");
    a.className = "news-card";
    a.href = it.href;
    const img = document.createElement("img");
    img.src = it.image; img.alt = it.imageAlt; img.loading = "lazy"; img.width = 320; img.height = 180;
    const body = document.createElement("div");
    body.className = "news-body";
    const meta = document.createElement("p");
    meta.className = "news-meta";
    meta.textContent = `${it.area} · ${formatNewsDate(it.date)}`;
    const h = document.createElement("h3");
    h.textContent = it.title;
    const p = document.createElement("p");
    p.className = "news-text";
    p.textContent = it.text;
    const go = document.createElement("span");
    go.className = "news-go";
    go.textContent = `${it.linkText} →`;
    body.append(meta, h, p, go);
    const pic = document.createElement("div");
    pic.className = "news-img";
    if (i === 0) { const flag = document.createElement("span"); flag.className = "news-flag"; flag.textContent = "Neuestes"; pic.append(flag); }
    pic.append(img);
    a.append(pic, body);
    return a;
  }));
}
