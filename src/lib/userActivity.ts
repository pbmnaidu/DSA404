// src/lib/userActivity.ts
import { todayIso, isDayComplete, diffDays } from "./plan";
import type { Day } from "./types";

function getLastActiveKey(uid?: string) {
  return uid ? `dsa_last_active_date_${uid}` : "dsa_last_active_date";
}

/** Record today as active in localStorage */
export function recordActivity(uid?: string): void {
  if (typeof window === "undefined") return;
  const today = todayIso();
  localStorage.setItem(getLastActiveKey(uid), today);
}

/** Get the days of inactivity since last recorded visit or last solved problem */
export function getInactivityDays(
  days: Day[],
  uid?: string
): {
  daysInactive: number;
  isLongAbsence: boolean;
  lastActiveDateStr: string | null;
} {
  const today = todayIso();
  const todayMs = new Date(`${today}T00:00:00Z`).getTime();

  let lastActiveDateStr: string | null = null;
  if (typeof window !== "undefined") {
    lastActiveDateStr = localStorage.getItem(getLastActiveKey(uid));
  }

  // Also check days array for latest solved problem date
  for (const d of days) {
    if (d.problems.some((p) => p.done)) {
      if (!lastActiveDateStr || d.date > lastActiveDateStr) {
        lastActiveDateStr = d.date;
      }
    }
  }

  if (!lastActiveDateStr) {
    return { daysInactive: 0, isLongAbsence: false, lastActiveDateStr: null };
  }

  const lastMs = new Date(`${lastActiveDateStr}T00:00:00Z`).getTime();
  const diffDaysCount = Math.max(0, Math.floor((todayMs - lastMs) / (1000 * 60 * 60 * 24)));

  return {
    daysInactive: diffDaysCount,
    isLongAbsence: diffDaysCount >= 3,
    lastActiveDateStr,
  };
}

/**
 * Checks consecutive days without solving any problems.
 * Used for auto-pausing the plan when more than straight 4 days elapse without problem solves.
 */
export function getProblemSolvingInactivity(
  days: Day[],
  startDate: string,
  today = todayIso()
): {
  daysInactive: number;
  shouldAutoPause: boolean;
  lastSolvedDate: string | null;
  firstOpenDay: Day | null;
} {
  let latestSolvedDate: string | null = null;

  for (const d of days) {
    for (const p of d.problems) {
      if (p.done) {
        const pDate = p.completedAt ? p.completedAt.slice(0, 10) : d.date;
        if (!latestSolvedDate || pDate > latestSolvedDate) {
          latestSolvedDate = pDate;
        }
      }
    }
  }

  // The first uncompleted, non-skipped active day where the student left off
  const firstOpenDay = days.find((d) => !d.skipped && !isDayComplete(d)) ?? null;

  // The reference date is the latest date a problem was solved,
  // or the first open day's date, or startDate
  const refDate =
    latestSolvedDate ||
    (firstOpenDay?.date && firstOpenDay.date < today ? firstOpenDay.date : startDate);

  const daysInactive = Math.max(0, diffDays(refDate, today));

  return {
    daysInactive,
    shouldAutoPause: daysInactive > 4, // strictly more than straight 4 days
    lastSolvedDate: latestSolvedDate,
    firstOpenDay,
  };
}

export interface MotivationalQuote {
  quote: string;
  author: string;
  category: "comeback" | "streak" | "general" | "resilience";
}

export const MOTIVATIONAL_QUOTES: MotivationalQuote[] = [
  {
    quote: "It doesn't matter how slowly you go as long as you do not stop.",
    author: "Confucius",
    category: "comeback",
  },
  {
    quote: "Every expert was once a beginner. Don't be afraid to restart.",
    author: "Helen Hayes",
    category: "comeback",
  },
  {
    quote: "Consistency is what transforms average into excellence.",
    author: "Anonymous",
    category: "streak",
  },
  {
    quote: "Small daily improvements over time lead to stunning results.",
    author: "Robin Sharma",
    category: "streak",
  },
  {
    quote: "The secret of getting ahead is getting started.",
    author: "Mark Twain",
    category: "general",
  },
  {
    quote: "Code is like humor. When you have to explain it, it's bad. Write clean DSA!",
    author: "Cory House",
    category: "general",
  },
  {
    quote: "Fall seven times, stand up eight. One problem a day builds a career.",
    author: "Japanese Proverb",
    category: "resilience",
  },
  {
    quote: "Action is the foundational key to all success.",
    author: "Pablo Picasso",
    category: "general",
  },
];

export function getRandomQuote(): MotivationalQuote {
  const index = Math.floor(Math.random() * MOTIVATIONAL_QUOTES.length);
  return MOTIVATIONAL_QUOTES[index];
}
