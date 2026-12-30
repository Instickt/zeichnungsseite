/** Planungs-Editor: Projektzustand, Auswahl und Rückgängig/Wiederholen. */
import { customerOf, emptyCustomer, type CustomerLink } from "./customerPage";
import type { PlanElement, PlanPage, PlanProject } from "./model";

interface Snapshot {
  /** Eingaben aus demselben Fenster, die zusammen ein Schritt sind */
  group?: object;
  project: PlanProject;
  label: string;
  /** Stand der fremden Änderungen (gemeinsamer Raum) zu diesem Zeitpunkt */
  rev: number;
}

const LIMIT = 200;

export class PlanEditor {
  project: PlanProject;
  /** Hintergrundbilder (Originale) – nicht Teil der Rückgängig-Schritte, werden nur ergänzt */
  assets: Record<string, string>;
  selection: string | null = null;
  /** Mehrfachauswahl (Rahmen oder Strg + Klick); leer = nur `selection` */
  multi: string[] = [];
  /** `multi` zum schnellen Nachsehen (bei tausenden ausgewählten Elementen) */
  private multiSet: { of: string[]; ids: Set<string> } = { of: [], ids: new Set() };
  private undoStack: Snapshot[] = [];
  private redoStack: Snapshot[] = [];
  private live: PlanProject | null = null;
  private liveRev = 0;
  /** gemeinsamer Raum: zählt fremde Änderungen */
  private rev = 0;
  /**
   * gemeinsamer Raum: alten Stand um die seither gekommenen fremden Änderungen ergänzen. So nimmt
   * „Rückgängig“ nur die eigenen Schritte zurück und nie die Arbeit der anderen.
   */
  rebase: ((old: PlanProject, fromRev: number) => PlanProject) | null = null;
  /** nur ansehen: liefert true, wenn eine Änderung den gemeinsamen Inhalt betrifft und verworfen werden soll */
  guard: ((before: PlanProject, after: PlanProject) => boolean) | null = null;
  /** Team der Betriebs-App: liefert true, wenn der Mitarbeiter das nicht ändern darf */
  teamGuard: ((before: PlanProject, after: PlanProject) => boolean) | null = null;
  private blocked(a: PlanProject, b: PlanProject): boolean { return !!this.guard?.(a, b) || !!this.teamGuard?.(a, b); }
  /** räumt nach jeder Änderung auf, bevor der Schritt feststeht (Leitungen über mehrere Geschosse) */
  tidy: ((p: PlanProject, before: PlanProject | null) => void) | null = null;
  private listeners: (() => void)[] = [];

  constructor(project: PlanProject, assets: Record<string, string> = {}) {
    this.project = project;
    this.assets = assets;
  }

  onChange(fn: () => void): void {
    this.listeners.push(fn);
  }
  notify(): void {
    for (const l of this.listeners) l();
  }

  get page(): PlanPage {
    return this.project.pages.find((p) => p.id === this.project.activePageId) ?? this.project.pages[0];
  }

  findElement(id: string | null): PlanElement | undefined {
    return id ? this.page.elements.find((e) => e.id === id) : undefined;
  }

  /** Ändert das Projekt als ein Rückgängig-Schritt. Gleiche `group` direkt hintereinander gehört zum selben Schritt. */
  commit(label: string, fn: (p: PlanProject) => void, group?: object): void {
    const before = structuredClone(this.project);
    fn(this.project);
    this.tidy?.(this.project, before);
    if (this.blocked(before, this.project)) { this.project = before; this.validateSelection(); this.notify(); return; }
    if (!group || this.undoStack.at(-1)?.group !== group) this.undoStack.push({ project: before, label, rev: this.rev, group });
    if (this.undoStack.length > LIMIT) this.undoStack.shift();
    this.redoStack = [];
    this.validateSelection();
    this.notify();
  }

  /** Für Ziehen: Zustand vorher merken, am Ende einen Schritt anlegen. */
  beginLive(): void {
    this.live = structuredClone(this.project);
    this.liveRev = this.rev;
  }
  endLive(label: string, changed: boolean): void {
    if (this.live && changed) this.tidy?.(this.project, this.live);
    if (this.live && changed && this.blocked(this.live, this.project)) this.project = this.live;
    else if (this.live && changed) {
      this.undoStack.push({ project: this.live, label, rev: this.liveRev });
      this.redoStack = [];
    }
    this.live = null;
    this.notify();
  }
  cancelLive(): void {
    if (this.live) this.project = this.current(this.live, this.liveRev);
    this.live = null;
    this.notify();
  }

  canUndo(): boolean { return this.undoStack.length > 0; }
  canRedo(): boolean { return this.redoStack.length > 0; }
  undoLabel(): string { return this.undoStack[this.undoStack.length - 1]?.label ?? ""; }
  /** `group` des letzten Schritts: So nimmt ein Fenster nur seine eigenen Schritte zurück */
  undoGroup(): object | undefined { return this.undoStack.at(-1)?.group; }
  redoLabel(): string { return this.redoStack[this.redoStack.length - 1]?.label ?? ""; }

