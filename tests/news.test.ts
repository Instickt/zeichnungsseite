import { describe, expect, it } from "vitest";
import { HOTFIX, NEWS, formatNewsDate, latestNews, type NewsItem } from "../src/home/news";

describe("Was ist neu?", () => {
  it("zeigt immer die zwei neuesten", () => {
    const base: NewsItem = { ...NEWS[0] };
    const items = [{ ...base, title: "alt", date: "2026-01-01" }, { ...base, title: "neu", date: "2026-12-20" }, { ...base, title: "mittel", date: "2026-06-01" }];
    expect(latestNews(items).map((x) => x.title)).toEqual(["neu", "mittel"]);
    expect(latestNews().length).toBe(2);
  });
  it("nie etwas über den Betreiber", () => expect(JSON.stringify([NEWS, HOTFIX])).not.toMatch(/betreiber|aufsicht|sperrliste/i));
  it("Datum deutsch", () => expect(formatNewsDate("2026-12-15")).toBe("15.12.2026"));
});
