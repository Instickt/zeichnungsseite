/**
 * Editor-Zustand: das aktuelle Projekt, die Auswahl und die Rückgängig-Historie.
 *
 * Jede Änderung läuft über `commit()`. Dabei wird vorher eine Kopie des Projekts
 * in die Historie gelegt – so funktionieren Rückgängig/Wiederholen für alles gleich.
 */
import { cloneProject, emptyProject, makeContour, makeHole, newId, type Project, type RefLine, type Shape, type SketchStroke } from "./model";
import { recognizeStroke } from "./recognize";

const MAX_HISTORY = 200;

export type Item = Shape | SketchStroke | RefLine;

export class Editor {
  project: Project = emptyProject();
  /** Hauptauswahl (zuletzt angetippt) – das Eigenschaftenfenster zeigt dieses Element. */
  selection: string | null = null;
  /** Alle ausgewählten Elemente (enthält die Hauptauswahl). Gruppen werden immer ganz ausgewählt. */
  selected: string[] = [];
  private undoStack: { project: Project; label: string }[] = [];
  private redoStack: { project: Project; label: string }[] = [];
  private listeners = new Set<() => void>();
  /** Änderungsverlauf (Bezeichnung + Zeit) für das Projektformat .bkbcadx. */
  log: { label: string; at: string }[] = [];
  private record(label: string): void {
    this.log.push({ label, at: new Date().toISOString() });
    if (this.log.length > 2000) this.log.shift();
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  notify(): void {
    for (const fn of this.listeners) fn();
  }

  /** Führt eine Änderung aus und macht sie rückgängig-fähig. */
  commit(label: string, change: (p: Project) => void): void {
    this.undoStack.push({ project: cloneProject(this.project), label });
    if (this.undoStack.length > MAX_HISTORY) this.undoStack.shift();
    this.redoStack = [];
    this.record(label);
    change(this.project);
    this.validateSelection();
    this.notify();
  }

  /**
   * Für Ziehen-Aktionen: einmal zu Beginn `beginLive()`, dann beliebig oft
   * direkt am Projekt ändern + `notify()`, am Ende `endLive()`. Ergibt EINEN Rückgängig-Schritt.
   */
  private liveSnapshot: Project | null = null;
  beginLive(): void {
    this.liveSnapshot = cloneProject(this.project);
  }
  endLive(label: string, changed: boolean): void {
    if (this.liveSnapshot && changed) {
      this.undoStack.push({ project: this.liveSnapshot, label });
      if (this.undoStack.length > MAX_HISTORY) this.undoStack.shift();
      this.redoStack = [];
      this.record(label);
    }
    this.liveSnapshot = null;
    this.notify();
  }
  cancelLive(): void {
    if (this.liveSnapshot) this.project = this.liveSnapshot;
    this.liveSnapshot = null;
    this.notify();
  }

  canUndo(): boolean {
    return this.undoStack.length > 0;
  }
  canRedo(): boolean {
    return this.redoStack.length > 0;
  }
  undoLabel(): string | null {
    return this.undoStack.at(-1)?.label ?? null;
  }
  redoLabel(): string | null {
    return this.redoStack.at(-1)?.label ?? null;
  }

  undo(): void {
    const entry = this.undoStack.pop();
    if (!entry) return;
    this.redoStack.push({ project: cloneProject(this.project), label: entry.label });
    this.record(`Rückgängig: ${entry.label}`);
    this.project = entry.project;
    this.validateSelection();
    this.notify();
  }

  redo(): void {
    const entry = this.redoStack.pop();
    if (!entry) return;
    this.undoStack.push({ project: cloneProject(this.project), label: entry.label });
    this.record(`Wiederholen: ${entry.label}`);
    this.project = entry.project;
    this.validateSelection();
    this.notify();
  }

  /** Ersetzt das ganze Projekt (z. B. nach dem Öffnen einer Datei). */
  load(project: Project, log: { label: string; at: string }[] = []): void {
    // ältere Daten ohne Hilfslinien
    if (!Array.isArray(project.lines)) project.lines = [];
    this.project = project;
    this.log = log;
    this.undoStack = [];
    this.redoStack = [];
    this.selection = null;
    this.selected = [];
    this.notify();
  }

