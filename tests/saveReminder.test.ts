import { describe, expect, it } from "vitest";
import { REMIND_MS, due } from "../src/saveReminder";

describe("Speichern-Erinnerung", () => {
  it("erst nach 30 Minuten mit Änderungen", () => {
    expect(due({ dirty: true, since: 0 }, REMIND_MS - 1)).toBe(false);
    expect(due({ dirty: true, since: 0 }, REMIND_MS)).toBe(true);
  });
  it("ohne Änderungen nie", () => {
    expect(due({ dirty: false, since: 0 }, REMIND_MS * 5)).toBe(false);
  });
});
