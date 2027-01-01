import { createClient } from "@/integrations/supabase/client";
import type { Day, StudySession } from "./types";
import { SCHEMA_VERSION } from "./types";
import { DEFAULT_DAILY_COUNTS, type DailyCounts, rebalanceRemaining, seedDays, START_DATE, todayIso, addDays } from "./plan";
import { getCanonicalProblemLink, normalizePlatformName, getProblemMetadata } from "./problems";
import { loadSettings, saveSettings } from "./settings";
import { getCustomSheet } from "./custom-sheets";
import { customSheetSections } from "./custom-sheet-model";
import { reconcileCustomPlan } from "./custom-sheet-plan";
import {
 isGuestUser,
 getGuestPlan,
 saveGuestPlan,
 saveGuestDay,
 getGuestProfile,
 saveGuestProfile,
 getGuestProblemCompletions,
 getGuestCodeSubmissions,
 saveGuestCodeSubmission,
 removeGuestCodeSubmission,
 getGuestScheduleEvents,
 getGuestStudySessions,
 saveGuestStudySession,
 getGuestSheetPlan,
 saveGuestSheetPlan,
} from "./guest-data";

export interface PlanMeta {
 startDate: string;
 lastActiveDate: string;
 lastSyncedAt: string;
}

export async function loadStudySessions(userId: string): Promise<StudySession[]> {
 if (isGuestUser(userId)) return getGuestStudySessions();
 const { data, error } = await supabase.from("study_sessions")
  .select("id, minutes, started_at, topic, pattern_id, sheet_id")
  .eq("user_id", userId).order("started_at", { ascending: false });
 if (error) throw new Error(`Could not load study time: ${error.message}`);
 return (data || []).map((row: any) => ({ id: row.id, minutes: row.minutes, startedAt: row.started_at, topic: row.topic, patternId: row.pattern_id, sheetId: row.sheet_id }));
}

export async function logStudySession(userId: string, input: Omit<StudySession, "id" | "startedAt"> & { startedAt?: string }): Promise<StudySession> {
 const session: StudySession = { id: toValidUuid(), startedAt: input.startedAt || new Date().toISOString(), ...input };
 if (session.minutes <= 0 || !Number.isFinite(session.minutes)) throw new Error("Study time must be greater than zero.");
 if (isGuestUser(userId)) { saveGuestStudySession(session); return session; }
 const { data, error } = await supabase.from("study_sessions").insert({ id: session.id, user_id: userId, minutes: session.minutes, started_at: session.startedAt, topic: session.topic || null, pattern_id: session.patternId || null, sheet_id: session.sheetId || null }).select("id, minutes, started_at, topic, pattern_id, sheet_id").single();
 if (error) throw new Error(`Could not save study time: ${error.message}`);
 return { id: data.id, minutes: data.minutes, startedAt: data.started_at, topic: data.topic, patternId: data.pattern_id, sheetId: data.sheet_id };
}

export interface CustomLink { label: string; url: string; }
export interface SocialLinkItem { platform: string; url: string; }
export interface CodingProfiles {
 leetcode?: string; codeforces?: string; codechef?: string; atcoder?: string;
 hackerrank?: string; hackerearth?: string; gfg?: string; github?: string; customLinks?: CustomLink[];
}
export interface PublicStats { totalSolved: number; byPlatform: Record<string, number>; lastUpdated: string; }
export interface CompletedProblemSnapshot {
 name: string; platform: string; difficulty: string; link: string; code?: string; submissionLink?: string;
 keyPoints?: string; completedAt?: string; submittedAt?: string; topic?: string; section?: string;
}

export interface CodeSubmission {
 name?: string;
 code: string;
 link: string;
 platform?: string;
 difficulty?: string;
 keyPoints?: string;
 submittedAt: string;
 submissionLink?: string;
 topic?: string;
 section?: string;
}

export interface UserProfile {
 displayName: string; photoURL: string; bannerURL?: string; bio: string; aboutMe?: string; notes?: string;
 username?: string; email?: string; linkedin?: string; github?: string; portfolio?: string;
 socialLinks?: SocialLinkItem[]; codingProfiles: CodingProfiles; publicStats: PublicStats;
 platformStats?: Record<string, any>; completedProblems: CompletedProblemSnapshot[]; activityHeatmap?: Record<string, number>;
}

export const USERNAME_REGEX = /^[a-z0-9_-]{3,20}$/;
export function normalizeUsername(raw: string): string { return raw.trim().toLowerCase(); }

const supabase = createClient();

