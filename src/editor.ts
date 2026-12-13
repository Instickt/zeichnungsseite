/**
 * Editor-Zustand: das aktuelle Projekt, die Auswahl und die Rückgängig-Historie.
 *
 * Jede Änderung läuft über `commit()`. Dabei wird vorher eine Kopie des Projekts
 * in die Historie gelegt – so funktionieren Rückgängig/Wiederholen für alles gleich.
 */
import { cloneProject, emptyProject, makeContour, makeHole, type Project, type Shape, type SketchStroke } from "./model";
import { recognizeStroke } from "./recognize";

const MAX_HISTORY = 200;

export type Item = Shape | SketchStroke;

export class Editor {
  project: Project = emptyProject();
  selection: string | null = null;
  /** Mehrfachauswahl (alle ausgewählten ids inkl. `selection`); leer = Einzelauswahl */
  multi: string[] = [];
  private undoStack: { project: Project; label: string }[] = [];
  private redoStack: { project: Project; label: string }[] = [];
  private listeners = new Set<() => void>();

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
    this.project = entry.project;
    this.validateSelection();
    this.notify();
  }

  redo(): void {
    const entry = this.redoStack.pop();
    if (!entry) return;
    this.undoStack.push({ project: cloneProject(this.project), label: entry.label });
    this.project = entry.project;
    this.validateSelection();
    this.notify();
  }

  /** Ersetzt das ganze Projekt (z. B. nach dem Öffnen einer Datei). */
  load(project: Project): void {
    this.project = project;
    this.undoStack = [];
    this.redoStack = [];
    this.selection = null;
    this.multi = [];
    this.notify();
  }

  select(id: string | null): void {
    this.selection = id;
    this.multi = [];
    this.notify();
  }

  /** Mehrere Elemente auswählen; `primary` ist das zuletzt angeklickte. */
  selectMany(ids: string[], primary: string | null = ids[0] ?? null): void {
    const uniq = [...new Set(ids)];
    this.selection = primary && uniq.includes(primary) ? primary : uniq[0] ?? null;
    this.multi = uniq.length > 1 ? uniq : [];
    this.notify();
  }

  /** Alle ausgewählten ids (Einzel- oder Mehrfachauswahl). */
  selectedIds(): string[] {
    return this.multi.length ? [...this.multi] : this.selection ? [this.selection] : [];
  }

  isSelected(id: string): boolean {
    return this.multi.length ? this.multi.includes(id) : this.selection === id;
  }

  /** Gruppe, zu der ein Element gehört. */
  groupOf(id: string | null): { id: string; members: string[] } | undefined {
    if (!id) return undefined;
    return (this.project.groups ?? []).find((g) => g.members.includes(id));
  }

  /** Antippen mit Umschalt/Strg: Element (bzw. seine Gruppe) zur Auswahl hinzufügen oder entfernen. */
  toggleSelect(id: string): void {
    const ids = this.groupOf(id)?.members ?? [id];
    const cur = this.selectedIds();
    const allIn = ids.every((x) => cur.includes(x));
    const next = allIn ? cur.filter((x) => !ids.includes(x)) : [...cur, ...ids];
    this.selectMany(next, allIn ? next.at(-1) ?? null : id);
  }

  findItem(id: string | null): Item | undefined {
    if (!id) return undefined;
    return this.project.shapes.find((s) => s.id === id) ?? this.project.sketch.find((s) => s.id === id);
  }

  deleteSelected(): void {
    const ids = this.selectedIds().filter((id) => this.findItem(id));
    if (!ids.length) return;
    this.commit(ids.length > 1 ? `${ids.length} Elemente löschen` : "Löschen", (p) => {
      p.shapes = p.shapes.filter((s) => !ids.includes(s.id));
      p.sketch = p.sketch.filter((s) => !ids.includes(s.id));
    });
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
    // Gruppen bereinigen (gelöschte Mitglieder, Gruppen mit nur einem Element)
    if (this.project.groups) {
      const ids = new Set(this.project.shapes.map((s) => s.id));
      this.project.groups = this.project.groups.map((g) => ({ ...g, members: g.members.filter((m) => ids.has(m)) })).filter((g) => g.members.length > 1);
    }
    this.multi = this.multi.filter((id) => this.findItem(id));
    if (this.multi.length < 2) this.multi = [];
    if (this.selection && !this.findItem(this.selection)) this.selection = this.multi[0] ?? null;
  }
}
