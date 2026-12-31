/**
 * Plan einem Kunden der Betriebs-App zuordnen (Wunsch des Betreibers, 25.12.2026). Der Plan liegt dann mit einem kleinen
 * Bild beim Kunden, speichert sich dort von selbst und lässt sich auf jedem Gerät wieder öffnen (?plan=…).
 * Nur im Shop und nur angemeldet. Im Plan selbst steht nur eine Kennung, nie der Name des Kunden.
 */
import { computeBom } from "./bom";
import { Refused, appHere, askApp, checksum } from "./appLink";
import { rights } from "./appRights";
import type { PlanEditor } from "./editor";
import { hasLevels } from "./levels";
import { emptyPlanProject } from "./model";
import { pack, unpack } from "./pack";
import type { ShopLine } from "../shop/view";
import { parsePlan, serializePlan, type PlanFile } from "./storage";

interface AppPlan { id: string; name: string; kunde: string; am: string; fassung: string; teile: number }
interface Person { id: string; name: string; ort: string }
interface Known { konto: string; kunde: string; person: string; name: string; fassung: string; sum: string }
type Toast = (t: string, k?: "info" | "error") => void;
interface Env { editor: PlanEditor; toast: Toast; button: HTMLElement; /** gemeinsamer Raum oder Vorschau: nie speichern */ busy: () => boolean; loaded: () => void; keep: () => void; /** passende Artikel aus dem Shop zum offenen Plan */ shop: () => Promise<ShopLine[]>; /** erst hier sichern, dann die Seite verlassen */ leave: (to: string) => void }

const K = "bkbcadx-app-plaene-v1", PARTS = 24, WAIT = 15_000;
const text = (f: PlanFile) => serializePlan({ project: { ...f.project, activePageId: "" }, assets: f.assets });
const all = (): Record<string, Known> => { try { const v = JSON.parse(localStorage.getItem(K) ?? "{}"); return v && typeof v === "object" ? v : {}; } catch { return {}; } };
const remember = (id: string, k: Known | null) => { const v = all(); if (k) v[id] = k; else delete v[id]; try { localStorage.setItem(K, JSON.stringify(v)); } catch { /* Speicher voll */ } };

/**
 * Stückliste für „Aus dem Leitungsplan“ beim Angebot in der App: Gruppe, Bezeichnung, Ausführung, Menge (null = offen), Einheit.
 * `a`: passende Artikel aus dem Shop (Artikel, Ausführung, Menge). Leer heißt, eine andere Zeile deckt das schon ab, zum Beispiel das Set.
 * Preise stehen nie drin, die holt die App mit den Bedingungen des Betriebs.
 */
export interface MaterialRow { g: string; t: string; s: string; m: number | null; e: string; a?: [string, string, number][] }
export function materialRows(p: PlanFile["project"], shop: ShopLine[] = []): MaterialRow[] {
  const by = new Map<string, MaterialRow>(), rows = computeBom(p).filter((x) => !x.excluded).map((x) => { const r: MaterialRow = { g: x.group, t: x.text, s: x.spec, m: x.qty, e: x.unit }; by.set(x.key, r); return r; });
  for (const l of shop) {
    if (!l.takes.length && !l.inside) continue; // noch nichts ausgewählt oder nicht im Shop
    const mine = l.from.map((k) => by.get(k)).filter((x): x is MaterialRow => !!x);
    if (mine.length) mine.forEach((x, i) => { x.a = i ? [] : l.takes; });
    else if (l.takes.length) rows.push({ g: "Passend dazu", t: l.text, s: l.spec, m: l.qty, e: l.unit, a: l.takes });
  }
  return rows;
}
export function material(p: PlanFile["project"], shop?: ShopLine[]): string {
  const rows = materialRows(p, shop);
  let b = ""; for (const c of new TextEncoder().encode(JSON.stringify(rows))) b += String.fromCharCode(c);
  return btoa(b);
}
/**
 * Bereinigte 3D-Ansicht für die Seite des Kunden in der App: ohne Notizen und Messlinien, wie „Für Kunden teilen“. Der Kunde sieht
 * sie erst, wenn der Betrieb sie in der App freigibt. Leer, wenn es nichts zu zeigen gibt oder sie zu groß ist.
 */