  private current(p: PlanProject, rev: number): PlanProject {
    if (rev === this.rev) return p;
    if (this.rebase) return this.rebase(p, rev);
    const late = this.outer.filter((o) => o.rev > rev); if (!late.length) return p;
    const q = structuredClone(p); for (const o of late) o.run(q); return q;
  }
  /** Änderungen von außen (Gebäudeplanung), jede mit ihrem Stand */
  private outer: { rev: number; run: (p: PlanProject) => void }[] = [];
  /** Änderung aus der Gebäudeplanung: kein eigener Schritt. „Rückgängig“ trägt sie in alte Stände nach, `run` muss dafür auch auf älteren Ständen passen. */
  fromOutside(change: (p: PlanProject) => void): void {
    const run = (p: PlanProject) => { change(p); this.tidy?.(p, null); };
    run(this.project); this.rev++; const old = Math.min(this.rev, ...[...this.undoStack, ...this.redoStack].map((s) => s.rev)); this.outer = [...this.outer.filter((o) => o.rev > old), { rev: this.rev, run }];
    this.validateSelection(); this.notify();
  }
  /** wie oft ein anderes Projekt geladen wurde */
  loads = 0;
  /** gerade wird etwas gezogen */
  get moving(): boolean { return this.live !== null; }
  /** Der Link zur Kundenseite besteht auf dem Server weiter: Rückgängig darf ihn nicht vergessen */
  private keepLink(p: PlanProject): PlanProject {
    const link = this.project.customer?.link ?? null, app = this.project.appPlan;
    if (p.appPlan !== app) { p = { ...p, appPlan: app }; if (!app) delete p.appPlan; }
    p = this.keepFill(p);
    return (p.customer?.link ?? null) === link ? p : { ...p, customer: { ...(p.customer ?? emptyCustomer()), link } };
  }
  /** Was im Shop-Warenkorb liegt, macht Rückgängig auch nicht rückgängig */
  private keepFill(p: PlanProject): PlanProject {
    const { cartFill } = this.project; if (p.cartFill === cartFill) return p;
    p = { ...p, cartFill }; if (!cartFill) delete p.cartFill; return p;
  }
  /** Letzte Füllung vom Warenkorb merken, ohne einen Rückgängig-Schritt anzulegen */
  setCartFill(id: string): void { this.project.cartFill = id; this.notify(); }
  /** Link zur Kundenseite merken, ohne einen Rückgängig-Schritt anzulegen */
  setCustomerLink(link: CustomerLink | null): void {
    this.project.customer = { ...customerOf(this.project), link };
    this.notify();
  }
  /** Zuordnung in der Betriebs-App merken, ohne einen Rückgängig-Schritt anzulegen */
  setAppPlan(id: string | null): void {
    if (id) this.project.appPlan = id; else delete this.project.appPlan;
    this.notify();
  }
  /** Stand von außen (gemeinsamer Raum): Rückgängig-Schritte bleiben und werden beim Benutzen ergänzt */
  replace(project: PlanProject, foreign: boolean): void {
    this.project = this.keepFill(project);
    if (foreign) this.rev++;
    this.validateSelection();
    this.notify();
  }

  undo(): void {
    if (this.guard) return;
    const e = this.undoStack.pop();
    if (!e) return;
    this.redoStack.push({ project: structuredClone(this.project), label: e.label, rev: this.rev });
    this.project = this.keepLink(this.current(e.project, e.rev));
    this.validateSelection();
    this.notify();
  }
  redo(): void {
    if (this.guard) return;
    const e = this.redoStack.pop();
    if (!e) return;
    this.undoStack.push({ project: structuredClone(this.project), label: e.label, rev: this.rev });
    this.project = this.keepLink(this.current(e.project, e.rev));
    this.validateSelection();
    this.notify();
  }

  /** Lädt ein anderes Projekt (Verlauf wird geleert). */
  load(project: PlanProject, assets: Record<string, string>): void {
    this.loads++;
    this.project = project;
    this.assets = assets;
    this.undoStack = [];
    this.redoStack = [];
    this.live = null;
    this.outer = [];
    this.rev = 0;
    this.selection = null;
    this.multi = [];
    this.notify();
  }

  select(id: string | null): void {
    if (this.selection === id && !this.multi.length) return;
    this.selection = id;
    this.multi = [];
    this.notify();
  }

  /** Alle ausgewählten Elemente. */
  selectedIds(): string[] {
    return this.multi.length ? [...this.multi] : this.selection ? [this.selection] : [];
  }
  isSelected(id: string): boolean {
    if (!this.multi.length) return this.selection === id;
    if (this.multiSet.of !== this.multi) this.multiSet = { of: this.multi, ids: new Set(this.multi) };
    return this.multiSet.ids.has(id);
  }
  /** Mehrere auswählen; ein Element = normale Einzelauswahl (mit Eigenschaften). */
  selectMany(ids: string[]): void {
    const u = [...new Set(ids)];
    if (u.length <= 1) { this.select(u[0] ?? null); return; }
    this.selection = null;
    this.multi = u;
    this.notify();
  }
  /** Strg + Klick: Element zur Auswahl hinzufügen oder herausnehmen. */
  toggle(id: string): void {
    const cur = this.selectedIds();
    this.selectMany(cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]);
  }

  private validateSelection(): void {
    if (this.selection && !this.findElement(this.selection)) this.selection = null;
    if (this.multi.length) { const here = new Set(this.page.elements.map((e) => e.id)); this.multi = this.multi.filter((id) => here.has(id)); }
    if (this.multi.length === 1) { this.selection = this.multi[0]; this.multi = []; }
  }
}
