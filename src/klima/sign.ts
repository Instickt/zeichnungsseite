/** Unterschreiben mit Finger, Stift oder Maus. Ergebnis ist ein kleines Bild, das nur im Projekt liegt. */
import { h } from "./dom";

export function askSignature(o: { title: string; name: string; text: string }): Promise<{ name: string; image: string } | null> {
  return new Promise((done) => {
    const dlg = h("dialog", { class: "small-dialog kp-sign", id: "kp-sign", "aria-label": o.title });
    const name = h("input", { type: "text", id: "kp-sign-name", autocomplete: "off", placeholder: "Vor- und Nachname" }), err = h("small", { class: "kp-err", role: "alert", id: "kp-sign-err" });
    name.value = o.name;
    const cv = h("canvas", { id: "kp-sign-pad", class: "kp-pad", "aria-label": "Feld zum Unterschreiben" }), hint = h("span", { class: "kp-pad-hint", text: "Hier unterschreiben" });
    const ok = h("button", { type: "button", class: "primary", id: "kp-sign-ok", text: "Übernehmen" }), again = h("button", { type: "button", id: "kp-sign-clear", text: "Nochmal" }), no = h("button", { type: "button", id: "kp-sign-no", text: "Abbrechen" });
    dlg.append(h("h3", { text: o.title }), h("p", { text: o.text }), h("label", { class: "kp-field", for: "kp-sign-name" }, h("span", { text: "Name" }), name), h("div", { class: "kp-padbox" }, cv, hint), err, h("div", { class: "kp-row" }, ok, again, no));
    document.body.append(dlg); dlg.showModal();
    const r = cv.getBoundingClientRect(), k = 2, ctx = cv.getContext("2d")!;
    cv.width = Math.round(r.width * k); cv.height = Math.round(r.height * k);
    ctx.lineWidth = 2.6 * k; ctx.lineCap = ctx.lineJoin = "round"; ctx.strokeStyle = "#10151b";
    let box: [number, number, number, number] | null = null, last: { x: number; y: number } | null = null, way = 0;
    const at = (e: PointerEvent) => { const q = cv.getBoundingClientRect(); return { x: ((e.clientX - q.left) / q.width) * cv.width, y: ((e.clientY - q.top) / q.height) * cv.height }; };
    const to = (p: { x: number; y: number }) => {
      ctx.beginPath(); ctx.moveTo(last!.x, last!.y); ctx.lineTo(p.x, p.y); ctx.stroke();
      way += Math.hypot(p.x - last!.x, p.y - last!.y); last = p;
      box = box ? [Math.min(box[0], p.x), Math.min(box[1], p.y), Math.max(box[2], p.x), Math.max(box[3], p.y)] : [p.x, p.y, p.x, p.y];
    };
    cv.addEventListener("pointerdown", (e) => { e.preventDefault(); e.stopPropagation(); cv.setPointerCapture(e.pointerId); hint.hidden = true; err.textContent = ""; last = at(e); to(last); });
    cv.addEventListener("pointermove", (e) => { if (last) for (const x of e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e]) to(at(x)); });
    for (const t of ["pointerup", "pointercancel"]) cv.addEventListener(t, () => { last = null; });
    again.addEventListener("click", () => { ctx.clearRect(0, 0, cv.width, cv.height); box = null; way = 0; hint.hidden = false; err.textContent = ""; });
    const end = (v: { name: string; image: string } | null) => { dlg.close(); dlg.remove(); done(v); };
    no.addEventListener("click", () => end(null)); dlg.addEventListener("cancel", (e) => { e.preventDefault(); end(null); });
    ok.addEventListener("click", () => {
      if (!name.value.trim()) { err.textContent = "Bitte den Namen eintragen."; name.focus(); return; }
      if (!box || way < 60) { err.textContent = "Bitte im Feld unterschreiben."; return; }
      const m = 12, x = Math.max(0, box[0] - m), y = Math.max(0, box[1] - m), w = Math.min(cv.width, box[2] + m) - x, ht = Math.min(cv.height, box[3] + m) - y, c = document.createElement("canvas"), f = Math.min(1, 700 / w);
      c.width = Math.max(1, Math.round(w * f)); c.height = Math.max(1, Math.round(ht * f));
      c.getContext("2d")!.drawImage(cv, x, y, w, ht, 0, 0, c.width, c.height);
      end({ name: name.value.trim(), image: c.toDataURL("image/png") });
    });
  });
}

/** Foto klein rechnen, damit Datei und gemeinsamer Raum leicht bleiben. Standortdaten im Foto fallen dabei weg. */
export async function shrinkPhoto(f: Blob, max = 1280): Promise<string> {
  const url = URL.createObjectURL(f);
  try {
    const img = new Image();
    await new Promise<void>((res, rej) => { img.onload = () => res(); img.onerror = () => rej(new Error("Dieses Foto lässt sich nicht öffnen.")); img.src = url; });
    const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
    c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL("image/jpeg", 0.8);
  } finally { URL.revokeObjectURL(url); }
}
