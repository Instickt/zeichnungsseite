// Alte Adresse (GitHub Pages): Besucher kommen immer auf dieselbe Seite unter www.shop-bkb.de/cad (Wunsch des Betreibers, 27.12.2026).
// vite.config.ts setzt das beim Bauen als Erstes in den <head> jeder Seite. Es bleibt nur hier, wer
//  - das Windows-Programm benutzt: Es zeigt seine eigenen Seiten unter dieser Adresse und holt hier seine Updates,
//  - über den Link eines Lieferanten kommt (?k= / ?f=): Dessen Kunden sollen den Shop nicht in der Adresse sehen,
//  - hier noch etwas Gespeichertes hat und es öffnen will (public/umzug/index.html).
(function () {
  try {
    if (location.hostname !== "instickt.github.io" || window.bkbDesktop || /Electron\//.test(navigator.userAgent)) return;
    var page = /\/zeichnungsseite\/([\w-]+\.html)?$/.exec(location.pathname);
    if (!page || /[?&][kf]=/.test(location.search)) return;
    var moved = false, kept = false;
    try {
      if (sessionStorage.getItem("bkbcadx.partner.code") || sessionStorage.getItem("bkb-hier")) return;
      moved = localStorage.getItem("bkb-umgezogen") === "1"; kept = localStorage.length > 0;
    } catch (e) { moved = true; /* ohne Speicher liegt hier auch nichts */ }
    var to = (page[1] || "index.html") + location.search + location.hash;
    document.documentElement.style.visibility = "hidden";
    var shop = function () { location.replace("https://www.shop-bkb.de/cad/" + to); };
    var look = function () { location.replace("/zeichnungsseite/umzug/#" + to); };
    if (moved) shop();
    else if (kept) look();
    else if (!window.indexedDB || !indexedDB.databases) shop();
    else { setTimeout(shop, 1500); indexedDB.databases().then(function (l) { if (l.length) look(); else shop(); }, shop); }
  } catch (e) { document.documentElement.style.visibility = ""; }
})();
