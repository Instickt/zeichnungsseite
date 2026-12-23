/** „Anonyme Zählung“ in der Fußzeile: erklärt in einem kleinen Fenster, was gezählt wird. */
export const COUNT_INFO: [string, string][] = [
  ["Was gezählt wird", "Wie oft die Seiten geöffnet werden und wie viele Fenster gerade gleichzeitig offen sind."],
  ["Wie das geht", "Jedes geöffnete Fenster erzeugt eine Zufallsnummer. Sie liegt nur im Arbeitsspeicher und verfällt beim Schließen. Zusammen mit dem Bereich, zum Beispiel „Leitungsplan“, geht sie an unseren Server bei Cloudflare."],
  ["Was nicht passiert", "Für die Zählung setzen wir keine Cookies, und auf deinem Gerät wird dafür nichts gespeichert. Namen, Zeichnungen und andere Inhalte werden dafür nicht übertragen. Deine IP-Adresse ist für die Verbindung technisch nötig, für die Zählung speichern wir sie nicht."],
  ["Was bleibt", "Nur Tageszahlen, höchstens für die letzten 60 Tage, an denen gezählt wurde."],
  ["Nicht mitzählen", "Schalte in deinem Browser „Nicht verfolgen“ (Do Not Track) oder Global Privacy Control ein. Dann wirst du nicht gezählt."],
];

function open(): void {
  if (document.getElementById("count-info")) return;
  const el = <K extends keyof HTMLElementTagNameMap>(t: K, text = ""): HTMLElementTagNameMap[K] => { const e = document.createElement(t); e.textContent = text; return e; };
  const dlg = el("dialog"), title = el("h2", "Anonyme Zählung"), close = el("button", "Verstanden"), more = el("p", "Alles Weitere steht in der "), a = el("a", "Datenschutzerklärung von Shop-BKB.de");
  dlg.id = "count-info"; dlg.className = "small-dialog count-info"; dlg.setAttribute("aria-label", "Anonyme Zählung");
  title.tabIndex = -1; title.autofocus = true;
  close.type = "button"; close.className = "primary"; close.id = "count-info-close";
  a.href = "https://www.shop-bkb.de/datenschutz"; a.target = "_blank"; a.rel = "noopener"; more.append(a, ".");
  dlg.append(title, ...COUNT_INFO.flatMap(([t, x]) => [el("h3", t), el("p", x)]), more, close);
  close.addEventListener("click", () => dlg.close());
  dlg.addEventListener("close", () => dlg.remove());
  document.body.append(dlg);
  dlg.showModal();
}

export function initCountInfo(): void {
  document.addEventListener("click", (e) => {
    if (!(e.target as Element | null)?.closest?.("[data-count-info]")) return;
    e.preventDefault(); open();
  });
}