export async function viewParts(f: PlanFile): Promise<[string, string][]> {
  const { customerPages, customerPayload } = await import("./customerPayload");
  if (!customerPages(f.project).length) return [];
  // „-3d“: Es gibt Räume oder mehrere Ebenen, die App verspricht dem Kunden dann eine 3D-Ansicht
  const solid = customerPages(f.project).some((g) => hasLevels(g) || g.elements.some((e) => e.type === "wall"));
  const parts = await pack(JSON.stringify(await customerPayload(f.project, f.assets)));
  return parts.length > 6 ? [] : parts.map((p, i) => [`ansicht-${i}-${parts.length}${solid ? "-3d" : ""}`, p]);
}
/** Kleines Bild vom Plan, weißer Grund, höchstens 640 × 460 */
async function picture(f: PlanFile): Promise<string> {
  const p = f.project, has = (g: PlanFile["project"]["pages"][number]) => g.elements.length > 0 || !!g.background || !!g.levels?.some((l) => l.background);
  const active = p.pages.find((g) => g.id === p.activePageId), page = active && has(active) ? active : p.pages.find(has) ?? active ?? p.pages[0], c = document.createElement("canvas"), g = c.getContext("2d")!;
  const { planPicture } = await import("./planSheet");
  const { svg, width, height } = planPicture(p, page, f.assets), k = Math.min(640 / width, 460 / height), url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  try {
    const img = new Image(); img.src = url; await img.decode();
    c.width = Math.max(1, Math.round(width * k)); c.height = Math.max(1, Math.round(height * k)); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
    // Das Bild wird in der App nur daumengroß gezeigt: Linien kräftiger ziehen, sonst sieht man sie kaum
    const w = page.background || page.levels?.some((l) => l.background) ? 1 : 2; g.globalCompositeOperation = "darken";
    for (const x of [-w, 0, w]) for (const y of [-w, 0, w]) g.drawImage(img, x, y, c.width, c.height);
    for (let q = 0.82; ; q -= 0.2) { const s = c.toDataURL("image/jpeg", q).split(",")[1]; if (s.length < 140_000 || q < 0.3) return s; }
  } finally { URL.revokeObjectURL(url); }
}