  /** Ein Element auswählen (bei Gruppen die ganze Gruppe); null hebt die Auswahl auf. */
  select(id: string | null): void {
    this.selection = id && this.findItem(id) ? id : null;
    this.selected = this.selection ? this.withGroups([this.selection]) : [];
    this.notify();
  }

  /** Strg-Klick: Element (bzw. seine Gruppe) zur Auswahl hinzufügen oder entfernen. */
  toggleSelect(id: string): void {
    if (!this.findItem(id)) return;
    const members = this.withGroups([id]);
    if (this.selected.includes(id)) {
      this.selected = this.selected.filter((x) => !members.includes(x));
      if (this.selection && !this.selected.includes(this.selection)) this.selection = this.selected.at(-1) ?? null;
    } else {
      this.selected = [...this.selected, ...members.filter((x) => !this.selected.includes(x))];
      this.selection = id;
    }
    this.notify();
  }

  /** Mehrere Elemente auswählen (z. B. Auswahlrahmen). `add` = zur bestehenden Auswahl hinzufügen. */
  selectMany(ids: string[], add = false): void {
    const base = add ? this.selected : [];
    const all = this.withGroups([...base, ...ids.filter((x) => this.findItem(x))]);
    this.selected = all;
    this.selection = ids.filter((x) => all.includes(x)).at(-1) ?? all.at(-1) ?? null;
    this.notify();
  }

  isSelected(id: string): boolean {
    return this.selected.includes(id);
  }

  /** Alle Elemente der Platte (Skizze, Formen, Hilfslinien). */
  allItems(): Item[] {
    return [...this.project.shapes, ...this.project.sketch, ...(this.project.lines ?? [])];
  }

  /** Erweitert eine Liste um alle Mitglieder der betroffenen Gruppen. */
  withGroups(ids: string[]): string[] {
    const groups = new Set(ids.map((x) => this.findItem(x)?.group).filter((g): g is string => !!g));
    const out = [...new Set(ids)];
    if (groups.size) for (const it of this.allItems()) if (it.group && groups.has(it.group) && !out.includes(it.id)) out.push(it.id);
    return out;
  }

  findItem(id: string | null): Item | undefined {
    if (!id) return undefined;
    return this.project.shapes.find((s) => s.id === id) ?? this.project.sketch.find((s) => s.id === id) ?? (this.project.lines ?? []).find((s) => s.id === id);
  }

  selectedItems(): Item[] {
    return this.selected.map((x) => this.findItem(x)).filter((x): x is Item => !!x);
  }

  /** Fixierte Elemente in der Auswahl. */
  lockedSelected(): Item[] {
    return this.selectedItems().filter((x) => x.locked);
  }

  /** Löscht die Auswahl. Fixierte Elemente bleiben stehen (Rückgabe: Anzahl übersprungen). */
  deleteSelected(): number {
    const items = this.selectedItems();
    const ids = new Set(items.filter((x) => !x.locked).map((x) => x.id));
    const skipped = items.length - ids.size;
    if (!ids.size) { if (skipped) this.notify(); return skipped; }
    this.commit(ids.size > 1 ? `${ids.size} Elemente löschen` : "Löschen", (p) => {
      p.shapes = p.shapes.filter((s) => !ids.has(s.id));
      p.sketch = p.sketch.filter((s) => !ids.has(s.id));
      p.lines = p.lines.filter((s) => !ids.has(s.id));
    });
    return skipped;
  }

  /** Auswahl zu einer Gruppe zusammenfassen (mindestens zwei Elemente). Bestehende Gruppen gehen in der neuen auf. */
  groupSelected(): boolean {
    const ids = this.selected.filter((x) => this.findItem(x));
    if (ids.length < 2) return false;
    const gid = newId("g");
    this.commit(`${ids.length} Elemente gruppieren`, (p) => {
      for (const it of [...p.shapes, ...p.sketch, ...p.lines]) if (ids.includes(it.id)) it.group = gid;
    });
    return true;
  }

