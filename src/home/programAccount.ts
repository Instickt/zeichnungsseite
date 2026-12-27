/** Startseite im Windows-Programm: mit dem Shop-Konto anmelden, und wo die Daten dann liegen. Im Browser unsichtbar. */
import { programAccount } from "../shop/cart";

export function renderProgramAccount(host: HTMLElement): void {
  const account = programAccount();
  if (!account) return;
  const make = <K extends keyof HTMLElementTagNameMap>(tag: K, text = "", id = ""): HTMLElementTagNameMap[K] => { const e = document.createElement(tag); e.textContent = text; if (id) e.id = id; return e; };
  const button = (id: string, text: string, run: () => unknown, main = false) => { const b = make("button", text, id); b.type = "button"; if (main) b.className = "primary"; b.addEventListener("click", () => void run()); return b; };
  const draw = () => {
    const on = !!account.key(), words = make("div"), acts = make("div");
    acts.className = "konto-karte-acts";
    words.append(
      make("h2", on ? "Du bist mit deinem Shop-Konto angemeldet" : "Mit deinem Shop-Konto geht hier mehr", "konto-karte-title"),
      make("p", on ? "Angebote, Rechnungen, Kunden und Pläne kannst du jetzt mit „Mein Betrieb“ verbinden. Im Leitungsplan stehen deine eigenen Preise."
        : "Melde dich an: Dann gehören Angebote, Rechnungen, Kunden und Pläne aus dem Leitungsplan und aus „Mein Betrieb“ zusammen, und du siehst deine eigenen Preise schon beim Zeichnen."),
      make("p", on ? "Alles liegt auf diesem PC. In dein Konto kommt es erst, wenn du im Leitungsplan auf „Verbinden“ tippst, dann hast du es auch am Handy."
        : "Ohne Anmeldung bleibt alles wie bisher nur auf diesem PC."));
    if (on) {
      const open = make("a", "Mein Betrieb öffnen", "konto-betrieb"); open.href = "/app"; open.target = "_blank"; open.className = "konto-karte-link";
      acts.append(open, button("konto-abmelden", "Abmelden", () => account.signOut()));
    } else acts.append(button("konto-anmelden", "Anmelden", () => account.signIn(), true));
    host.replaceChildren(words, acts); host.hidden = false;
  };
  account.onChange(draw); draw();
}
