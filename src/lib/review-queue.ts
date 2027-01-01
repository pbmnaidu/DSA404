import { createClient } from "@/integrations/supabase/client";
import { isGuestUser } from "./guest-data";
import { addDays, todayIso } from "./plan";

export interface ReviewEntry { name: string; due: string; step: number; }
const key = "dsa404_review_queue_v1";
const intervals = [1, 3, 7, 14, 30];
export function nextReview(entry: ReviewEntry): ReviewEntry {
  const step = Math.min(entry.step + 1, intervals.length - 1);
  return { ...entry, step, due: addDays(todayIso(), intervals[step]) };
}
export function firstReview(name: string): ReviewEntry {
  return { name, step: 0, due: addDays(todayIso(), intervals[0]) };
}
export async function loadReviewQueue(uid: string): Promise<ReviewEntry[]> {
  if (isGuestUser(uid)) {
    try { return JSON.parse(localStorage.getItem(key) || "[]"); } catch { return []; }
  }
  const { data, error } = await createClient().from("review_queue").select("entries").eq("user_id", uid).maybeSingle();
  if (error) throw new Error(error.message);
  return data?.entries || [];
}
export async function saveReviewQueue(uid: string, entries: ReviewEntry[]): Promise<void> {
  if (isGuestUser(uid)) { localStorage.setItem(key, JSON.stringify(entries)); return; }
  const { error } = await createClient().from("review_queue").upsert({ user_id: uid, entries });
  if (error) throw new Error(error.message);
}
