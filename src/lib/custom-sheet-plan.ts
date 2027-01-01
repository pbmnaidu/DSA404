import type { Day, Problem } from "./types";

// Refresh an edited sheet while retaining matching learner progress and notes.
export function reconcileCustomPlan(fresh: Day[], previous: Day[]): Day[] {
  const oldProblems = new Map<string, Problem>();
  const oldDays = new Map<string, Day>();
  for (const day of previous) for (const problem of day.problems) {
    const key = problem.name.trim().toLowerCase();
    oldProblems.set(key, problem);
    oldDays.set(key, day);
  }
  const freshNames = fresh.flatMap(d => d.problems.map(p => p.name.trim().toLowerCase()));
  const oldNames = previous.flatMap(d => d.problems.map(p => p.name.trim().toLowerCase()));
  const sameNames = freshNames.length === oldNames.length && freshNames.every((n, i) => n === oldNames[i]);
  // Keep schedule edits and notes when the problem list is unchanged.
  if (sameNames) {
    const latest = new Map(fresh.flatMap(d => d.problems.map(p => [p.name.trim().toLowerCase(), p] as const)));
    return previous.map(d => ({ ...d, problems: d.problems.map(p => ({ ...p, ...latest.get(p.name.trim().toLowerCase()), done: p.done, forReview: p.forReview, completedAt: p.completedAt })) }));
  }
  const usedDays = new Set<string>();
  return fresh.map(day => {
    let notes = "";
    const problems = day.problems.map(p => {
      const key = p.name.trim().toLowerCase();
      const old = oldProblems.get(key);
      const oldDay = oldDays.get(key);
      if (oldDay && !usedDays.has(oldDay.id)) {
        usedDays.add(oldDay.id);
        if (oldDay.notes) notes += (notes ? "\n" : "") + oldDay.notes;
      }
      return old ? { ...p, done: old.done, forReview: old.forReview, completedAt: old.completedAt } : p;
    });
    return { ...day, problems, notes };
  });
}
