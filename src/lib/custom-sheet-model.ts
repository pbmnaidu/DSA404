import type { CoreSection, MasterProblem } from "./master-problems";
import type { Difficulty } from "./types";

export interface CustomSheet {
  id: string;
  name: string;
  problems: MasterProblem[];
  updatedAt: string;
}

export function customSheetSections(sheet: CustomSheet): CoreSection[] {
  const groups = new Map<string, MasterProblem[]>();
  for (const problem of sheet.problems) {
    const topic = problem.topic?.trim() || "General";
    groups.set(topic, [...(groups.get(topic) || []), problem]);
  }
  return [...groups].map(([topic, problems], index) => ({
    topicNo: index + 1,
    topic,
    subtopics: [...new Set(problems.map(p => p.pattern).filter(Boolean))],
    problems,
  }));
}

export function validateCustomSheet(name: string, problems: MasterProblem[]): string | null {
  if (!name.trim() || name.trim().length > 80) return "Enter a sheet name of up to 80 characters.";
  if (!problems.length || problems.length > 500) return "Add between 1 and 500 problems.";
  for (const p of problems) {
    if (!p.name.trim() || !p.topic?.trim()) return "Every problem needs a title and topic.";
    if (!["Easy", "Medium", "Hard"].includes(p.difficulty as Difficulty)) return "Select a valid difficulty.";
    try {
      const url = new URL(p.link);
      if (!["https:", "http:"].includes(url.protocol)) return "Use HTTP or HTTPS problem links.";
    } catch { return "Enter a valid URL for every problem."; }
  }
  if (new Set(problems.map(p => p.id)).size !== problems.length) return "Problem IDs must be unique.";
  return null;
}