function describeSupabaseError(error: any) {
  return JSON.stringify({
    message: error?.message || String(error),
    code: error?.code,
    details: error?.details,
    hint: error?.hint,
  });
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function toValidUuid(val?: string): string {
  if (val && UUID_REGEX.test(val)) return val;
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

async function deleteAllDays(uid: string) {
  if (isGuestUser(uid)) return;
  const { data: authData } = await supabase.auth.getUser();
  const verifiedUid = authData?.user?.id || uid;
  const { error } = await supabase.from("study_days").delete().eq("user_id", verifiedUid);
  if (error) {
    console.error("Error deleting study_days:", {
      message: error.message,
      code: error.code,
      details: error.details,
      hint: error.hint,
    });
    throw new Error(`Failed to clear study days: ${error.message}`);
  }
}

async function writeAllDays(uid: string, days: Day[]) {
  if (isGuestUser(uid)) {
    saveGuestPlan(days);
    return;
  }

  // Ensure active session is verified and matches auth.uid()
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData?.user?.id) {
    console.warn("No active Supabase user session for writeAllDays, saving locally:", authError?.message);
    saveGuestPlan(days);
    return;
  }

  const verifiedUid = authData.user.id;
  const rows = days.map((d, seq_index) => {
    d.id = toValidUuid(d.id);
    return {
      id: d.id,
      user_id: verifiedUid,
      date: d.date,
      topic: d.topic,
      section: d.section || "",
      subtopics: d.subtopics || [],
      problems: d.problems || [],
      checklist: d.checklist || [],
      status: d.status || "pending",
      notes: d.notes || "",
      revision_notes: d.revisionNotes || "",
      level: d.level || null,
      merge_snapshot: d.mergeSnapshot || null,
      is_revision_day: d.isRevisionDay || false,
      revision_day_numbers: d.revisionDayNumbers || null,
      day_number: d.dayNumber,
      seq_index,
      is_skipped: d.skipped || false,
    };
  });
  for (let i = 0; i < rows.length; i += 100) {
    const batch = rows.slice(i, i + 100);
    const { error } = await supabase.from("study_days").upsert(batch, {
      onConflict: "user_id, date",
    });
    if (error) {
      console.error("Error saving study_days batch:", {
        message: error.message,
        code: error.code,
        details: error.details,
        hint: error.hint,
        batchStart: i,
        batchSize: batch.length,
      });
      // Fallback: save to local guest storage so user progress is never lost
      saveGuestPlan(days);
      throw new Error(`Failed to save study days: ${error.message}`);
    }
  }
}


// Ensure a profiles row exists for this user. The DB trigger creates it on signup,
// but existing users (before the trigger) or race conditions may miss it.
// NOTE: ignoreDuplicates: false ensures email/displayName are updated on every login
// so that username-based login (which queries profiles.email) works correctly.
export async function ensureProfileExists(uid: string, meta?: { email?: string; displayName?: string; photoURL?: string }) {
 if (isGuestUser(uid)) return;
 const { error } = await supabase.from("profiles").upsert(
 {
 id: uid,
 ...(meta?.email ? { email: meta.email } : {}),
 ...(meta?.displayName ? { display_name: meta.displayName } : {}),
 ...(meta?.photoURL ? { photo_url: meta.photoURL } : {}),
 },
 { onConflict: "id", ignoreDuplicates: false }
 );
 if (error) throw new Error(`Failed to ensure profile: ${error.message}`);
}

export async function updateUserProfile(uid: string, patch: { displayName?: string }) {
 await supabase.from("profiles").update({ display_name: patch.displayName }).eq("id", uid);
}

export async function loadUserProfile(uid: string): Promise<Partial<UserProfile>> {
 if (isGuestUser(uid)) return getGuestProfile();
 const { data } = await supabase.from("profiles").select("display_name, photo_url, banner_url, bio, about_me, username, email, linkedin, github, portfolio, social_links, coding_profiles, public_stats, platform_stats, completed_problems, activity_heatmap").eq("id", uid).single();
 if (!data) return {};
 return {
 displayName: data.display_name || "",
 photoURL: data.photo_url || "",
 bannerURL: data.banner_url || "",
 bio: data.bio || "",
 aboutMe: data.about_me || "",
 username: data.username || "",
 email: data.email || "",
 linkedin: data.linkedin || "",
 github: data.github || "",
 portfolio: data.portfolio || "",
 socialLinks: data.social_links || [],
 codingProfiles: data.coding_profiles || {},
 publicStats: data.public_stats || { totalSolved: 0, byPlatform: {}, lastUpdated: "" },
 platformStats: data.platform_stats || {},
 completedProblems: data.completed_problems || [],
 activityHeatmap: data.activity_heatmap || {},
 };
}

export async function loadOwnerProfile(uid: string): Promise<Partial<UserProfile>> {
 if (isGuestUser(uid)) return getGuestProfile();
 const pub = await loadUserProfile(uid);
 const { data } = await supabase.from("profiles").select("notes").eq("id", uid).single();
 return { ...pub, notes: data?.notes || "" };
}

export async function saveUserProfile(uid: string, patch: Partial<UserProfile>) {
 if (isGuestUser(uid)) { saveGuestProfile(patch); return; }
 
 const updatePayload: any = {};
 if (patch.displayName !== undefined) updatePayload.display_name = patch.displayName;
 if (patch.photoURL !== undefined) updatePayload.photo_url = patch.photoURL;
 if (patch.bannerURL !== undefined) updatePayload.banner_url = patch.bannerURL;
 if (patch.bio !== undefined) updatePayload.bio = patch.bio;
 if (patch.aboutMe !== undefined) updatePayload.about_me = patch.aboutMe;
 if (patch.notes !== undefined) updatePayload.notes = patch.notes;
 if (patch.linkedin !== undefined) updatePayload.linkedin = patch.linkedin;
 if (patch.github !== undefined) updatePayload.github = patch.github;
 if (patch.portfolio !== undefined) updatePayload.portfolio = patch.portfolio;
 if (patch.socialLinks !== undefined) updatePayload.social_links = patch.socialLinks;
 if (patch.codingProfiles !== undefined) updatePayload.coding_profiles = patch.codingProfiles;
 if (patch.publicStats !== undefined) updatePayload.public_stats = patch.publicStats;
 if (patch.platformStats !== undefined) updatePayload.platform_stats = patch.platformStats;
 if (patch.completedProblems !== undefined) updatePayload.completed_problems = patch.completedProblems;
 if (patch.activityHeatmap !== undefined) updatePayload.activity_heatmap = patch.activityHeatmap;

 if (Object.keys(updatePayload).length > 0) {
 await supabase.from("profiles").update(updatePayload).eq("id", uid);
 }
}

export async function savePlatformStats(uid: string, platformStats: Record<string, any>): Promise<void> {
 if (isGuestUser(uid)) { saveGuestProfile({ platformStats }); return; }
 await supabase.from("profiles").update({ platform_stats: platformStats }).eq("id", uid);
}

export async function isUsernameAvailable(username: string): Promise<boolean> {
 const u = normalizeUsername(username);
 if (!USERNAME_REGEX.test(u)) return false;
 const { data } = await supabase.from("profiles").select("id").eq("username", u).maybeSingle();
 return !data;
}

export async function claimUsername(uid: string, username: string, email?: string): Promise<void> {
 const u = normalizeUsername(username);
 if (!USERNAME_REGEX.test(u)) throw new Error("USERNAME_INVALID");
 const available = await isUsernameAvailable(u);
 if (!available) throw new Error("USERNAME_TAKEN");
 await supabase.from("profiles").update({ username: u }).eq("id", uid);
}

export async function getEmailByUsername(username: string): Promise<string | null> {
 const u = normalizeUsername(username);
 if (!USERNAME_REGEX.test(u)) return null;
 const { data } = await supabase.from("profiles").select("email").eq("username", u).maybeSingle();
 return data?.email || null;
}

export async function resolveProfileIdentifier(identifier: string): Promise<string | null> {
 const asUsername = normalizeUsername(identifier);
 if (USERNAME_REGEX.test(asUsername)) {
 const { data } = await supabase.from("profiles").select("id").eq("username", asUsername).maybeSingle();
 if (data) return data.id;
 }
 const { data } = await supabase.from("profiles").select("id").eq("id", identifier).maybeSingle();
 return data ? identifier : null;
}

function mapDayRow(row: any): Day {
 return {
 id: row.id,
 dayNumber: row.day_number,
 date: row.date,
 topic: row.topic,
 section: row.section || "",
 subtopics: row.subtopics || [],
 problems: row.problems || [],
 checklist: row.checklist || [],
 status: row.status || "pending",
 notes: row.notes || "",
 revisionNotes: row.revision_notes || "",
 skipped: row.is_skipped || false,
 level: row.level,
 mergeSnapshot: row.merge_snapshot,
 isRevisionDay: row.is_revision_day,
 revisionDayNumbers: row.revision_day_numbers,
 };
}

function stripUndefined<T>(value: T): T {
 if (Array.isArray(value)) {
 return value.filter((item) => item !== undefined).map((item) => stripUndefined(item)) as T;
 }
 if (value && typeof value === "object") {
 const cleaned: Record<string, any> = {};
 for (const [key, val] of Object.entries(value as Record<string, any>)) {
 if (val !== undefined) cleaned[key] = stripUndefined(val);
 }
 return cleaned as T;
 }
 return value;
}

function snapshotToSubmission(p: CompletedProblemSnapshot): CodeSubmission {
 const link = p.submissionLink || "";
 return {
 name: p.name,
 platform: p.platform,
 difficulty: p.difficulty,
 code: p.code || "",
 link,
 submissionLink: link,
 keyPoints: p.keyPoints || "",
 submittedAt: p.submittedAt || p.completedAt || new Date().toISOString(),
 topic: p.topic,
 section: p.section,
 };
}

function mapSubmissionRow(row: any): CodeSubmission {
 return {
 name: row.problem_name,
 platform: row.platform || "Unknown",
 difficulty: row.difficulty || "Unknown",
 code: row.code || "",
 link: row.submission_link || row.problem_link || getCanonicalProblemLink(row.problem_name) || "",
 submissionLink: row.submission_link || "",
 keyPoints: row.key_points || "",
 submittedAt: row.submitted_at || row.updated_at || new Date().toISOString(),
 topic: row.topic || undefined,
 section: row.section || undefined,
 };
}

export async function loadPublicDays(uid: string): Promise<Day[]> {
 const { data } = await supabase.from("study_days").select("id, day_number, date, topic, section, subtopics, problems, checklist, status, notes, revision_notes, is_skipped, level, merge_snapshot, is_revision_day, revision_day_numbers, seq_index").eq("user_id", uid).order("seq_index", { ascending: true });
 return (data || []).map(mapDayRow);
}

export async function loadPlan(userId: string): Promise<{ days: Day[]; meta: PlanMeta; sheetId?: string }> {
  if (isGuestUser(userId)) return getGuestPlan();
  
  const { data: daysData, error: daysError } = await supabase.from("study_days").select("id, day_number, date, topic, section, subtopics, problems, checklist, status, notes, revision_notes, is_skipped, level, merge_snapshot, is_revision_day, revision_day_numbers, seq_index").eq("user_id", userId).order("seq_index", { ascending: true });
  const { data: settingsData, error: settingsError } = await supabase.from("user_settings").select("start_date, counts, active_sheet, last_active_date, updated_at").eq("user_id", userId).maybeSingle();
  if (daysError) throw new Error(`Could not load study days: ${daysError.message}`);
  if (settingsError) throw new Error(`Could not load plan settings: ${settingsError.message}`);
  
  const savedStartDate = settingsData?.start_date;

  if (!daysData || daysData.length === 0) {
    const counts = settingsData?.counts as DailyCounts;
    return seedPlan(userId, savedStartDate || undefined, counts, settingsData?.active_sheet || undefined);
  }

  // Determine the effective start date:
  // 1. Explicitly saved start_date in user_settings
  // 2. The date of the first study day (daysData[0].date)
  // 3. Fallback to todayIso()
  const firstDayDate = daysData[0]?.date;
  const effectiveStartDate = savedStartDate || firstDayDate || todayIso();

  // If user_settings doesn't have start_date stored, persist it now
  if (!savedStartDate && effectiveStartDate && !isGuestUser(userId)) {
    void supabase.from("user_settings").update({ start_date: effectiveStartDate }).eq("user_id", userId);
  }

  return {
    days: daysData.map(mapDayRow),
    meta: {
      startDate: effectiveStartDate,
      lastActiveDate: settingsData?.last_active_date || todayIso(),
      lastSyncedAt: settingsData?.updated_at || new Date().toISOString(),
    },
    sheetId: settingsData?.active_sheet || "core404",
  };
}

export async function seedPlan(userId: string, startDate?: string, counts?: DailyCounts, sheetId?: string): Promise<{ days: Day[]; meta: PlanMeta }> {
  const now = new Date();

  // Always use the UUID from the active Supabase session for foreign-keyed
  // writes. This prevents a stale/legacy caller ID from being used as a
  // profiles/user_settings/study_days owner.
  if (!isGuestUser(userId)) {
    const { data: authData, error: authError } = await supabase.auth.getUser();
    if (authError || !authData.user?.id) {
      const authMessage = authError?.message || "Please sign in again.";
      // Supabase can retain a JWT locally after its auth.users row was deleted
      // or after the app was pointed at a different project. Clear that
      // unusable session so the authenticated shell cannot retry forever.
      if (/does not exist|invalid.*jwt|jwt/i.test(authMessage)) {
        await supabase.auth.signOut();
      }
      throw new Error(`Your Supabase session is no longer valid. Please sign in again. (${authMessage})`);
    }
    userId = authData.user.id;

    // user_settings references profiles, so make that dependency explicit and
    // fail with the profile error instead of an opaque settings FK error.
    const { data: profile, error: profileReadError } = await supabase
      .from("profiles")
      .select("id")
      .eq("id", userId)
      .maybeSingle();
    if (profileReadError) {
      throw new Error(`Could not verify your profile: ${profileReadError.message}`);
    }
    if (!profile) {
      try {
        await ensureProfileExists(userId);
      } catch (error) {
        throw new Error(`Could not create your profile for plan sync: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
  }

  let effectiveStartDate = startDate;

  // If not explicitly provided, try to preserve the existing start_date from user_settings
  if (!effectiveStartDate && !isGuestUser(userId)) {
    const { data: curSettings } = await supabase
      .from("user_settings")
      .select("start_date")
      .eq("user_id", userId)
      .maybeSingle();
    if (curSettings?.start_date) {
      effectiveStartDate = curSettings.start_date;
    }
  }

  if (!effectiveStartDate) {
    effectiveStartDate = todayIso();
  }

  const effectiveCounts = counts || DEFAULT_DAILY_COUNTS;
  const effectiveSheet = sheetId || "core404";

  const customSections = effectiveSheet.startsWith("custom-")
    ? customSheetSections(await getCustomSheet(userId, effectiveSheet)) : undefined;
  let days = seedDays(effectiveStartDate, effectiveSheet, customSections);
  days = rebalanceRemaining(days, effectiveCounts, effectiveStartDate);
  days.forEach((d) => {
    d.id = toValidUuid(d.id);
  });

  if (isGuestUser(userId)) {
    saveGuestPlan(days);
    return {
      days,
      meta: { startDate: effectiveStartDate, lastActiveDate: effectiveStartDate, lastSyncedAt: now.toISOString() },
    };
  }

  // Save the chosen start date before rebuilding the rows. The date is the
  // source of truth for Today and Progress, even if row creation is retried.
  const { error: settingsErr } = await supabase.from("user_settings").upsert({
    user_id: userId,
    start_date: effectiveStartDate,
    active_sheet: effectiveSheet,
    counts: { ...effectiveCounts, onboarding_completed: true },
  }, { onConflict: "user_id" });
  if (settingsErr) {
    console.error("Failed to persist plan settings before seed:", describeSupabaseError(settingsErr));
    throw new Error(`Failed to save plan start date: ${settingsErr.message}`);
  }

  await deleteAllDays(userId);
  await writeAllDays(userId, days);

  const { error: activeErr } = await supabase.from("user_settings").update({
    user_id: userId,
    last_active_date: effectiveStartDate,
  }).eq("user_id", userId);

  if (activeErr) {
    console.error("Failed to update user_settings activity date in seedPlan:", activeErr);
  }

  return {
    days,
    meta: { startDate: effectiveStartDate, lastActiveDate: effectiveStartDate, lastSyncedAt: now.toISOString() }
  };
}

export async function savePlan(userId: string, days: Day[], meta: PlanMeta, sheetId?: string) {
 if (isGuestUser(userId)) { saveGuestPlan(days); return; }
 await writeAllDays(userId, days);
 const { error } = await supabase.from("user_settings").upsert({
 user_id: userId,
 start_date: meta.startDate,
 last_active_date: meta.lastActiveDate,
 }, { onConflict: "user_id" });
 if (error) throw new Error(`Failed to save plan settings: ${error.message}`);
}

/** Read the persisted plan date for destructive/reset actions. */
export async function getPersistedStartDate(userId: string): Promise<string | null> {
 if (isGuestUser(userId)) return getGuestPlan().meta.startDate || null;
 const { data, error } = await supabase
   .from("user_settings")
   .select("start_date")
   .eq("user_id", userId)
   .maybeSingle();
 if (error) throw new Error(`Could not read plan start date: ${error.message}`);
 return data?.start_date || null;
}

export async function saveDayProgress(uid: string, dayId: string, patch: Partial<Day>) {
  if (isGuestUser(uid)) { 
    const plan = getGuestPlan();
    const currentDay = plan.days.find((d: Day) => d.id === dayId || d.dayNumber.toString() === dayId);
    if (currentDay) {
      saveGuestDay({ ...currentDay, ...patch });
    }
    return; 
  }
 
 const updatePayload: any = {};
 if (patch.status !== undefined) updatePayload.status = patch.status;
 if (patch.notes !== undefined) updatePayload.notes = patch.notes;
 if (patch.revisionNotes !== undefined) updatePayload.revision_notes = patch.revisionNotes;
 if (patch.problems !== undefined) updatePayload.problems = patch.problems;
 if (patch.checklist !== undefined) updatePayload.checklist = patch.checklist;

 if (Object.keys(updatePayload).length > 0) {
 // Add user_id filter so a day update can never affect another user's rows
 await supabase.from("study_days").update(updatePayload).eq("id", dayId).eq("user_id", uid);
 }
}

export async function deleteTopicNotes(uid: string, dayId: string) {
 await saveDayProgress(uid, dayId, { notes: "" });
}

export async function recordCodeSubmission(uid: string, p: { name: string; platform: string; difficulty: string; link: string; code?: string; submissionLink?: string; keyPoints?: string; topic?: string; section?: string }, dateIso: string) {
 if (isGuestUser(uid)) {
 saveGuestCodeSubmission(p.name, {
 name: p.name,
 platform: p.platform,
 difficulty: p.difficulty,
 code: p.code || "",
 link: p.submissionLink || "",
 submissionLink: p.submissionLink || "",
 keyPoints: p.keyPoints || "",
 submittedAt: dateIso,
 topic: p.topic,
 section: p.section,
 });
 return;
 }

 const effectiveLink = p.link || getCanonicalProblemLink(p.name) || "";
 const submissionLink = p.submissionLink || "";
 const submittedAt = dateIso || new Date().toISOString();
 const snapshot: CompletedProblemSnapshot = {
 name: p.name,
 platform: p.platform || "Unknown",
 difficulty: p.difficulty || "Unknown",
 link: effectiveLink,
 code: p.code || "",
 submissionLink,
 keyPoints: p.keyPoints || "",
 completedAt: new Date().toISOString(),
 submittedAt,
 topic: p.topic,
 section: p.section,
 };

 const { error: submissionError } = await supabase.from("code_submissions").upsert(
 stripUndefined({
 user_id: uid,
 problem_name: p.name,
 platform: snapshot.platform,
 difficulty: snapshot.difficulty,
 problem_link: effectiveLink,
 code: snapshot.code,
 submission_link: submissionLink,
 key_points: snapshot.keyPoints,
 topic: snapshot.topic,
 section: snapshot.section,
 submitted_at: submittedAt,
 }),
 { onConflict: "user_id,problem_name" },
 );
 if (submissionError) {
 console.warn("Failed to persist code_submissions row; falling back to profile snapshot:", describeSupabaseError(submissionError));
 }

 const profile = await loadOwnerProfile(uid);
 const existing = profile.completedProblems || [];
 const filtered = existing.filter(ex => ex.name !== p.name);
 filtered.push(stripUndefined(snapshot));

 await saveUserProfile(uid, { completedProblems: filtered });
}

export async function removeCodeSubmission(uid: string, p: { name: string; platform: string }) {
 if (isGuestUser(uid)) { removeGuestCodeSubmission(p.name); return; }

 const { error: submissionError } = await supabase
 .from("code_submissions")
 .delete()
 .eq("user_id", uid)
 .eq("problem_name", p.name);
 if (submissionError) {
 console.warn("Failed to remove code_submissions row; falling back to profile cleanup:", describeSupabaseError(submissionError));
 }

 const profile = await loadOwnerProfile(uid);
 const existing = profile.completedProblems || [];
 const filtered = existing.filter(ex => ex.name !== p.name);
 
 await saveUserProfile(uid, { completedProblems: filtered });
}

export async function getCompletedProblems(uid: string): Promise<CompletedProblemSnapshot[]> {
 if (isGuestUser(uid)) return Array.from(getGuestProblemCompletions()).map(p => typeof p === 'string' ? { name: p, platform: 'Unknown', difficulty: 'Unknown', link: '' } : p) as any;
 const p = await loadOwnerProfile(uid);
 return p.completedProblems || [];
}

export async function saveRevisionEvent(uid: string, kind: string, detail: string, snapshot?: string) {
 if (isGuestUser(uid)) return;
 await supabase.from("revision_events").insert({
 user_id: uid,
 kind,
 detail,
 snapshot,
 });
}

export async function listEvents(uid: string) {
 if (isGuestUser(uid)) return getGuestScheduleEvents();
 const { data } = await supabase.from("revision_events").select("id, created_at, kind, detail, snapshot").eq("user_id", uid).order("created_at", { ascending: false });
 const now = Date.now();
 return (data || []).map(row => {
 const isWithinWeek = now - new Date(row.created_at).getTime() < 7 * 86400000;
 return {
 id: row.id,
 date: row.created_at,
 kind: row.kind,
 detail: row.detail,
 snapshot: row.snapshot,
 canRevert: !!row.snapshot && isWithinWeek,
 isWithinWeek,
 };
 });
}

export async function getPushSubscriptions(uid: string) {
 const { data } = await supabase.from("push_subscriptions").select("token").eq("user_id", uid);
 return (data || []).map(r => r.token);
}

export async function savePushSubscription(uid: string, token: string, info: string) {
 await supabase.from("push_subscriptions").upsert({ token, user_id: uid, device_info: info });
}

export async function clearPushSubscriptions(uid: string) {
 await supabase.from("push_subscriptions").delete().eq("user_id", uid);
}

export async function removePushSubscription(uid: string, token: string) {
 await supabase.from("push_subscriptions").delete().eq("user_id", uid).eq("token", token);
}

export async function clearAccountData(uid: string) {
 // Rely on ON DELETE CASCADE from profiles table
 // Admin auth delete will wipe everything
}

export async function syncPublicSolvedProblems(uid: string, snapshot: CompletedProblemSnapshot[]) {
 await saveUserProfile(uid, { completedProblems: snapshot });
}

// Ensure base64 avatars/banners are stored natively since Firebase Storage is replaced
export async function saveAvatarBase64(uid: string, b64: string): Promise<string> {
  let publicUrl = b64;
  if (!isGuestUser(uid) && b64.startsWith('data:image')) {
    try {
      const res = await fetch(b64);
      const blob = await res.blob();
      const ext = blob.type.split('/')[1] || 'png';
      const filePath = `${uid}/${Date.now()}.${ext}`;
      const { error } = await supabase.storage.from('avatars').upload(filePath, blob, { upsert: true, contentType: blob.type });
      if (!error) {
        publicUrl = supabase.storage.from('avatars').getPublicUrl(filePath).data.publicUrl;
      } else {
        console.error('Avatar storage upload failed:', error);
      }
    } catch (e) {
      console.error('Avatar upload error:', e);
    }
  }

  await saveUserProfile(uid, { photoURL: publicUrl });
  if (!isGuestUser(uid)) {
    // Update auth metadata so UserMenu instantly reflects the change (only if it's a real URL)
    if (!publicUrl.startsWith('data:image')) {
      await supabase.auth.updateUser({ data: { avatar_url: publicUrl, photoURL: publicUrl } });
    }
  }
  return publicUrl;
}

export async function saveBannerBase64(uid: string, b64: string): Promise<string> {
  let publicUrl = b64;
  if (!isGuestUser(uid) && b64.startsWith('data:image')) {
    try {
      const res = await fetch(b64);
      const blob = await res.blob();
      const ext = blob.type.split('/')[1] || 'png';
      const filePath = `${uid}/${Date.now()}.${ext}`;
      const { error } = await supabase.storage.from('banners').upload(filePath, blob, { upsert: true, contentType: blob.type });
      if (!error) {
        publicUrl = supabase.storage.from('banners').getPublicUrl(filePath).data.publicUrl;
      } else {
        console.error('Banner storage upload failed:', error);
      }
    } catch (e) {
      console.error('Banner upload error:', e);
    }
  }

  await saveUserProfile(uid, { bannerURL: publicUrl });
  return publicUrl;
}

export async function saveSequence(userId: string, days: Day[]) {
  if (isGuestUser(userId)) {
    saveGuestPlan(days);
    const settings = await loadSettings(userId);
    saveGuestSheetPlan(settings.activeSheet || "core404", days);
    return;
  }
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData?.user?.id) {
    console.warn("No active Supabase session when saving plan sequence, falling back to local storage:", authError?.message);
    saveGuestPlan(days);
    return;
  }
  const verifiedUid = authData.user.id;
  await deleteAllDays(verifiedUid);
  await writeAllDays(verifiedUid, days);
  const { data: settings } = await supabase.from("user_settings").select("active_sheet, start_date").eq("user_id", verifiedUid).maybeSingle();
  if (settings?.active_sheet) {
    await supabase.from("sheet_plans").upsert({ user_id: verifiedUid, sheet_id: settings.active_sheet, days, start_date: settings.start_date || todayIso() }, { onConflict: "user_id,sheet_id" });
  }
}

export async function switchUserSheet(userId: string, sheetId: string, ignoredOldStartDate?: string): Promise<{ days: Day[]; meta: PlanMeta }> {
  const customSections = sheetId.startsWith("custom-")
    ? customSheetSections(await getCustomSheet(userId, sheetId)) : undefined;
  if (sheetId === "love_babbar") throw new Error("This sheet is no longer available.");
  const current = await loadPlan(userId);
  const currentSheet = current.sheetId || "core404";
  const startDate = current.meta.startDate || ignoredOldStartDate || todayIso();
  if (isGuestUser(userId)) {
    saveGuestSheetPlan(currentSheet, current.days);
    const prior = getGuestSheetPlan(sheetId);
    const fresh = seedDays(startDate, sheetId, customSections);
    const next = prior ? (customSections ? reconcileCustomPlan(fresh, prior) : prior) : fresh;
    saveGuestPlan(next);
    saveGuestSheetPlan(sheetId, next);
    await saveSettings(userId, { activeSheet: sheetId });
    return { days: next, meta: { ...current.meta, startDate, lastSyncedAt: new Date().toISOString() } };
  }
  const { data: auth } = await supabase.auth.getUser();
  const uid = auth?.user?.id || userId;
  const { error: snapshotError } = await supabase.from("sheet_plans").upsert({ user_id: uid, sheet_id: currentSheet, days: current.days, start_date: startDate }, { onConflict: "user_id,sheet_id" });
  if (snapshotError) throw new Error(`Could not preserve ${currentSheet} progress: ${snapshotError.message}`);
  const { data: saved, error: savedError } = await supabase.from("sheet_plans").select("days, start_date").eq("user_id", uid).eq("sheet_id", sheetId).maybeSingle();
  if (savedError) throw new Error(`Could not restore ${sheetId} progress: ${savedError.message}`);
  const settings = await loadSettings(uid);
  const fresh = () => rebalanceRemaining(seedDays(startDate, sheetId, customSections), settings.counts, startDate);
  const prior = saved?.days as Day[] | null;
  const next = prior ? (customSections ? reconcileCustomPlan(fresh(), prior) : prior) : fresh();
  try {
    await deleteAllDays(uid);
    await writeAllDays(uid, next);
    const { error: activeError } = await supabase.from("user_settings").upsert({ user_id: uid, active_sheet: sheetId }, { onConflict: "user_id" });
    if (activeError) throw activeError;
    await supabase.from("sheet_plans").upsert({ user_id: uid, sheet_id: sheetId, days: next, start_date: saved?.start_date || startDate }, { onConflict: "user_id,sheet_id" });
  } catch (error) {
    await deleteAllDays(uid); await writeAllDays(uid, current.days);
    throw error;
  }
  return { days: next, meta: { startDate: saved?.start_date || startDate, lastActiveDate: current.meta.lastActiveDate, lastSyncedAt: new Date().toISOString() } };
}

// Aliases to avoid breaking existing imports
export const loadProblemCompletions = getCompletedProblems;
export const saveCodeSubmission = recordCodeSubmission;
export const saveDay = saveDayProgress;
export const loadCodeSubmissions = async (uid: string) => {
 if (isGuestUser(uid)) return getGuestCodeSubmissions();

 const result: Record<string, CodeSubmission> = {};

 const { data, error } = await supabase
 .from("code_submissions")
 .select("problem_name, platform, difficulty, code, submission_link, problem_link, key_points, submitted_at, updated_at, topic, section")
 .eq("user_id", uid)
 .order("updated_at", { ascending: false });

 if (!error && Array.isArray(data)) {
 for (const row of data) {
 const sub = mapSubmissionRow(row);
 if (sub.name && (sub.code || sub.keyPoints || sub.link)) {
 result[sub.name] = sub;
 }
 }
 } else if (error) {
 console.warn("Failed to load code_submissions rows; using profile snapshot fallback:", describeSupabaseError(error));
 }

 // Backwards compatibility: merge older profile JSON snapshots and recover data
 // for projects that have not applied the code_submissions migration yet.
 const problems = await getCompletedProblems(uid);
 for (const p of problems) {
 if (!p.name || !(p.code || p.keyPoints || p.submissionLink || p.link)) continue;
 const fallback = snapshotToSubmission(p);
 result[p.name] = {
 ...fallback,
 ...(result[p.name] || {}),
 code: result[p.name]?.code || fallback.code,
 keyPoints: result[p.name]?.keyPoints || fallback.keyPoints,
 link: result[p.name]?.link || fallback.link,
 submissionLink: result[p.name]?.submissionLink || fallback.submissionLink,
 };
 }

 return result;
};
export const deleteAccountData = clearAccountData;
export const logEvent = saveRevisionEvent;

export interface ScheduleEventRow {
 id: string;
 date: string;
 kind: string;
 detail: string;
 snapshot?: string;
 canRevert?: boolean;
 isWithinWeek?: boolean;
}

export function parseDaySnapshot(json?: string): Day[] | null {
 if (!json) return null;
 try {
 return JSON.parse(json) as Day[];
 } catch {
 return null;
 }
}

export async function hasExistingPlan(userId: string): Promise<boolean> {
 if (isGuestUser(userId)) return true;
 const { count } = await supabase.from("study_days").select("*", { count: "exact", head: true }).eq("user_id", userId);
 return (count || 0) > 0;
}

/**
 * Check if a user has completed onboarding.
 * Checks multiple persistent sources in order of speed:
 * 1. Supabase Auth session user_metadata (cross-device, no DB table dependency)
 * 2. `user_settings` table (start_date, counts.onboarding_completed, counts.target, active_sheet)
 * 3. `study_days` rows (hasExistingPlan)
 */
export async function isOnboardingCompleted(userId: string): Promise<boolean> {
  if (isGuestUser(userId)) return true;

  // 1. Check Auth user_metadata
  try {
    const { data: { user } } = await supabase.auth.getUser();
    if (user && user.user_metadata?.onboarding_completed === true) {
      return true;
    }
  } catch {
    // Non-blocking
  }

  // 2. Check user_settings table
  try {
    const { data: settings, error } = await supabase
      .from("user_settings")
      .select("start_date, counts, active_sheet")
      .eq("user_id", userId)
      .maybeSingle();

    if (!error && settings) {
      const countsObj = (settings.counts as any) || {};
      if (Boolean(countsObj.onboarding_completed)) {
        // Backfill user_metadata so future checks are instant
        void supabase.auth.updateUser({ data: { onboarding_completed: true } }).catch(() => {});
        return true;
      }
    }
  } catch {
    // Non-blocking
  }

  return false;
}

/**
 * Mark onboarding as completed across all layers:
 * 1. localStorage (fast client-side cache)
 * 2. Supabase Auth user_metadata (persists on user's cloud account across all devices)
 * 3. user_settings table (stores counts.onboarding_completed and start_date)
 * 4. Server-side API endpoint (service-role write fallback)
 */
export async function markOnboardingCompleted(userId: string, username?: string): Promise<void> {
  if (isGuestUser(userId)) return;

  // 1. Local browser storage
  if (typeof window !== "undefined") {
    localStorage.setItem(`dsa404_onboarded_${userId}`, "true");
    sessionStorage.removeItem(`dsa404_just_registered_${userId}`);
  }

  // 2. Supabase Auth user_metadata (works cross-device and cross-browser)
  try {
    await supabase.auth.updateUser({
      data: { onboarding_completed: true },
    });
  } catch (e) {
    console.warn("Could not update auth user_metadata:", e);
  }

  // 3. Update user_settings table
  try {
    const { data: currentSettings } = await supabase
      .from("user_settings")
      .select("counts, start_date")
      .eq("user_id", userId)
      .maybeSingle();

    const existingCounts = (currentSettings?.counts as any) || {};
    const updatedCounts = { ...existingCounts, onboarding_completed: true };

    await supabase.from("user_settings").upsert(
      {
        user_id: userId,
        counts: updatedCounts,
        start_date: currentSettings?.start_date || todayIso(),
        last_active_date: todayIso(),
      },
      { onConflict: "user_id" }
    );
  } catch (e) {
    console.warn("Could not update user_settings:", e);
  }

  // 4. Server-side API call for guaranteed persistence
  try {
    await fetch("/api/auth/complete-onboarding", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId, username }),
    });
  } catch {
    // Non-blocking
  }
}

export async function changeStartDate(userId: string, newStartDate: string) {
 if (!/^\d{4}-\d{2}-\d{2}$/.test(newStartDate)) {
  throw new Error("Invalid plan start date.");
 }
 if (isGuestUser(userId)) return seedPlan(userId, newStartDate);

 // Rebuild study_days as well as metadata; changing only start_date leaves the
 // existing schedule on its old dates.
 const settings = await loadSettings(userId);
 return seedPlan(userId, newStartDate, settings.counts, settings.activeSheet);
}
