/** Zeile unter dem Kopf von „Angebot / Rechnung“ und EÜR: Verbindung zur Betriebs-App. Wer nicht angemeldet ist, sieht, was die Anmeldung bringt. */
import { rights } from "./appRights";
import { appHere, maySignIn } from "./appLink";
import type { AppSync } from "./appSync";
import { programAccount } from "../shop/cart";

export function appBar(id: string, app: AppSync): { el: HTMLElement; draw: () => void } {
  const el = document.createElement("div"), text = document.createElement("span"), act = document.createElement("button"), link = document.createElement("a");
  el.id = id; el.className = "sl-app"; el.setAttribute("role", "status"); act.type = "button"; act.id = `${id}-act`;
  link.href = "/app#rechnungen"; link.target = "_blank"; link.textContent = "Betriebs-App öffnen";
  let mode: "connect" | "retry" | "off" | "signin" = "connect", left = false;
  const program = programAccount();
  const signIn = async () => { if (program) { await program.signIn(); draw(); } else window.open("/app#rechnungen", "_blank"); };
  act.addEventListener("click", () => { if (mode === "signin") { void signIn(); return; } left = mode === "off"; if (mode === "connect") void app.connect(); else if (mode === "retry") void app.sync(); else app.disconnect(); });
  const draw = () => {
    const s = app.state(), n = app.note();
    const out = s === "keine" && maySignIn(), closed = s === "keine" && !!program && appHere() && n === "gesperrt";
    el.hidden = s === "keine" && !out && !closed; act.hidden = s === "laeuft" || closed; link.hidden = !app.connected() && s !== "abgemeldet" && !closed; act.className = s === "bereit" || out ? "primary" : "";
    const show = (t: string, m: typeof mode, label: string) => { text.textContent = t; mode = m; act.textContent = label; };
    if (out) show(`Melde dich mit deinem Shop-Konto an: Dann siehst du deine Angebote, Rechnungen, Kunden und Pläne hier und in „Mein Betrieb“. Ohne Anmeldung bleibt alles nur auf diesem ${program ? "PC" : "Gerät"}.`, "signin", "Anmelden");
    else if (closed) show("Du bist angemeldet. „Mein Betrieb“ ist für dein Konto noch nicht freigeschaltet, deshalb bleibt alles nur auf diesem PC.", "retry", "");
    else if (s === "bereit") show(left ? "Getrennt. Ab jetzt wird nur noch auf diesem Gerät gespeichert. Was schon in deinem Konto liegt, bleibt dort." : n ? "Hier war zuletzt ein anderes Konto verbunden. Beim Verbinden kommen die Angebote, Rechnungen und EÜR von diesem Gerät in dein Konto." : rights() ? "Mit deinem Team verbinden? Was du hier schreibst, liegt dann im Konto von deinem Betrieb. Auch Angebote und Rechnungen, die schon auf diesem Gerät liegen, kommen dorthin." : "Angebote, Rechnungen und EÜR auch in deiner Betriebs-App sehen? Sie werden dann in deinem Konto bei Shop-BKB gespeichert.", "connect", "Verbinden");
    else if (s === "laeuft" || s === "wartet") show("Wird in deiner Betriebs-App gespeichert …", "off", "Trennen");
    else if (s === "gespeichert") show(program ? `Auf diesem PC und in deinem Konto gespeichert, ${n} Uhr` : `In deiner Betriebs-App gespeichert, ${n} Uhr`, "off", "Trennen");
    else if (s === "abgemeldet") show("Du bist nicht mehr angemeldet. Änderungen bleiben auf diesem Gerät, bis du dich in der Betriebs-App wieder anmeldest.", "retry", "Noch einmal versuchen");
    else if (s === "fehler") show(n || "In der Betriebs-App noch nicht gespeichert. Auf diesem Gerät ist alles da.", "retry", "Noch einmal versuchen");
    act.title = mode === "off" ? "Künftig nur noch auf diesem Gerät speichern. Was im Konto liegt, bleibt dort." : "";
  };
  el.append(text, act, link); app.onChange(draw); draw();
  document.addEventListener("visibilitychange", draw); // im anderen Fenster an- oder abgemeldet
  return { el, draw };
}
