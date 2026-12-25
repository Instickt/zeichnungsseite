/** Zeile unter dem Kopf von „Angebot / Rechnung“ und EÜR: Verbindung zur Betriebs-App. Ohne Anmeldung im Shop ist sie nicht da. */
import { rights } from "./appRights";
import type { AppSync } from "./appSync";

export function appBar(id: string, app: AppSync): { el: HTMLElement; draw: () => void } {
  const el = document.createElement("div"), text = document.createElement("span"), act = document.createElement("button"), link = document.createElement("a");
  el.id = id; el.className = "sl-app"; el.setAttribute("role", "status"); act.type = "button"; act.id = `${id}-act`;
  link.href = "/app#rechnungen"; link.target = "_blank"; link.textContent = "Betriebs-App öffnen";
  let mode: "connect" | "retry" | "off" = "connect", left = false;
  act.addEventListener("click", () => { left = mode === "off"; if (mode === "connect") void app.connect(); else if (mode === "retry") void app.sync(); else app.disconnect(); });
  const draw = () => {
    const s = app.state(), n = app.note();
    el.hidden = s === "keine"; act.hidden = s === "laeuft"; link.hidden = !app.connected() && s !== "abgemeldet"; act.className = s === "bereit" ? "primary" : "";
    const show = (t: string, m: typeof mode, label: string) => { text.textContent = t; mode = m; act.textContent = label; };
    if (s === "bereit") show(left ? "Getrennt. Ab jetzt wird nur noch auf diesem Gerät gespeichert. Was schon in deinem Konto liegt, bleibt dort." : n ? "Hier war zuletzt ein anderes Konto verbunden. Beim Verbinden kommen die Angebote, Rechnungen und EÜR von diesem Gerät in dein Konto." : rights() ? "Mit deinem Team verbinden? Was du hier schreibst, liegt dann im Konto von deinem Betrieb. Auch Angebote und Rechnungen, die schon auf diesem Gerät liegen, kommen dorthin." : "Angebote, Rechnungen und EÜR auch in deiner Betriebs-App sehen? Sie werden dann in deinem Konto bei Shop-BKB gespeichert.", "connect", "Verbinden");
    else if (s === "laeuft" || s === "wartet") show("Wird in deiner Betriebs-App gespeichert …", "off", "Trennen");
    else if (s === "gespeichert") show(`In deiner Betriebs-App gespeichert, ${n} Uhr`, "off", "Trennen");
    else if (s === "abgemeldet") show("Du bist nicht mehr angemeldet. Änderungen bleiben auf diesem Gerät, bis du dich in der Betriebs-App wieder anmeldest.", "retry", "Noch einmal versuchen");
    else if (s === "fehler") show(n || "In der Betriebs-App noch nicht gespeichert. Auf diesem Gerät ist alles da.", "retry", "Noch einmal versuchen");
    act.title = mode === "off" ? "Künftig nur noch auf diesem Gerät speichern. Was im Konto liegt, bleibt dort." : "";
  };
  el.append(text, act, link); app.onChange(draw); draw();
  return { el, draw };
}
