import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CLIPS, clipsFor } from "../src/videos/videos";
import { CMD_HELP_PLAN } from "../src/plan/cmdHelp";

describe("Erklärvideos", () => {
  it("jede Datei ist da, jede Kennung einmalig", () => {
    for (const c of CLIPS) for (const ext of ["mp4", "webp"]) expect(existsSync(`src/videos/${c.id}.${ext}`), `${c.id}.${ext}`).toBe(true);
    expect(new Set(CLIPS.map((c) => c.id)).size).toBe(CLIPS.length);
  });
  it("Befehle gibt es in der Hilfe der Leitungsplanung", () => {
    for (const c of CLIPS) for (const id of c.commands) expect(CMD_HELP_PLAN[id], id).toBeTruthy();
  });
  it("Hilfe zeigt das passende Video", () => {
    expect(clipsFor("pipe").map((c) => c.id)).toEqual(["laenge", "zoll"]);
    expect(clipsFor("building")).toEqual([]);
    expect(clipsFor(null).map((c) => c.area)).toEqual(["plan", "plan"]);
  });
  it("Sekunden stimmen mit der Datei überein", () => {
    for (const c of CLIPS) {
      const b = readFileSync(`src/videos/${c.id}.mp4`), i = b.indexOf("mvhd") + 4;
      expect(Math.round(b.readUInt32BE(i + 16) / b.readUInt32BE(i + 12)), c.id).toBe(c.seconds);
    }
  });
});
