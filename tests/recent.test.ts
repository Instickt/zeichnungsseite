import { expect, test } from "vitest";
import { RecentList } from "../src/recent";
test("zuletzt benutzte zuerst, Rest in ursprünglicher Reihenfolge", () => {
  const r = new RecentList();
  r.touch("b"); r.touch("d"); r.touch("b");
  expect(r.sort(["a", "b", "c", "d", "e"], (x) => x)).toEqual(["b", "d", "a", "c", "e"]);
  expect(r.touch("b")).toBe(false);
  expect(r.touch("a")).toBe(true);
  expect(r.rank("a")).toBe(0);
  expect(r.rank("zz")).toBe(Infinity);
});
