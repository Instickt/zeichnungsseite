// Neue Fassung veröffentlicht, während die Seite noch offen ist: Teile, die erst später geladen werden, gibt es dann nicht mehr.
// Statt einer Fehlermeldung sichert sich die Seite, lädt sich einmal neu und macht weiter (Wunsch des Betreibers, 27.12.2026).
// Die Programmteile liegen hier unter assets/, im Shop unter /_astro/cad/.
// vite.config.ts setzt das beim Bauen in den <head> jeder Seite, vor die Fehleranzeige. Im Windows-Programm liegt alles auf dem PC.
//  - Neu geladen wird nur, wenn online wirklich eine andere Fassung liegt, und nur, wenn der Bereich gesichert hat ("bkb:sichern").
//  - Lehnt der Server schon beim Start eine Datei ab, versucht die Seite es bis zu dreimal von selbst noch einmal (again).
//    Läuft das Programm trotzdem schon (es fehlt nur Gestaltung) und wird benutzt, entscheidet der Nutzer. Gesichert wird immer vorher.
//  - Im gemeinsamen Raum, in einer Besprechung und beim Lieferanten entscheidet der Nutzer selbst, wann.
(function () {
  if (window.bkbDesktop) return;
  var GO = "bkb-frisch", LAST = "bkb-frisch-zuletzt", AGAIN = 120000;
  var MISSING = /dynamically imported module|importing a module script|module script failed|preload css/i;
  var ASK = /\/(besprechung|lieferant|lieferanten-angebot)\.html$/;
  var checking = null, updating = false, waiting = false, typed = null, field = null, bar = null;

  var entry = function (doc) { var s = doc.querySelector('script[type="module"][src]'); return s ? s.getAttribute("src").split("/").pop() : ""; };
  /** Welche Fassung liegt online? "" = nicht erreichbar oder dieselbe */
  function newer() {
    return checking || (checking = fetch(location.pathname + "?stand=" + Date.now(), { cache: "no-store" })
      .then(function (r) { return r.ok ? r.text() : ""; })
      .then(function (t) { var n = t ? entry(new DOMParser().parseFromString(t, "text/html")) : ""; return n && n !== entry(document) ? n : ""; })
      .catch(function () { return ""; })
      .then(function (n) { checking = null; return n; }));
  }
  var style = function (e, css) { e.style.cssText = css; return e; };
  var make = function (tag, text) { var e = document.createElement(tag); if (text) e.textContent = text; return e; };
  function show(id, title, text, button, act) {
    if (bar) bar.remove();
    bar = style(make("div"), "position:fixed;left:50%;bottom:max(20px,env(safe-area-inset-bottom));transform:translateX(-50%);z-index:2147483000;box-sizing:border-box;width:max-content;max-width:min(92vw,30rem);display:flex;gap:14px;align-items:center;background:#1f252c;color:#fff;border:1px solid #4a90d9;padding:12px 16px;border-radius:14px;font:15px/1.4 Inter,system-ui,sans-serif;box-shadow:0 14px 40px rgba(0,0,0,.45)");
    bar.id = id; bar.setAttribute("role", "status");
    var words = make("div"); words.append(style(make("b", title), "display:block"), make("span", text)); bar.append(words);
    if (button) { var b = style(make("button", button), "flex:none;min-height:44px;padding:0 16px;border:0;border-radius:9px;background:#2f6fb0;color:#fff;font:inherit;font-weight:700;cursor:pointer"); b.type = "button"; b.onclick = act || function () { void update(true); }; bar.append(b); }
    // Über einem offenen Fenster sichtbar bleiben: Dort liegt alles außerhalb dahinter
    var open = document.querySelectorAll("dialog[open]"); (open[open.length - 1] || document.body).append(bar);
  }
  var target = "";
  /** Alles sichern, dann einmal neu laden. Klappt das Sichern nicht, bleibt die Seite stehen. */
  function save() {
    var jobs = [];
    try { window.dispatchEvent(new CustomEvent("bkb:sichern", { detail: { jobs: jobs } })); } catch (e) { jobs.push(Promise.reject(e)); }
    return Promise.all(jobs);
  }
  function update(now) {
    if (updating) return; updating = true; waiting = false;
    show("frisch-laedt", "Wird kurz aktualisiert …", "Deine Arbeit wird gesichert. Gleich geht es weiter.");
    return save().then(function () {
      var tab = document.querySelector('[data-ribbon][aria-selected="true"]');
      try { sessionStorage.setItem(GO, JSON.stringify({ to: target, tab: tab ? tab.dataset.ribbon : "" })); sessionStorage.setItem(LAST, String(Date.now())); }
      catch (e) { if (!now) throw e; }
      setTimeout(function () { location.reload(); }, 700);
    }).catch(function () {
      updating = false;
      show("frisch-stop", "Es gibt eine neue Fassung vom Programm.", "Speichere deine Arbeit bitte zuerst als Datei und lade die Seite danach neu.");
    });
  }
  /** Hat jemand in einem offenen Fenster schon etwas eingetippt, oder steht er noch in einem Feld? Dann erst weiter, wenn das fertig ist. */
  var busy = function () { return (!!typed && typed.isConnected && typed.open) || (!!field && field.isConnected && document.activeElement === field); };
  /** true: Eine neue Fassung ist da, die Seite kümmert sich darum. false: echter Fehler */
  function look() {
    if (updating || waiting) return Promise.resolve(true);
    return newer().then(function (n) {
      if (updating || waiting) return true;
      if (!n) return false;
      var last = 0; try { last = Number(sessionStorage.getItem(LAST)) || 0; } catch (e) { /* ohne Speicher fragt update() */ }
      if (Date.now() - last < AGAIN) return false; // gerade erst neu geladen und immer noch der alte Stand: nicht im Kreis laden
      target = n;
      var ask = ASK.test(location.pathname) || document.body.matches(".live-on, .share-previewing");
      if (!ask && !busy()) { void update(); return true; }
      waiting = true;
      show("frisch-da", "Es gibt eine neue Fassung vom Programm.", ask ? "Aktualisiere, sobald es dir gerade passt." : "Sie wird geladen, sobald du mit deiner Eingabe fertig bist.", "Jetzt aktualisieren");
      if (!ask) var timer = setInterval(function () { if (!waiting) clearInterval(timer); else if (!busy()) { clearInterval(timer); void update(); } }, 400);
      return true;
    });
  }
  window.bkbFrisch = look;

  document.addEventListener("input", function (e) { var t = e.target, d = t && t.closest && t.closest("dialog"); if (d) typed = d; else field = t; }, true);
  document.addEventListener("change", function (e) { if (e.target === field) setTimeout(function () { field = null; }); }, true); // übernommen
  // Der Hinweis lag im Fenster, das gerade zugeht: auf der Seite weiter zeigen
  document.addEventListener("close", function (e) { if (bar && e.target.contains(bar)) document.body.append(bar); }, true);
  window.addEventListener("vite:preloadError", function () { void look(); });
  // Schon beim Start fehlt eine Datei, meist weil der Server kurz zu viele Abrufe ablehnt: nach einer Pause von selbst neu laden,
  // höchstens dreimal, danach entscheidet der Nutzer.
  var TRY = "bkb-nochmal", PAUSE = [2000, 5000, 10000], failed = false, missing = false, begun = false, dead = false, used = false;
  ["pointerdown", "keydown"].forEach(function (n) { window.addEventListener(n, function (e) { if (!bar || !bar.contains(e.target)) used = true; }, true); });
  /** Das Programm läuft schon und jemand arbeitet damit oder ist mit anderen verbunden: nicht von selbst neu laden. */
  var working = function () { return !dead && (used || busy() || ASK.test(location.pathname) || document.body.matches(".live-on, .share-previewing")); };
  function again() {
    if (failed) return; failed = true;
    var n = PAUSE.length; try { n = Number(sessionStorage.getItem(TRY)) || 0; sessionStorage.setItem(TRY, String(n + 1)); } catch (e) { /* ohne Speicher gleich fragen, sonst lädt es im Kreis */ }
    var load = function () {
      return save().then(function () { location.reload(); }, function () { show("frisch-stop", "Das Programm wurde nicht ganz geladen.", "Speichere deine Arbeit bitte zuerst als Datei und lade die Seite danach neu."); });
    };
    var ask = function (title, text) { show("frisch-haengt", title, text, "Neu laden", function () { try { sessionStorage.removeItem(TRY); } catch (e) { /* egal */ } void load(); }); };
    var half = function () { ask("Die Darstellung wurde nicht ganz geladen.", "Lade neu, sobald es dir passt. Deine Arbeit wird vorher gesichert."); };
    var go = function () {
      if (working()) { half(); return; }
      if (n >= PAUSE.length) { ask("Das Programm konnte nicht ganz geladen werden.", "Prüfe deine Internetverbindung und versuche es noch einmal."); return; }
      show("frisch-nochmal", "Das Programm startet gleich.", "Die Verbindung hat kurz gehakt. Es geht von selbst weiter.");
      setTimeout(function () { if (working()) half(); else void load(); }, PAUSE[n]);
    };
    if (document.body) go(); else document.addEventListener("DOMContentLoaded", go);
  }
  /** Programmdatei oder Gestaltung, die schon in der Seite steht. Vorgeladene Teile holt der Browser sonst selbst noch einmal. */
  var needed = function (t) { return !begun && t && (t.tagName === "SCRIPT" || (t.tagName === "LINK" && t.rel === "stylesheet")); };
  /** Fehlt eine Datei, erst nachsehen. Nur wenn es keine neue Fassung gibt, kommt die gewohnte Fehleranzeige. */
  function first(e, text) {
    var start = needed(e.target); if (start) { missing = true; if (e.target.tagName === "SCRIPT") dead = true; }
    e.stopImmediatePropagation(); if (e.preventDefault) e.preventDefault();
    void look().then(function (ok) { if (ok) return; if (start) { again(); return; } var x = new ErrorEvent("error", { message: text }); x.bkbChecked = true; window.dispatchEvent(x); });
  }
  window.addEventListener("error", function (e) {
    if (e.bkbChecked) return;
    var t = e.target, src = t && t !== window ? t.src || t.href : "";
    if (src && typeof src === "string" && src.indexOf(location.origin) === 0 && /\/(assets|_astro\/cad)\//.test(src)) first(e, "Datei konnte nicht geladen werden: " + src);
    else if (MISSING.test(e.message || "")) first(e, e.message);
  }, true);
  window.addEventListener("unhandledrejection", function (e) { var m = String((e.reason && e.reason.message) || e.reason); if (MISSING.test(m)) first(e, m); });

  // Nach dem Neuladen: derselbe Reiter wie vorher und ein kurzer Hinweis
  window.addEventListener("load", function () {
    begun = true; if (!missing) try { sessionStorage.removeItem(TRY); } catch (e) { /* egal */ }
    var was = null; try { was = JSON.parse(sessionStorage.getItem(GO) || "null"); sessionStorage.removeItem(GO); } catch (e) { /* ohne Speicher kein Hinweis */ }
    if (!was || was.to !== entry(document)) return;
    setTimeout(function () {
      var tab = was.tab && document.querySelector('[data-ribbon="' + was.tab + '"]');
      if (tab && !tab.hidden && tab.getAttribute("aria-selected") !== "true") tab.click();
      show("frisch-fertig", "Das Programm ist jetzt aktuell.", "Deine Arbeit ist noch da. Mach einfach weiter.");
      var mine = bar; setTimeout(function () { mine.remove(); }, 6000);
    }, 600);
  });
})();
