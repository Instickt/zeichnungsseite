/**
 * Mindmap im Konto: sichert nach jeder Änderung und holt den neuesten Stand, wenn man zurückkommt.
 * Auf dem Gerät liegt weiter genau eine Mindmap (Autospeicher). `aktiv` sagt, welche aus dem Konto das ist.
 * Nichts wird still überschrieben: Haben zwei Geräte gleichzeitig geändert, bleibt die Fassung von hier als Kopie daneben.
 */
import { account, accountPossible, agreed, list, memory, NoAccount, otherAccount, reachable, reason, remember, stop, syncing, when, type AccountItem, type AccountList } from "../account";
import { accountDialog, actions, askAccount, button, choose, closeAccountDialog, el } from "../accountUi";
import { checksum } from "../plan/appSync";
import { applyTicks, count, parse, serialize, type StrukturDoc, type Ticks } from "./model";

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
const PULL = 60_000;
const data = (d: StrukturDoc): unknown => JSON.parse(serialize(d));
/** Bis wohin dieses Gerät Änderungen von der Tafel kennt. Eine ältere Fassung kannte nur den Stand, noch keine neuen Tage und Personen: dann von vorn. */
const known = (s: { haken?: string; v?: number } | undefined): string => (s?.v === 2 ? s.haken ?? "" : "");
const worth = (d: StrukturDoc) => count(d.root) > 1;

export function setupMapSync(x: MapHooks, delay = 1500): MapSync {
  let timer = 0, job: Promise<void> | null = null, again = false, told = false;
  /** Rückgängig-Stand → Mindmap, zu der er gehört */
  const before = new Map<string, string>();
  const show = (state: "aus" | "an" | "wartet") => { x.button.classList.toggle("konto-an", state === "an"); x.button.classList.toggle("konto-wartet", state === "wartet"); x.button.title = state === "aus" ? "Mindmap im Konto von „Mein Betrieb“ speichern und auf jedem Gerät öffnen" : state === "an" ? "Im Konto gespeichert. Antippen zeigt alle deine Mindmaps." : "Wird im Konto gesichert, sobald es erreichbar ist."; const where = document.querySelector("#sm-ort"); if (where) where.textContent = state === "aus" ? "Daten bleiben auf diesem Gerät" : "Mindmap liegt in deinem Konto"; };
  const failed = (e: unknown) => {
    if (e instanceof NoAccount) { if (!told) x.toast(reason(e), true); told = true; }
    show("wartet");
  };
  /** Sichert einen Stand unter seiner Kennung. */
  const put = async (id: string, d: StrukturDoc): Promise<void> => {
    const m = memory(), was = m.stand[id], body = data(d), sum = checksum(body); if (was?.sum === sum) return;
    const name = `${d.root.text.trim() || "Mindmap"}${was?.zusatz ?? ""}`, r = await account({ art: "sichern", was: "mindmap", id, basis: was?.am ?? "", name, daten: body, haken: known(was), verschieben: true });
    if (typeof r.am === "string") { const am = r.am; remember((n) => { n.stand[id] = { ...n.stand[id], am, sum }; }); if (r.haken) again = true; return; } // abgehakte Aufgaben warten: gleich abholen
    if (r.weg) { // anderswo gelöscht: hier bleibt sie, aber nur auf dem Gerät
      remember((n) => { delete n.stand[id]; if (n.aktiv === id) n.aktiv = "-"; }); x.toast("Diese Mindmap wurde im Konto gelöscht. Sie liegt jetzt nur noch auf diesem Gerät."); return;
    }
    const other = (r.anders as { am: string; daten: unknown } | undefined); if (!other) throw new Error("konto");
    if (checksum(other.daten) === sum) { remember((n) => { n.stand[id] = { ...n.stand[id], am: other.am, sum }; }); return; }
    // Zwei Geräte haben geändert: die Fassung von hier bekommt eine eigene Kennung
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
      const id = m.aktiv, was = m.stand[id], sum = checksum(data(d));
      if (!was || was.sum !== sum) await put(id, d);
      else {
        const { eintrag } = await account({ art: "hole", id, wem: m.wem }) as { eintrag: { am: string; daten: unknown; haken?: Ticks } };
        const next = eintrag.am !== was.am ? parse(JSON.stringify(eintrag.daten)) : parse(JSON.stringify(data(x.doc()))), before = checksum(data(next)), ticks = applyTicks(next.root, eintrag.haken, known(was));
        if ((eintrag.am !== was.am || ticks.changed) && !x.busy() && memory().aktiv === id && checksum(data(x.doc())) === was.sum) {
          x.take(next); if (ticks.changed) again = true; // der neue Stand kommt gleich zurück ins Konto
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
    if (memory().aktiv === id) { closeAccountDialog(); return; }
    const { eintrag } = await account({ art: "hole", id }) as { eintrag: AccountItem & { daten: unknown; haken?: Ticks } };
    if (!(await keepOwn())) return;
    const next = parse(JSON.stringify(eintrag.daten)), sum = checksum(data(next)), ticks = applyTicks(next.root, eintrag.haken, "");
    x.open(next, eintrag.name); // ruft leave() für die bisherige auf
    remember((n) => { n.aktiv = id; n.stand[id] = { ...n.stand[id], am: eintrag.am, sum, haken: ticks.until, v: 2 }; });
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
  const start = async (): Promise<void> => {
    const q = new URLSearchParams(location.search), want = q.get("konto"), topic = q.get("thema") ?? "";
    if (want) { q.delete("konto"); q.delete("thema"); history.replaceState(null, "", `${location.pathname}${q.size ? `?${q}` : ""}${location.hash}`); }
    if (!accountPossible()) return;
    if (!reachable()) { x.button.hidden = false; show(agreed("mindmap") ? "wartet" : "aus"); return; } // Windows-Programm ohne Code
    // Nur der Shop weiß, ob das Konto die App hat. Ohne sie bleibt der Knopf weg.
    let l: AccountList;
    try { l = await list(); } catch (e) { x.button.hidden = !agreed("mindmap"); if (agreed("mindmap")) failed(e); return; }
    if (agreed("mindmap") && memory().wem !== l.ich) otherAccount(); // jemand anders ist angemeldet: nichts mischen
    x.button.hidden = false;
    if (!want) { show(agreed("mindmap") ? "an" : "aus"); await sync(); return; }
    const go = async () => {
      show("an"); document.querySelector<HTMLDialogElement>("#sm-new-dialog")?.close();
      try { if (want !== "neu") { await openMap(want); if (topic) x.show(topic); } else if (await keepOwn()) x.newMap(); } catch (e) { x.toast(reason(e), true); }
    };
    if (agreed("mindmap")) { await go(); return; }
    // Auch aus der App wird erst gefragt, denn die Adresse kann jeder verlinken. Was hier schon liegt, bleibt auf dem Gerät.
    show("aus"); document.querySelector<HTMLDialogElement>("#sm-new-dialog")?.close();
    askAccount("mindmap", () => { remember((n) => { n.aktiv = worth(x.doc()) ? "-" : ""; }); void go(); }, worth(x.doc()) ? "Die Mindmap, die hier gerade offen ist, bleibt auf diesem Gerät. Vor dem Wechsel wirst du gefragt." : "");
  };
  document.addEventListener("visibilitychange", () => { if (agreed("mindmap") && (document.visibilityState === "visible" || x.button.classList.contains("konto-wartet"))) void sync(); });
  window.addEventListener("online", () => { if (agreed("mindmap")) void sync(); });
  window.setInterval(() => { if (document.visibilityState === "visible" && syncing("mindmap")) void sync(); }, PULL);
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
