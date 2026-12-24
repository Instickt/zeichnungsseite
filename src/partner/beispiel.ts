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
