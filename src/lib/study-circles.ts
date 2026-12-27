// src/lib/study-circles.ts
// Shared Study Circles types, validation, and Firestore client read helpers.
// All mutations go through authenticated server API routes (/api/study-circles/*)
// using Firestore transactions to guarantee accurate memberCount, secure invite
// code validation, and strict server-side authorization.

import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  where,
  orderBy,
  limit,
} from "firebase/firestore";
import { auth, db } from "@/integrations/firebase/client";

export const STUDY_CIRCLE_CATEGORIES = [
  "Data Structures and Algorithms",
  "Python",
  "Java",
  "C Programming",
  "Web Development",
  "Machine Learning",
  "Competitive Programming",
  "Interview Preparation",
] as const;

export type StudyCircleCategory = (typeof STUDY_CIRCLE_CATEGORIES)[number];
export type StudyCircleVisibility = "public" | "private";
export type StudyCircleRole = "creator" | "member";

export interface StudyCircle {
  id: string;
  name: string;
  description: string;
  category: StudyCircleCategory;
  visibility: StudyCircleVisibility;
  maxMembers: number | null;
  memberCount: number;
  creatorId: string;
  creatorName: string;
  creatorUsername?: string;
  creatorPhotoURL?: string;
  lastMessage?: {
    messageId: string;
    type: "text" | "question" | "code";
    senderUid: string;
    senderName: string;
    preview: string;
    createdAtMs: number;
  };
  createdAtMs: number;
  updatedAtMs: number;
}

export interface StudyCircleMember {
  uid: string;
  displayName: string;
  username?: string;
  photoURL?: string;
  role: StudyCircleRole;
  joinedAtMs: number;
}

export interface UserStudyCircleIndex {
  groupId: string;
  role: StudyCircleRole;
  joinedAtMs: number;
  lastReadAtMs: number;
}

export interface CreateStudyCircleInput {
  name: string;
  description: string;
  category: StudyCircleCategory;
  visibility: StudyCircleVisibility;
  maxMembers: number | null;
}

export interface UpdateStudyCircleInput {
  name?: string;
  description?: string;
  category?: StudyCircleCategory;
  visibility?: StudyCircleVisibility;
  maxMembers?: number | null;
}

export function normalizeInviteCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/\s+/g, "");
}

function toMs(val: unknown): number {
  if (!val) return 0;
  if (typeof val === "number" && Number.isFinite(val)) return val;
  if (typeof val === "string") {
    const parsed = new Date(val).getTime();
    return Number.isFinite(parsed) ? parsed : 0;
  }
  if (typeof val === "object" && val !== null) {
    const anyVal = val as { toMillis?: () => number; seconds?: number };
    if (typeof anyVal.toMillis === "function") return anyVal.toMillis();
    if (typeof anyVal.seconds === "number") return anyVal.seconds * 1000;
  }
  return 0;
}

function docToStudyCircle(id: string, data: Record<string, unknown>): StudyCircle {
  return {
    id,
    name: String(data.name ?? ""),
    description: String(data.description ?? ""),
    category: (STUDY_CIRCLE_CATEGORIES.includes(data.category as StudyCircleCategory)
      ? data.category
      : "Data Structures and Algorithms") as StudyCircleCategory,
    visibility: data.visibility === "private" ? "private" : "public",
    maxMembers:
      typeof data.maxMembers === "number" && Number.isFinite(data.maxMembers) && data.maxMembers > 0
        ? data.maxMembers
        : null,
    memberCount:
      typeof data.memberCount === "number" && Number.isFinite(data.memberCount)
        ? Math.max(0, data.memberCount)
        : 0,
    creatorId: String(data.creatorId ?? ""),
    creatorName: String(data.creatorName ?? "Student"),
    creatorUsername: typeof data.creatorUsername === "string" ? data.creatorUsername : undefined,
    creatorPhotoURL: typeof data.creatorPhotoURL === "string" ? data.creatorPhotoURL : undefined,
    lastMessage:
      data.lastMessage && typeof data.lastMessage === "object"
        ? {
            messageId: String((data.lastMessage as Record<string, unknown>).messageId ?? ""),
            type:
              (data.lastMessage as Record<string, unknown>).type === "question" ||
              (data.lastMessage as Record<string, unknown>).type === "code"
                ? ((data.lastMessage as Record<string, unknown>).type as "question" | "code")
                : "text",
            senderUid: String((data.lastMessage as Record<string, unknown>).senderUid ?? ""),
            senderName: String((data.lastMessage as Record<string, unknown>).senderName ?? "Student"),
            preview: String((data.lastMessage as Record<string, unknown>).preview ?? ""),
            createdAtMs: toMs((data.lastMessage as Record<string, unknown>).createdAt),
          }
        : undefined,
    createdAtMs: toMs(data.createdAt),
    updatedAtMs: toMs(data.updatedAt),
  };
}

function docToMember(uid: string, data: Record<string, unknown>): StudyCircleMember {
  return {
    uid,
    displayName: String(data.displayName ?? "Student"),
    username: typeof data.username === "string" ? data.username : undefined,
    photoURL: typeof data.photoURL === "string" ? data.photoURL : undefined,
    role: data.role === "creator" ? "creator" : "member",
    joinedAtMs: toMs(data.joinedAt),
  };
}

// ─── Client-side Firestore reads ──────────────────────────────────────────────

