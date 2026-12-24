/** Wünsche und Feedback der Lieferanten: Arten und Stände, gleich benannt im Konto und in der Verwaltung */
export interface Wish { id: string; kind: string; text: string; at: number; state: string; answer: string }
export const KINDS: Record<string, string> = { wunsch: "Änderungswunsch", zusatz: "Zusatzfunktion", feedback: "Feedback" };
export const STATES: Record<string, string> = { neu: "Neu", pruefung: "Wird geprüft", geplant: "Geplant", fertig: "Erledigt", nein: "Nicht geplant" };
/** So liest es der Lieferant; „Neu“ heißt für ihn, dass es angekommen ist */
export const stateFor = (w: Wish): string => (w.state === "neu" ? "Angekommen" : (STATES[w.state] ?? w.state));
export const isDone = (w: Wish): boolean => w.state === "fertig" || w.state === "nein";
