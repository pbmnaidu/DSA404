import { describe, expect, it } from "vitest";
import { CURATED_SHEETS, getProblemsForSheet, getSectionsForSheet } from "./sheets-data";
import { customSheetSections, validateCustomSheet, type CustomSheet } from "./custom-sheet-model";
import { problemResourceLabel } from "./resource-label";
import { reconcileCustomPlan } from "./custom-sheet-plan";
import type { Day, Problem } from "./types";

const sheet: CustomSheet = {
  id: "custom-test", name: "Interview", updatedAt: "2027-01-01",
  problems: [{ id: "one", name: "Two Sum", topic: "Arrays", pattern: "Hashing", difficulty: "Easy",
    platform: "LeetCode", link: "https://leetcode.com/problems/two-sum/", level: "Level 1" }],
};

describe("sheet workflows", () => {
  it("keeps every bundled source entry reachable", () => {
    expect(CURATED_SHEETS.some(s => s.id === "love_babbar")).toBe(false);
    for (const meta of CURATED_SHEETS) {
      const source = getProblemsForSheet(meta.id);
      const sections = getSectionsForSheet(meta.id);
      expect(sections.flatMap(s => s.problems).length).toBe(source.length);
      expect(meta.problemCount).toBe(source.length);
      expect(meta.topicCount).toBe(sections.length);
    }
  });
  it("validates and groups custom sheets", () => {
    expect(validateCustomSheet(sheet.name, sheet.problems)).toBeNull();
    expect(customSheetSections(sheet)[0].problems[0].name).toBe("Two Sum");
    expect(validateCustomSheet("", sheet.problems)).toBeTruthy();
    expect(validateCustomSheet("Test", [{ ...sheet.problems[0], link: "javascript:alert(1)" }])).toBeTruthy();
  });
  it("labels the actual resource host", () => {
    expect(problemResourceLabel("https://www.geeksforgeeks.org/problems/taking-input/1")).toBe("GeeksforGeeks Problem Page");
    expect(problemResourceLabel("https://leetcode.com.evil.example/")).toBe("Open resource");
  });
  it("preserves progress when a custom plan is refreshed", () => {
    const problem: Problem = { name: "Two Sum", difficulty: "Easy", platform: "LeetCode",
      link: sheet.problems[0].link, linkVerified: true, takeUForwardLink: null, estTime: 20, done: false, isHard: false };
    const day: Day = { id: "1", dayNumber: 1, date: "2027-01-01", topic: "Arrays", section: "Arrays",
      subtopics: [], problems: [problem], checklist: [], status: "pending", notes: "", revisionNotes: "", skipped: false };
    const old = { ...day, notes: "Remember hashing", problems: [{ ...problem, done: true, forReview: true }] };
    const updated = reconcileCustomPlan([day, { ...day, id: "2", problems: [{ ...problem, name: "Three Sum" }] }], [old]);
    expect(updated[0].problems[0].done).toBe(true);
    expect(updated[0].problems[0].forReview).toBe(true);
    expect(updated[0].notes).toBe("Remember hashing");
  });
});