export async function fetchPublicStudyCircles(): Promise<StudyCircle[]> {
  try {
    const q = query(
      collection(db, "studyGroups"),
      where("visibility", "==", "public"),
      orderBy("createdAt", "desc"),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => docToStudyCircle(d.id, d.data()));
  } catch (err: any) {
    // Fallback without orderBy if composite index isn't deployed yet
    if (err?.code === "failed-precondition") {
      const qFallback = query(
        collection(db, "studyGroups"),
        where("visibility", "==", "public"),
        limit(100)
      );
      const snap = await getDocs(qFallback);
      return snap.docs
        .map((d) => docToStudyCircle(d.id, d.data()))
        .sort((a, b) => b.createdAtMs - a.createdAtMs);
    }
    throw err;
  }
}

export async function fetchMyStudyCircles(
  uid: string
): Promise<{ circle: StudyCircle; role: StudyCircleRole; joinedAtMs: number; lastReadAtMs: number }[]> {
  if (!uid) return [];
  const indexSnap = await getDocs(collection(db, "users", uid, "studyCircles"));
  if (indexSnap.empty) return [];

  const entries: UserStudyCircleIndex[] = indexSnap.docs.map((d) => {
    const data = d.data();
    return {
      groupId: String(data.groupId ?? d.id),
      role: data.role === "creator" ? "creator" : "member",
      joinedAtMs: toMs(data.joinedAt),
      lastReadAtMs: toMs(data.lastReadAt),
    };
  });

  const results = await Promise.all(
    entries.map(async (entry) => {
      try {
        const gSnap = await getDoc(doc(db, "studyGroups", entry.groupId));
        if (!gSnap.exists()) return null;
        return {
          circle: docToStudyCircle(gSnap.id, gSnap.data()),
          role: entry.role,
          joinedAtMs: entry.joinedAtMs,
          lastReadAtMs: entry.lastReadAtMs,
        };
      } catch {
        return null;
      }
    })
  );

  return results
    .filter(
      (
        item
      ): item is { circle: StudyCircle; role: StudyCircleRole; joinedAtMs: number; lastReadAtMs: number } =>
        item !== null
    )
    .sort((a, b) => {
      const aActivity = a.circle.lastMessage?.createdAtMs || a.circle.createdAtMs;
      const bActivity = b.circle.lastMessage?.createdAtMs || b.circle.createdAtMs;
      return bActivity - aActivity;
    });
}

export async function fetchStudyCircleMembers(groupId: string): Promise<StudyCircleMember[]> {
  const snap = await getDocs(collection(db, "studyGroups", groupId, "members"));
  return snap.docs
    .map((d) => docToMember(d.id, d.data()))
    .sort((a, b) => {
      if (a.role === "creator" && b.role !== "creator") return -1;
      if (a.role !== "creator" && b.role === "creator") return 1;
      return a.joinedAtMs - b.joinedAtMs;
    });
}

// ─── Authenticated API helper ─────────────────────────────────────────────────

async function authFetchJson<T>(url: string, init: RequestInit): Promise<T> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error("Please sign in to perform this action.");
  }

  const doRequest = async (forceRefresh: boolean) => {
    const idToken = await currentUser.getIdToken(forceRefresh);
    return fetch(url, {
      ...init,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${idToken}`,
        ...(init.headers ?? {}),
      },
    });
  };

  let res = await doRequest(false);
  // Automatically refresh the Firebase ID token once if the server returns 401
  if (res.status === 401) {
    res = await doRequest(true);
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(typeof data?.error === "string" ? data.error : `Request failed (HTTP ${res.status})`);
  }
  return data as T;
}

export async function createStudyCircleApi(
  input: CreateStudyCircleInput
): Promise<{ group: StudyCircle; inviteCode: string | null }> {
  return authFetchJson<{ group: StudyCircle; inviteCode: string | null }>(
    "/api/study-circles/create",
    {
      method: "POST",
      body: JSON.stringify(input),
    }
  );
}

export async function joinStudyCircleApi(params: {
  groupId?: string;
  inviteCode?: string;
}): Promise<{ group: StudyCircle; alreadyMember?: boolean }> {
  return authFetchJson<{ group: StudyCircle; alreadyMember?: boolean }>(
    "/api/study-circles/join",
    {
      method: "POST",
      body: JSON.stringify(params),
    }
  );
}

export async function leaveStudyCircleApi(groupId: string): Promise<{ success: boolean }> {
  return authFetchJson<{ success: boolean }>("/api/study-circles/leave", {
    method: "POST",
    body: JSON.stringify({ groupId }),
  });
}

export async function updateStudyCircleApi(
  groupId: string,
  patch: UpdateStudyCircleInput
): Promise<{ group: StudyCircle; inviteCode: string | null }> {
  return authFetchJson<{ group: StudyCircle; inviteCode: string | null }>(
    `/api/study-circles/${encodeURIComponent(groupId)}`,
    {
      method: "PATCH",
      body: JSON.stringify(patch),
    }
  );
}

export async function deleteStudyCircleApi(groupId: string): Promise<{ success: boolean }> {
  return authFetchJson<{ success: boolean }>(
    `/api/study-circles/${encodeURIComponent(groupId)}`,
    {
      method: "DELETE",
    }
  );
}

export async function getInviteCodeApi(groupId: string): Promise<{ inviteCode: string | null }> {
  return authFetchJson<{ inviteCode: string | null }>(
    `/api/study-circles/invite?groupId=${encodeURIComponent(groupId)}`,
    {
      method: "GET",
    }
  );
}

export async function regenerateInviteCodeApi(groupId: string): Promise<{ inviteCode: string }> {
  return authFetchJson<{ inviteCode: string }>("/api/study-circles/invite", {
    method: "POST",
    body: JSON.stringify({ groupId }),
  });
}

export async function removeStudyCircleMemberApi(
  groupId: string,
  memberUid: string
): Promise<{ success: boolean }> {
  return authFetchJson<{ success: boolean }>("/api/study-circles/members", {
    method: "DELETE",
    body: JSON.stringify({ groupId, memberUid }),
  });
}
