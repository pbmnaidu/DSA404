"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { loadStudySessions, logStudySession } from "@/lib/db";
import type { StudySession } from "@/lib/types";

export function useStudyTime(userId: string | null, estimatedHours: number) {
 const [sessions, setSessions] = useState<StudySession[]>([]);
 const [loading, setLoading] = useState(true);
 const [error, setError] = useState<string | null>(null);
 useEffect(() => {
  if (!userId) { setSessions([]); setLoading(false); return; }
  let live = true; setLoading(true);
  loadStudySessions(userId).then((value) => { if (live) setSessions(value); }).catch((e) => { if (live) setError(e instanceof Error ? e.message : "Could not load study time."); }).finally(() => { if (live) setLoading(false); });
  return () => { live = false; };
 }, [userId]);
 const completedMinutes = useMemo(() => sessions.reduce((total, session) => total + session.minutes, 0), [sessions]);
 const log = useCallback(async (minutes: number, context?: { topic?: string; patternId?: string; sheetId?: string }) => {
  if (!userId) throw new Error("Sign in or continue in guest mode to save study time.");
  const saved = await logStudySession(userId, { minutes, ...context });
  setSessions((current) => [saved, ...current]);
  return saved;
 }, [userId]);
 return { sessions, loading, error, log, completedMinutes, completedHours: completedMinutes / 60, remainingHours: Math.max(0, estimatedHours - completedMinutes / 60), percentage: estimatedHours ? Math.min(100, (completedMinutes / 60 / estimatedHours) * 100) : 0 };
}
