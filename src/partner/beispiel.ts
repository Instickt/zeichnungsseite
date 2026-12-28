/** Beispiel zum Ausprobieren auf der Angebotsseite: ein erfundener Lieferant, alles läuft nur in diesem Browser und nichts wird verschickt. */
import { EXAMPLE, sample, setActive, type Article, type Supplier } from "./config";
import { accountKey, keepView, setAccountKey } from "./remote";

export function example(): Supplier {
  const s = sample(), A = (no: string, name: string, use: string, size: string, group: string, cent: number, pack = "Stück", per = 1): Article => ({ no, name, group, use, size, pack, per, show: true, cent });
  s.articles.push(
    A("40-0400-01", "Bodenkonsole 400 mm mit Dämpfer", "boden", "", "Halterungen", 3690, "Paar"), A("40-0600-02", "Wandkonsole 600 mm, verzinkt", "wand", "", "Halterungen", 3890, "Paar"),
    A("60-0035-01", "Außengerät 3,5 kW", "g-aussengeraet", "800 × 300 mm", "Klimageräte", 89000), A("60-0070-01", "Außengerät 7,0 kW", "g-aussengeraet", "920 × 350 mm", "Klimageräte", 149000),
    A("61-0020-01", "Wandgerät 2,0 kW", "g-wandgeraet", "780 × 210 mm", "Klimageräte", 32000), A("61-0035-01", "Wandgerät 3,5 kW", "g-wandgeraet", "890 × 230 mm", "Klimageräte", 39000), A("62-0035-01", "Deckenkassette 3,5 kW", "g-kassette", "570 × 570 mm", "Klimageräte", 69000),
  );
  // für die Konfiguratoren
  for (const [l, c] of [[800, 8900], [1000, 9900], [1200, 10900], [1500, 12900]]) for (const t of [400, 500]) s.articles.push(A(`70-${l}-${t}`, `Lagerregal ${l} × ${t} × 1800 mm, 4 Böden`, "k-regal", `${l} × ${t} × 1800 mm`, "Regale", c + (t - 400) * 12), A(`71-${l}-${t}`, `Zusätzlicher Boden ${l} × ${t} mm`, "k-boden", `${l} × ${t} mm`, "Regale", Math.round(c / 6)));
  for (const [kg, c] of [[40, 1890], [60, 2690], [90, 3990], [140, 6490], [220, 9900]]) s.articles.push(A(`80-${String(kg).padStart(4, "0")}`, `Türscharnier bis ${kg} kg`, "k-scharnier", `${kg} kg`, "Scharniere", c, "Paar"));
  s.articles.push(A("90-0200-50", "PVC-Streifen 200 × 2 mm, klar", "k-streifen", "200 × 2 mm", "Streifenvorhang", 11900, "Rolle 50 m", 50), A("90-0300-50", "PVC-Streifen 300 × 3 mm, klar", "k-streifen", "300 × 3 mm", "Streifenvorhang", 24900, "Rolle 50 m", 50), A("91-0002-00", "Einhängeschiene Edelstahl", "k-schiene", "", "Streifenvorhang", 3290, "Stange 2 m", 2), A("91-0003-00", "Laufschiene für Streifenvorhang, verzinkt", "k-lauf", "", "Streifenvorhang", 4590, "Stange 3 m", 3), A("92-2500-25", "Pendeltor bis 2500 × 2500 mm, verzinkt", "k-tor", "2500 × 2500 mm", "Pendeltore", 189000));
  s.rights.features.push("preise");
  s.clients = [{ code: EXAMPLE, name: "Kältebau Beispiel", customerNo: "55012", email: "", blocked: false }];
  return s;
}
/** öffnet die Kundenansicht mit einem fertigen Beispielplan; „back“ ist die Seite, zu der der Knopf oben zurückführt */
export function openExample(back: string): void {
  const s = example(), key = accountKey();
  sessionStorage.clear(); setAccountKey(key); keepView(EXAMPLE, s); setActive(EXAMPLE);
  sessionStorage.setItem("px.vorschau", "plan"); sessionStorage.setItem("px.zurueck", back);
  location.href = `./planung.html?k=${EXAMPLE}`;
}