  /** Gruppen der Auswahl auflösen. */
  ungroupSelected(): boolean {
    const groups = new Set(this.selectedItems().map((x) => x.group).filter((g): g is string => !!g));
    if (!groups.size) return false;
    this.commit(groups.size > 1 ? `${groups.size} Gruppen auflösen` : "Gruppe auflösen", (p) => {
      for (const it of [...p.shapes, ...p.sketch, ...p.lines]) if (it.group && groups.has(it.group)) delete it.group;
    });
    return true;
  }

  /** Auswahl fixieren (true) oder Fixierung aufheben (false). */
  setLocked(locked: boolean): boolean {
    const ids = this.selected.filter((x) => !!this.findItem(x)?.locked !== locked);
    if (!ids.length) return false;
    this.commit(locked ? (ids.length > 1 ? `${ids.length} Elemente fixieren` : "Fixieren") : (ids.length > 1 ? `Fixierung von ${ids.length} Elementen aufheben` : "Fixierung aufheben"), (p) => {
      for (const it of [...p.shapes, ...p.sketch, ...p.lines]) if (ids.includes(it.id)) { if (locked) it.locked = true; else delete it.locked; }
    });
    return true;
  }

  /** Nummer einer Gruppe in Reihenfolge des ersten Auftretens (1, 2, …). */
  groupNumber(gid: string): number {
    const seen: string[] = [];
    for (const it of this.allItems()) if (it.group && !seen.includes(it.group)) seen.push(it.group);
    return seen.indexOf(gid) + 1;
  }

  /**
   * Erkennt alle noch nicht erkannten Skizzenstriche und legt Vorschläge an.
   * Die Skizze selbst bleibt unverändert. Rückgabe: Anzahl Vorschläge + Gründe für Fehlschläge.
   */
  recognizeSketch(roundStep = 1): { created: number; failed: string[] } {
    const todo = this.project.sketch.filter((s) => !s.recognized);
    const failed: string[] = [];
    let created = 0;
    if (todo.length === 0) return { created, failed };
    this.commit("Skizze erkennen", (p) => {
      for (const st of p.sketch.filter((s) => !s.recognized)) {
        st.recognized = true;
        const r = recognizeStroke(st.points, roundStep);
        if (r.kind === "none") {
          failed.push(r.reason);
          continue;
        }
        const shape = r.kind === "circle" ? makeHole(r.center, r.diameter, "suggestion") : makeContour(r.points, true, "suggestion");
        shape.note = r.note;
        shape.sourceIds = [st.id];
        p.shapes.push(shape);
        created++;
      }
    });
    return { created, failed };
  }

  /** Übernimmt einen Vorschlag: er wird zu normaler Geometrie, Maße bleiben „geschätzt“. */
  acceptSuggestion(id: string): void {
    this.commit("Vorschlag übernehmen", (p) => {
      const s = p.shapes.find((x) => x.id === id);
      if (s && s.origin === "suggestion") s.origin = "user";
    });
  }

  acceptAllSuggestions(): void {
    this.commit("Alle Vorschläge übernehmen", (p) => {
      for (const s of p.shapes) if (s.origin === "suggestion") s.origin = "user";
    });
  }

  rejectSuggestion(id: string): void {
    this.commit("Vorschlag verwerfen", (p) => {
      p.shapes = p.shapes.filter((x) => !(x.id === id && x.origin === "suggestion"));
    });
  }

  rejectAllSuggestions(): void {
    this.commit("Alle Vorschläge verwerfen", (p) => {
      p.shapes = p.shapes.filter((x) => x.origin !== "suggestion");
    });
  }

  private validateSelection(): void {
    this.selected = this.selected.filter((x) => this.findItem(x));
    if (this.selection && !this.findItem(this.selection)) this.selection = this.selected.at(-1) ?? null;
    if (this.selection && !this.selected.includes(this.selection)) this.selected.push(this.selection);
  }
}