export function setupPlanApp(env: Env): { open: () => void; openRemote: (id: string) => Promise<boolean>; openFor: (id: string) => Promise<boolean>; customer: () => string; /** an- oder abgemeldet */ redraw: () => void } {
  const { editor, toast } = env, state = () => ({ project: editor.project, assets: editor.assets });
  let konto = "", timer = 0, saving: Promise<void> | null = null, stop = "", info = "", people: Person[] = [], plans: AppPlan[] = [];
  env.button.hidden = !appHere();

  const dlg = document.createElement("dialog"); dlg.id = "pl-app"; dlg.className = "small-dialog pl-app-dlg"; dlg.setAttribute("aria-label", "Kunde zuordnen");
  document.body.append(dlg);
  const el = <T extends keyof HTMLElementTagNameMap>(tag: T, attrs: Record<string, string> = {}, ...kids: (Node | string)[]): HTMLElementTagNameMap[T] => { const x = document.createElement(tag); for (const [k, v] of Object.entries(attrs)) x.setAttribute(k, v); x.append(...kids); return x; };
  const btn = (id: string, label: string, f: () => void, cls = "") => { const b = el("button", { type: "button", id, class: cls }, label); b.addEventListener("click", f); return b; };
  const show = (...kids: Node[]) => dlg.replaceChildren(el("h2", {}, "Kunde zuordnen"), ...kids);
  const actions = (...b: Node[]) => el("div", { class: "dialog-actions" }, ...b);
  const close = () => btn("pl-app-close", "Schließen", () => dlg.close());
  const fail = (e: unknown) => (e instanceof Refused ? e.message : "Das hat nicht geklappt. Bitte prüfe die Internetverbindung.");
  const known = () => (editor.project.appPlan ? all()[editor.project.appPlan] : undefined);

  /* Der Weg zurück zum Kunden, immer sichtbar, solange der Plan zu einem gehört */
  const back = el("button", { type: "button", id: "pl-app-return", class: "pl-app-return", hidden: "" }); back.addEventListener("click", () => void leave());
  document.getElementById("pl-canvas-host")?.append(back);
  function drawBack(): void {
    const k = appHere() ? known() : undefined; back.hidden = !k;
    if (k && !back.disabled) { back.replaceChildren(el("small", {}, "Zurück zu"), el("b", {}, k.person || "deinem Kunden")); back.title = `Plan speichern und zurück zu ${k.person || "deinem Kunden"} in die Betriebs-App`; }
  }
  const mayEdit = () => (rights()?.plan ?? "bearbeiten") === "bearbeiten";
  /** Erst speichern, dann zurück. Klappt das Speichern nicht, entscheidet der Nutzer. */
  async function leave(): Promise<void> {
    const k = known(), id = editor.project.appPlan; if (!k || !id || back.disabled) return;
    const to = `/app#kunde/${k.kunde}`; clearTimeout(timer); back.disabled = true; back.replaceChildren(el("b", {}, "Wird gespeichert …"));
    try {
      await saving; konto = k.konto;
      if (!env.busy() && mayEdit() && dirty() && !(empty() && !k.fassung)) { const r = await upload(k.kunde, k.person, k.name, known()?.fassung ?? k.fassung); if (r !== "ok") { stop = id; conflict(r); return; } stop = ""; }
      env.leave(to);
    } catch (e) {
      show(el("p", {}, `${e instanceof Refused ? e.message : "Der Plan ist noch nicht beim Kunden gespeichert, weil gerade kein Internet da ist."} Auf diesem Gerät ist er gesichert.`), actions(btn("pl-app-leave", "Trotzdem zurück", () => env.leave(to)), btn("pl-app-retry", "Noch einmal", () => { dlg.close(); void leave(); }, "primary")));
      if (!dlg.open) dlg.showModal();
    } finally { back.disabled = false; drawBack(); }
  }
  /** Die Stückliste liegt neben dem Plan. Fehlt sie, geht alles andere trotzdem. */
  const sendMaterial = async (plan: string, fassung: string, p: PlanFile["project"]): Promise<void> => {
    const shop = await env.shop().catch(() => []); // Shop gerade nicht erreichbar: dann nur die Mengen
    await askApp("", { art: "planteil", konto, plan, fassung, nr: "material", daten: material(p, shop) }).catch(() => undefined);
  };
  /** Pläne von früher haben noch keine Artikel dabei */
  const withoutShop = (daten: unknown): boolean => { try { return !(JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(String(daten)), (c) => c.charCodeAt(0)))) as MaterialRow[]).some((x) => x.a); } catch { return true; } };

  /** Wie die Stückliste: Fehlt die 3D-Ansicht, geht alles andere trotzdem. */
  const sendView = async (plan: string, fassung: string, f: PlanFile): Promise<void> => { try { for (const [nr, daten] of await viewParts(f)) await askApp("", { art: "planteil", konto, plan, fassung, nr, daten }); } catch { /* beim nächsten Speichern */ } };

  async function list(): Promise<boolean> {
    const d = await askApp("?plaene");
    if (d.stand !== "da") return false;
    konto = d.konto as string; people = d.kunden as Person[]; plans = d.plaene as AppPlan[]; return true;
  }
  /** Lädt erst alle Teile hoch und schaltet dann um. Bricht es vorher ab, bleibt im Konto der alte Stand. */
  async function upload(kunde: string, person: string, name: string, basis: string): Promise<"ok" | AppPlan> {
    const f: PlanFile = { project: structuredClone(editor.project), assets: { ...editor.assets } };
    f.project.appPlan ??= crypto.randomUUID();
    const plan = f.project.appPlan, sum = checksum(text(f)), parts = await pack(serializePlan(f));
    if (parts.length > PARTS) throw new Refused("Dieser Plan ist zu groß für die Betriebs-App. Verkleinere die eingefügten Bilder oder speichere ihn als Datei.");
    const fassung = [...crypto.getRandomValues(new Uint8Array(6))].map((x) => x.toString(16).padStart(2, "0")).join("");
    const jobs: [string, string][] = [["bild", await picture(f)], ...parts.map((p, i): [string, string] => [String(i), p])];
    for (let i = 0; i < jobs.length; i += 3) await Promise.all(jobs.slice(i, i + 3).map(async ([nr, daten]) => { if (!(await askApp("", { art: "planteil", konto, plan, fassung, nr, daten })).ok) throw new Refused("Du bist nicht mehr angemeldet. Öffne die Betriebs-App und melde dich dort an."); }));
    await sendView(plan, fassung, f); // vor dem Umschalten, damit der Kunde nie vor einer leeren Seite steht
    const r = await askApp("", { art: "plan", konto, plan, kunde, name, fassung, teile: parts.length, basis });
    if (r.anders) return r.anders as AppPlan;
    if (!r.plan) throw new Error("plan");
    if (editor.project.appPlan !== plan) editor.setAppPlan(plan);
    remember(plan, { konto, kunde, person, name, fassung, sum }); drawBack();
    await sendMaterial(plan, fassung, f.project);
    info = `Gespeichert um ${new Date().toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })} Uhr`;
    return "ok";
  }
  const dirty = () => { const k = known(); return !!k && checksum(text(state())) !== k.sum; };
  /** Von selbst speichern, sobald eine Weile nichts mehr geändert wurde */
  async function auto(): Promise<void> {
    clearTimeout(timer);
    const id = editor.project.appPlan, k = known();
    if (!id || !k || env.busy() || !appHere() || (rights()?.plan ?? "bearbeiten") !== "bearbeiten" || stop === id || saving || !dirty()) return;
    saving = (async () => {
      try {
        konto = k.konto;
        const r = await upload(k.kunde, k.person, k.name, k.fassung);
        if (r !== "ok") { stop = id; conflict(r); }
      } catch (e) {
        if (e instanceof Refused) { stop = id; toast(`${e.message} Auf diesem Gerät ist der Plan gesichert.`, "error"); } // sonst beim nächsten Ändern noch einmal
      }
    })();
    await saving; saving = null;
    if (dirty()) plan();
  }
  const plan = () => { clearTimeout(timer); if (editor.project.appPlan) timer = window.setTimeout(() => void auto(), WAIT); };
  editor.onChange(() => { plan(); drawBack(); });
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") void auto(); });

  function conflict(r: AppPlan): void {
    const k = known()!, id = editor.project.appPlan!;
    show(el("p", {}, `Der Plan „${r.name}“ wurde inzwischen auf einem anderen Gerät geändert. Welcher Stand soll gelten?`), actions(
      btn("pl-app-mine", "Der von hier", async () => { try { await upload(k.kunde, k.person, k.name, r.fassung); stop = ""; dlg.close(); toast("Dieser Stand liegt jetzt in der Betriebs-App."); } catch (e) { toast(fail(e), "error"); } }),
      btn("pl-app-other", "Der aus der App", async () => { if (await load(id)) { stop = ""; dlg.close(); } }, "primary")));
    if (!dlg.open) dlg.showModal();
  }
  async function load(id: string): Promise<boolean> {
    try {
      const get = async (nr: number) => { const d = await askApp(`?plan=${id}&teil=${nr}`); if (typeof d.daten !== "string") throw new Refused("Bitte melde dich in der Betriebs-App an und öffne den Plan dort noch einmal."); return d as unknown as AppPlan & { daten: string }; };
      const first = await get(0), rest = await Promise.all(Array.from({ length: first.teile - 1 }, (_, i) => get(i + 1)));
      if (rest.some((x) => x.fassung !== first.fassung)) throw new Refused("Der Plan wird gerade gespeichert. Bitte versuche es gleich noch einmal.");
      const pf = parsePlan(await unpack([first, ...rest].map((x) => x.daten)));
      pf.project.appPlan = id;
      if (await list()) remember(id, { konto, kunde: first.kunde, person: people.find((p) => p.id === first.kunde)?.name ?? "", name: first.name, fassung: first.fassung, sum: checksum(text(pf)) });
      editor.load(pf.project, pf.assets); env.loaded(); drawBack(); toast(`„${first.name}“ aus der Betriebs-App geöffnet.`);
      // Pläne von früher haben noch keine Stückliste und keine 3D-Ansicht in der App
      if (mayEdit()) void askApp(`?plan=${id}&teil=material`).then(async (d) => { if (typeof d.daten === "string" && withoutShop(d.daten)) await sendMaterial(id, first.fassung, pf.project); if (d.ansicht === false) await sendView(id, first.fassung, pf); }).catch(() => undefined);
      return true;
    } catch (e) { toast(fail(e), "error"); return false; }
  }

  function form(): void {
    const id = editor.project.appPlan, mine = plans.find((p) => p.id === id), now = mine?.kunde ?? known()?.kunde ?? "";
    if (!people.length) { show(el("p", {}, "In deiner Betriebs-App gibt es noch keine Kunden. Leg dort zuerst einen an."), actions(close(), link("/app#kunden", "Betriebs-App öffnen"))); return; }
    const who = el("select", { id: "pl-app-who" }, new Option("Kunde wählen", ""), ...people.map((p) => new Option([p.name, p.ort].filter(Boolean).join(", "), p.id, false, p.id === now)));
    const name = el("input", { id: "pl-app-name", type: "text", maxlength: "100", autocomplete: "off", placeholder: "z. B. Klimaanlage Schlafzimmer" }); name.value = mine?.name || known()?.name || editor.project.meta.name;
    const go = btn("pl-app-save", mine ? "Speichern" : "Zuordnen", async () => {
      if (!who.value) { toast("Bitte wähle einen Kunden.", "error"); who.focus(); return; }
      go.disabled = true; go.textContent = "Wird gespeichert …"; clearTimeout(timer);
      try {
        await saving; const k = known(), person = people.find((p) => p.id === who.value)!.name, r = await upload(who.value, person, name.value.trim() || "Leitungsplan", mine ? k?.fassung ?? "" : "");
        if (r !== "ok") { conflict(r); return; }
        stop = ""; dlg.close(); toast(`Der Plan liegt jetzt bei ${person} in deiner Betriebs-App. Änderungen speichern sich dort von selbst.`);
      } catch (e) { toast(fail(e), "error"); go.disabled = false; go.textContent = mine ? "Speichern" : "Zuordnen"; }
    }, "primary");
    show(el("p", { class: "help" }, mine ? `Dieser Plan liegt in deiner Betriebs-App. ${info || "Änderungen speichern sich dort von selbst."}` : "Der Plan wird in deinem Konto bei Shop-BKB gespeichert. In der Betriebs-App siehst du ihn mit einem kleinen Bild beim Kunden. Dein Kunde sieht ihn erst, wenn du ihn dort für ihn freigibst."),
      el("label", { class: "field" }, el("span", {}, "Kunde"), who), el("label", { class: "field" }, el("span", {}, "Name vom Plan"), name),
      ...(mine ? [el("p", {}, link(`/app#kunde/${now}`, "Kunde in der Betriebs-App öffnen"))] : []),
      actions(...(mine ? [btn("pl-app-off", "Zuordnung lösen", () => release(mine))] : []), close(), go));
  }
  const link = (href: string, label: string) => el("a", { href, target: "_blank", class: "pl-app-link" }, label);
  function release(p: AppPlan): void {
    show(el("p", {}, `„${p.name}“ verschwindet aus der Betriebs-App. Hier im Programm bleibt der Plan offen.`), actions(btn("pl-app-back", "Zurück", form), btn("pl-app-off-yes", "Lösen", async () => {
      clearTimeout(timer); try { await saving; await askApp("", { art: "planweg", konto, plan: p.id }); remember(p.id, null); editor.setAppPlan(null); drawBack(); dlg.close(); toast("Die Zuordnung ist gelöst."); } catch (e) { toast(fail(e), "error"); }
    }, "primary")));
  }
  async function open(): Promise<void> {
    show(el("p", { role: "status" }, "Deine Kunden werden geladen …"), actions(close())); if (!dlg.open) dlg.showModal();
    if (env.busy()) { show(el("p", {}, "Im gemeinsamen Raum geht das nicht. Verlasse ihn zuerst."), actions(close())); return; }
    try {
      const ok = await list(); if (!dlg.open) return;
      if (!ok) show(el("p", {}, "Bitte melde dich zuerst in der Betriebs-App an."), actions(close(), link("/app", "Betriebs-App öffnen"))); else form();
    } catch (e) { show(el("p", {}, fail(e)), actions(close(), btn("pl-app-again", "Noch einmal versuchen", () => void open(), "primary"))); }
  }
  const empty = () => editor.project.pages.every((g) => !g.elements.length && !g.background && !g.levels?.some((l) => l.background));
  /** Fragt nach, bevor ein anderer angefangener Plan verschwindet */
  const replace = (go: () => Promise<boolean>): Promise<boolean> => {
    if (empty() || (editor.project.appPlan && known()?.fassung && !dirty())) return go();
    return new Promise((done) => {
      show(el("p", {}, `Im Programm ist noch ein anderer Plan offen${editor.project.meta.name ? `: „${editor.project.meta.name}“` : ""}. Speichere ihn als Datei, wenn du ihn behalten möchtest.`), actions(
        btn("pl-app-cancel", "Abbrechen", () => dlg.close()), btn("pl-app-keep", "Als Datei speichern", env.keep), btn("pl-app-replace", "Plan öffnen", async () => { const ok = await go(); dlg.close(); done(ok); }, "primary")));
      dlg.addEventListener("close", () => done(false), { once: true }); dlg.showModal();
    });
  };
  drawBack();
  return {
    redraw: drawBack,
    open: () => void open(),
    /** Neuer Plan für einen Kunden, aus der App geöffnet (?kunde=…). Beim ersten Speichern liegt er gleich beim Kunden. */
    async openFor(id) {
      try {
        if (!(await list())) { toast("Bitte melde dich zuerst in der Betriebs-App an.", "error"); return false; }
        const who = people.find((p) => p.id === id); if (!who) { toast("Diesen Kunden gibt es in deiner Betriebs-App nicht mehr.", "error"); return false; }
        const k = known(); if (k && k.kunde === id && !k.fassung) { drawBack(); return true; } // gerade erst angefangen, Seite neu geladen
        return await replace(async () => {
          const p = emptyPlanProject(), plan = crypto.randomUUID(), name = `Plan vom ${new Date().toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" })}`; p.appPlan = plan;
          remember(plan, { konto, kunde: id, person: who.name, name, fassung: "", sum: checksum(text({ project: p, assets: {} })) });
          editor.load(p, {}); stop = ""; env.loaded(); drawBack(); return true;
        });
      } catch (e) { toast(fail(e), "error"); return false; }
    },
    customer: () => { const k = known(); return k ? k.kunde : ""; },
    /** Plan aus der App öffnen. Ein anderer angefangener Plan verschwindet nie ohne Nachfrage. */
    async openRemote(id) {
      if (editor.project.appPlan === id) {
        const k = known(); if (!k) return load(id);
        if (!(await list().catch(() => false))) { toast("Du siehst den Stand von diesem Gerät. Die Betriebs-App ist gerade nicht erreichbar.", "error"); return true; }
        const p = plans.find((x) => x.id === id); if (!p || p.fassung === k.fassung) return true;
        if (dirty()) { conflict(p); return true; }
        return load(id);
      }
      return replace(() => load(id));
    },
  };
}
