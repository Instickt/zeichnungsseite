/**
 * Mindmap im Konto: sichert nach jeder Änderung und holt den neuesten Stand, wenn man zurückkommt.
 * Auf dem Gerät liegt weiter genau eine Mindmap (Autospeicher). `aktiv` sagt, welche aus dem Konto das ist.
 * Haben zwei Geräte gleichzeitig geändert, kommen beide Änderungen zusammen. Fehlt der gemeinsame Ausgangsstand, bleibt die Fassung von hier als Kopie daneben.
 */
import { programAccount } from "../shop/cart";
import { BASE, account, accountPossible, agreed, list, memory, needsCode, NEWS, NoAccount, otherAccount, reachable, reason, Refused, remember, signIn, signInHere, stop, syncing, tellOthers, when, type AccountItem, type AccountList } from "../account";
import { accountDialog, actions, askAccount, button, choose, closeAccountDialog, el } from "../accountUi";
import { checksum } from "../plan/appSync";
import { applyTicks, count, parse, serialize, type StrukturDoc, type Ticks } from "./model";
import { mergeEdits } from "./mergeEdits";

export interface MapHooks {
  doc(): StrukturDoc;
  /** neuer Stand aus dem Konto für dieselbe Mindmap */
  take(d: StrukturDoc): void;
  /** andere Mindmap aus dem Konto öffnen */
  open(d: StrukturDoc, name: string): void;
  /** zu einem Thema springen */
  show(topic: string): void;
  newMap(): void;
  save(): void;
  /** gerade nicht anfassen: gemeinsamer Raum oder Text in Arbeit */
  busy(): boolean;
  toast(msg: string, error?: boolean): void;
  button: HTMLButtonElement;
  /** Erklärung rechts zeigen */
  help(): void;
}
export interface MapSync {
  changed(): void;
  /** Vor dem Wechsel zu einer anderen Mindmap: die bisherige fertig sichern */
  leave(before: string): void;
  /** Rückgängig nach einem Wechsel: wieder die Mindmap von davor */
  back(snapshot: string): void;
  sync(): Promise<void>;
  /** Von der Tafel „Wer macht was“: Mindmap öffnen und die Aufgabe zeigen */
  goTo(map: string, topic: string): Promise<void>;
}
/** So oft wird nachgesehen, ob es im Konto etwas Neues gibt: beim Arbeiten fast sofort, liegt das Fenster nur da, seltener */
const PULL = 4000, PULL_IDLE = 20_000, IDLE_AFTER = 180_000;
/** Der Stand der offenen Mindmap, von dem hier weitergearbeitet wird. Damit lassen sich gleichzeitige Änderungen zusammenführen. */
const setBase = (id: string, body: unknown): void => { try { localStorage.setItem(BASE, JSON.stringify({ id, body })); } catch { try { localStorage.removeItem(BASE); } catch { /* egal */ } } };
const getBase = (id: string, sum: string | undefined): unknown => { try { const b = JSON.parse(localStorage.getItem(BASE) ?? "null") as { id: string; body: unknown } | null; return b?.id === id && sumOf(b.body) === sum ? b.body : null; } catch { return null; } };
/** Später noch einmal: Hier wird gerade getippt oder gezogen */
class Later extends Error {}
/** Wohin nach dem Anmelden, falls die Adresse unterwegs verloren geht */
const TARGET = "bkbcadx-konto-ziel";
const data = (d: StrukturDoc): unknown => JSON.parse(serialize(d));
/** Welche Ansicht jemand gerade offen hat, ist keine Änderung. Sonst schaltet einer dem anderen die Roadmap um. */
function sumOf(body: unknown): string { return checksum({ ...(body as Record<string, unknown>), view: "" }); }
/** Bis wohin dieses Gerät Änderungen von der Tafel kennt. Eine ältere Fassung kannte nur den Stand, noch keine neuen Tage und Personen: dann von vorn. */
const known = (s: { haken?: string; v?: number } | undefined): string => (s?.v === 2 ? s.haken ?? "" : "");
const worth = (d: StrukturDoc) => count(d.root) > 1;

