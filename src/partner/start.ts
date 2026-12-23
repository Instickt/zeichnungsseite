/** Eine Seite, zwei Ansichten: das Konto des Lieferanten und, nur mit ?betreiber, die Verwaltung aller Lieferanten */
if (new URLSearchParams(location.search).has("betreiber")) void import("./operator"); else void import("./portal");