export function setupMapSync(x: MapHooks, delay = 800): MapSync {
  let timer = 0, job: Promise<void> | null = null, again = false, told = false;
  /** Rückgängig-Stand → Mindmap, zu der er gehört */
  const before = new Map<string, string>();
  const show = (state: "aus" | "an" | "wartet") => { x.button.classList.toggle("konto-an", state === "an"); x.button.classList.toggle("konto-wartet", state === "wartet"); x.button.title = state === "aus" ? "Mindmap im Konto von „Mein Betrieb“ speichern und auf jedem Gerät öffnen" : state === "an" ? "Im Konto gespeichert. Antippen zeigt alle deine Mindmaps." : "Wird im Konto gesichert, sobald es erreichbar ist."; const where = document.querySelector("#sm-ort"); if (where) where.textContent = state === "aus" ? "Daten bleiben auf diesem Gerät" : "Mindmap liegt in deinem Konto"; };
  const failed = (e: unknown) => {
    if (e instanceof Later) { show("wartet"); timer = window.setTimeout(() => void sync(), 1500); return; }
    if (e instanceof NoAccount) { if (!told) x.toast(reason(e), true); told = true; }
    show("wartet");
  };
  /** Sichert einen Stand unter seiner Kennung. */
  const put = async (id: string, d: StrukturDoc): Promise<void> => {
    const m = memory(), was = m.stand[id], body = data(d), sum = sumOf(body); if (was?.sum === sum) return;
    const name = `${d.root.text.trim() || "Mindmap"}${was?.zusatz ?? ""}`, r = await account({ art: "sichern", was: "mindmap", id, basis: was?.am ?? "", name, daten: body, haken: known(was), verschieben: true });
    if (typeof r.am === "string") { const am = r.am; remember((n) => { n.stand[id] = { ...n.stand[id], am, sum }; }); if (memory().aktiv === id) setBase(id, body); tellOthers(); if (r.haken) again = true; return; } // abgehakte Aufgaben warten: gleich abholen
    if (r.weg) { // anderswo gelöscht: hier bleibt sie, aber nur auf dem Gerät
      remember((n) => { delete n.stand[id]; if (n.aktiv === id) n.aktiv = "-"; }); x.toast("Diese Mindmap wurde im Konto gelöscht. Sie liegt jetzt nur noch auf diesem Gerät."); return;
    }
    const other = (r.anders as { am: string; daten: unknown } | undefined); if (!other) throw new Error("konto");
    if (sumOf(other.daten) === sum) { remember((n) => { n.stand[id] = { ...n.stand[id], am: other.am, sum }; }); if (memory().aktiv === id) setBase(id, body); return; }
    // Zwei Geräte haben geändert: beides zusammenführen, wenn der gemeinsame Ausgangsstand noch da ist
    const base = getBase(id, was?.sum);
    if (base) {
      const open = memory().aktiv === id; if (open && x.busy()) throw new Later();
      const theirs = parse(JSON.stringify(other.daten)), merged = mergeEdits(parse(JSON.stringify(base)), open ? x.doc() : d, theirs);
      if (open) { x.take(merged); setBase(id, data(theirs)); }
      remember((n) => { n.stand[id] = { ...n.stand[id], am: other.am, sum: sumOf(data(theirs)) }; });
      await put(id, merged); return;
    }
    // Ohne Ausgangsstand: Die Fassung von hier bekommt eine eigene Kennung
    const copy = crypto.randomUUID(), zusatz = ` (Kopie vom ${when(new Date().toISOString())})`;
    remember((n) => { n.stand[copy] = { am: "", sum: "", zusatz }; if (n.aktiv === id) n.aktiv = copy; });
    await put(copy, d);
    x.toast("Ein anderes Gerät hat diese Mindmap auch geändert. Deine Fassung liegt jetzt als Kopie daneben, beide stehen unter „Im Konto“.");
  };
  const run = async (): Promise<void> => {
    if (!syncing("mindmap")) { show(agreed("mindmap") ? "wartet" : "aus"); return; }
    if (x.busy()) { if (x.button.classList.contains("konto-wartet")) timer = window.setTimeout(() => void sync(), 4000); return; }
    let m = memory(); const d = x.doc();
    if (m.aktiv === "-") { show("aus"); return; }
    try {
      if (!m.aktiv) { if (!worth(d)) { show("an"); return; } m = remember((n) => { n.aktiv = crypto.randomUUID(); }); }
      const id = m.aktiv, was = m.stand[id], sum = sumOf(data(d));
      if (!was || was.sum !== sum) await put(id, d);
      else {
        const { eintrag } = await account({ art: "hole", id, wem: m.wem, am: was.am }) as { eintrag: { am: string; daten?: unknown; haken?: Ticks } }; // ohne `daten`, solange sich nichts geändert hat
        const next = eintrag.am !== was.am ? parse(JSON.stringify(eintrag.daten)) : parse(JSON.stringify(data(x.doc()))), plain = serialize(next), before = sumOf(JSON.parse(plain)), ticks = applyTicks(next.root, eintrag.haken, known(was));
        if ((eintrag.am !== was.am || ticks.changed) && !x.busy() && memory().aktiv === id && sumOf(data(x.doc())) === was.sum) {
          next.view = x.doc().view; x.take(next); setBase(id, JSON.parse(plain)); if (ticks.changed) again = true; // der neue Stand kommt gleich zurück ins Konto
          remember((n) => { n.stand[id] = { ...was, am: eintrag.am, sum: before, haken: ticks.until, v: 2 }; });
        } else if ((ticks.until !== (was.haken ?? "") || was.v !== 2) && !ticks.changed) remember((n) => { if (n.stand[id]) { n.stand[id].haken = ticks.until; n.stand[id].v = 2; } });
      }
      show("an"); told = false;
    } catch (e) {
      // „Gibt es nicht mehr“ kommt nur beim Holen: dann wurde sie anderswo gelöscht
      if (!(e instanceof NoAccount) && reason(e).startsWith("Das gibt es im Konto nicht mehr")) { remember((n) => { delete n.stand[n.aktiv]; n.aktiv = "-"; }); show("aus"); x.toast("Diese Mindmap wurde im Konto gelöscht. Sie liegt jetzt nur noch auf diesem Gerät."); } else failed(e);
    }
  };
  const sync = (): Promise<void> => {
    clearTimeout(timer);
    if (job) { again = true; return job; }
    job = run().finally(() => { job = null; if (again) { again = false; void sync(); } });
    return job;
  };
  const changed = () => { if (!agreed("mindmap") || memory().aktiv === "-") return; clearTimeout(timer); show("wartet"); timer = window.setTimeout(() => void sync(), delay); };
  const leave = (snapshot: string) => {
    const m = memory(); if (!m.an.mindmap) return;
    clearTimeout(timer);
    if (m.aktiv && m.aktiv !== "-") { before.set(snapshot, m.aktiv); const old = parse(snapshot), id = m.aktiv; const go = () => put(id, old).catch(failed); job = (job ?? Promise.resolve()).then(go).finally(() => { job = null; if (again) { again = false; void sync(); } }); }
    remember((n) => { n.aktiv = ""; });
  };

  /* ---------- Fenster „Im Konto“ ---------- */
  /** Liegt hier noch eine Mindmap, die nicht im Konto ist? Dann erst fragen, bevor eine andere sie ersetzt. */
  const keepOwn = async (): Promise<boolean> => {
    const d = x.doc(); if (memory().aktiv !== "-" || !worth(d)) { await sync(); return true; }
    const go = await choose(`„${d.root.text || "Mindmap"}“ auch ins Konto?`, "Diese Mindmap liegt bisher nur auf diesem Gerät. Öffnest du jetzt eine andere, wird sie hier ersetzt.", [["ja", "Ins Konto speichern"], ["datei", "Als Datei speichern"], ["nein", "Abbrechen"]]);
    if (go === "ja") { const own = crypto.randomUUID(); await put(own, d); remember((n) => { n.aktiv = own; }); } else if (go === "datei") x.save();
    return go === "ja" || go === "datei";
  };
  const openMap = async (id: string): Promise<void> => {
    if (memory().aktiv === id && worth(x.doc())) { closeAccountDialog(); show("an"); await sync(); return; }
    const { eintrag } = await account({ art: "hole", id }) as { eintrag: AccountItem & { daten: unknown; haken?: Ticks } };
    if (memory().aktiv === id) remember((n) => { n.aktiv = ""; }); // gemerkt, aber hier liegt nichts davon: frisch holen, nichts Leeres hochladen
    else if (!(await keepOwn())) return;
    const next = parse(JSON.stringify(eintrag.daten)), plain = data(next), sum = sumOf(plain), ticks = applyTicks(next.root, eintrag.haken, "");
    x.open(next, eintrag.name); // ruft leave() für die bisherige auf
    remember((n) => { n.aktiv = id; n.stand[id] = { ...n.stand[id], am: eintrag.am, sum, haken: ticks.until, v: 2 }; }); setBase(id, plain);
    clearTimeout(timer); closeAccountDialog(); show("an"); if (ticks.changed) void sync();
  };
  const draw = (l: AccountList): void => {
    const maps = l.liste.filter((i) => i.art === "mindmap"), active = memory().aktiv, box = el("ul", { class: "konto-liste" });
    const err = el("p", { class: "sm-dialog-warn", id: "konto-err", role: "alert" }); err.hidden = true;
    const act = (run: () => Promise<unknown>) => async () => { try { await run(); } catch (e) { err.textContent = reason(e); err.hidden = false; } };
    for (const i of maps) {
      const row = el("li", { "data-id": i.id }, el("div", { class: "konto-wer" }, el("b", { text: i.name }), el("small", { text: `${i.id === active ? "gerade offen, " : ""}${when(i.am)}${i.mein ? i.team ? ", für das Team" : "" : ", vom Team"}` })));
      if (i.id !== active) row.append(button("Öffnen", act(() => openMap(i.id)), "primary"));
      if (i.mein) {
        row.append(button(i.team ? "Nur für mich" : "Fürs Team", act(async () => { await account({ art: "team", id: i.id, an: !i.team }); draw(await list()); })),
          button("Löschen", act(async () => { if (await choose(`„${i.name}“ löschen?`, `Sie verschwindet aus deinem Konto und von allen Geräten${i.team ? ", auch beim Team" : ""}. Das lässt sich nicht rückgängig machen.${i.id === active ? " Auf diesem Gerät bleibt sie offen." : ""}`, [["weg", "Löschen"], ["nein", "Abbrechen"]]) === "weg") { await account({ art: "weg", id: i.id }); remember((n) => { delete n.stand[i.id]; if (n.aktiv === i.id) n.aktiv = "-"; }); if (memory().aktiv === "-") show("aus"); } draw(await list()); })));
      }
      box.append(row);
    }
    const here = x.doc(), off = active === "-" && worth(here);
    accountDialog(el("h2", { text: "Deine Mindmaps im Konto" }), el("p", { class: "sm-dialog-sub", text: `${l.firma ? `${l.firma}. ` : ""}Jede Änderung wird von selbst gesichert.` }),
      maps.length ? box : el("p", { class: "help", text: "Noch keine. Sobald deine Mindmap das erste Unterthema hat, liegt sie hier." }), err,
      actions(...(off ? [button("Diese Mindmap ins Konto", act(async () => { remember((n) => { n.aktiv = ""; }); await sync(); draw(await list()); }), "primary", "konto-diese")] : []),
        button("Neue Mindmap", () => { closeAccountDialog(); x.newMap(); }), button("Nicht mehr sichern", act(async () => { if (await choose("Auf diesem Gerät nicht mehr sichern?", "Was im Konto liegt, bleibt dort. Diese Mindmap bleibt auf dem Gerät, Änderungen kommen aber nicht mehr ins Konto.", [["aus", "Nicht mehr sichern"], ["nein", "Abbrechen"]]) === "aus") { await stop("mindmap"); show("aus"); } }), "", "konto-stop"), button("Schließen", closeAccountDialog)));
  };
  const openList = async (): Promise<void> => {
    if (x.busy()) { x.toast("Das geht gerade nicht, solange du in einem gemeinsamen Raum bist.", true); return; }
    if (!syncing("mindmap")) { askAccount("mindmap", () => { show("an"); void sync().then(async () => { try { draw(await list()); } catch (e) { x.toast(reason(e), true); } }); }); return; }
    try { await sync(); const l = await list(); if (l.ich !== memory().wem) { otherAccount(); await openList(); return; } draw(l); }
    catch (e) { if (e instanceof NoAccount) { remember((n) => { n.an.mindmap = false; }); show("aus"); } x.toast(reason(e), true); }
  };
  x.button.addEventListener("click", () => { x.help(); void openList(); });

  /* ---------- Start ---------- */
  /** Aus „Mein Betrieb“ kommt man mit einer bestimmten Mindmap. Geht das nicht, steht hier warum, nie einfach eine leere. */
  const cannotOpen = (e: unknown, want: string, topic: string): void => {
    const gone = e instanceof NoAccount || !accountPossible(), again = button("Noch einmal versuchen", () => void open(want, topic), "primary", "konto-nochmal");
    const target = `/cad/struktur.html?konto=${encodeURIComponent(want)}${topic ? `&thema=${encodeURIComponent(topic)}` : ""}`;
    const login = button("Anmelden und öffnen", () => { try { sessionStorage.setItem(TARGET, JSON.stringify({ want, topic, at: Date.now() })); } catch { /* dann zählt nur die Adresse */ } void signIn(e instanceof NoAccount ? e.state : "", target); }, "primary", "konto-anmelden");
    accountDialog(el("h2", { text: want === "neu" ? "Neue Mindmap" : "Deine Mindmap öffnen" }),
      el("p", { class: "sm-dialog-sub", text: gone && signInHere() ? "Dieses Fenster ist gerade nicht bei „Mein Betrieb“ angemeldet. Melde dich an, dann geht deine Mindmap von selbst auf." : gone ? reason(new NoAccount()) : `${e instanceof Refused ? "" : "Sie ist nicht verloren. "}${reason(e)}` }),
      actions(gone && signInHere() ? login : again, button("Schließen", closeAccountDialog)));
  };
  const open = async (want: string, topic: string): Promise<void> => {
    document.querySelector<HTMLDialogElement>("#sm-new-dialog")?.close();
    if (!reachable()) { if ((needsCode() || programAccount()) && accountPossible()) ask(want, topic, ""); else cannotOpen(new NoAccount(), want, topic); return; }
    accountDialog(el("h2", { text: want === "neu" ? "Neue Mindmap" : "Deine Mindmap wird geöffnet …" }));
    let l: AccountList;
    try { l = await list(); } catch (e) { x.button.hidden = !agreed("mindmap"); if (agreed("mindmap")) show("wartet"); cannotOpen(e, want, topic); return; }
    if (agreed("mindmap") && memory().wem !== l.ich) otherAccount(); // jemand anders ist angemeldet: nichts mischen
    x.button.hidden = false; const item = l.liste.find((i) => i.id === want);
    if (want !== "neu" && !item) { closeAccountDialog(); show(agreed("mindmap") ? "an" : "aus"); x.toast("Diese Mindmap gibt es im Konto nicht mehr, oder sie ist nicht mehr für dich freigegeben.", true); return; }
    if (agreed("mindmap")) await go(want, topic); else { show("aus"); ask(want, topic, item?.name ?? ""); }
  };
  const go = async (want: string, topic: string): Promise<void> => {
    show("an");
    try { if (want !== "neu") { await openMap(want); if (topic) x.show(topic); } else { const kept = await keepOwn(); closeAccountDialog(); if (kept) x.newMap(); } } catch (e) { cannotOpen(e, want, topic); }
  };
  // Auch aus der App wird beim ersten Mal gefragt, denn die Adresse kann jeder verlinken. Was hier schon liegt, bleibt auf dem Gerät.
  const ask = (want: string, topic: string, name: string): void => askAccount("mindmap", () => { remember((n) => { n.aktiv = worth(x.doc()) ? "-" : ""; }); void go(want, topic); }, worth(x.doc()) ? "Die Mindmap, die hier gerade offen ist, bleibt auf diesem Gerät. Vor dem Wechsel wirst du gefragt." : "", name);
  const start = async (): Promise<void> => {
    const q = new URLSearchParams(location.search); let want = q.get("konto"), topic = q.get("thema") ?? "";
    if (want) { q.delete("konto"); q.delete("thema"); history.replaceState(null, "", `${location.pathname}${q.size ? `?${q}` : ""}${location.hash}`); }
    try { const s = JSON.parse(sessionStorage.getItem(TARGET) ?? "null") as { want: string; topic: string; at: number } | null; sessionStorage.removeItem(TARGET); if (!want && s && Date.now() - s.at < 900_000) { want = s.want; topic = s.topic; } } catch { /* ohne Speicher zählt nur die Adresse */ }
    if (want) { await open(want, topic); return; }
    if (!accountPossible()) return;
    if (!reachable()) { x.button.hidden = false; show(agreed("mindmap") ? "wartet" : "aus"); return; } // Windows-Programm ohne Code
    // Nur der Shop weiß, ob das Konto die App hat. Ohne sie bleibt der Knopf weg.
    let l: AccountList;
    try { l = await list(); } catch (e) { x.button.hidden = !agreed("mindmap"); if (agreed("mindmap")) failed(e); return; }
    if (agreed("mindmap") && memory().wem !== l.ich) otherAccount();
    x.button.hidden = false; show(agreed("mindmap") ? "an" : "aus"); await sync();
  };
  document.addEventListener("visibilitychange", () => { if (agreed("mindmap") && (document.visibilityState === "visible" || x.button.classList.contains("konto-wartet"))) void sync(); });
  window.addEventListener("online", () => { if (agreed("mindmap")) void sync(); });
  // In einem anderen Fenster geändert, auch in „Mein Betrieb“: gleich nachsehen
  window.addEventListener("storage", (e) => { if (e.key === NEWS && syncing("mindmap")) void sync(); });
  let used = Date.now(), pulled = Date.now();
  for (const n of ["pointerdown", "pointermove", "keydown", "wheel"]) window.addEventListener(n, () => { used = Date.now(); }, { passive: true, capture: true });
  window.setInterval(() => {
    const now = Date.now(), m = memory(); if (document.visibilityState !== "visible" || job || !m.aktiv || m.aktiv === "-" || !syncing("mindmap")) return;
    if (now - pulled < (now - used > IDLE_AFTER ? PULL_IDLE : PULL)) return;
    pulled = now; void sync();
  }, 1000);
  void start();
  return {
    changed, leave, sync,
    async goTo(map, topic) {
      if (x.busy()) { x.toast("Das geht gerade nicht, solange du in einem gemeinsamen Raum bist.", true); return; }
      const go = async () => { try { await openMap(map); x.show(topic); } catch (e) { x.toast(reason(e), true); } };
      if (syncing("mindmap")) await go(); else askAccount("mindmap", () => { remember((n) => { n.aktiv = worth(x.doc()) ? "-" : ""; }); void go(); }, worth(x.doc()) ? "Die Mindmap, die hier gerade offen ist, bleibt auf diesem Gerät. Vor dem Wechsel wirst du gefragt." : "");
    },
    back(s) {
      const id = before.get(s), now = memory().aktiv; if (!id || id === now || !agreed("mindmap")) return;
      const d = x.doc(); if (now && now !== "-") { before.set(JSON.stringify(d), now); void put(now, parse(JSON.stringify(d))).catch(failed); }
      remember((n) => { n.aktiv = id; });
    },
  };
}
