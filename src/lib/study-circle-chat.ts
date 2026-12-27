// src/lib/study-circle-chat.ts
// Shared types, validation limits, real-time Firestore listeners (with pagination),
// and authenticated API wrappers for Study Circle group chat.

import {
  collection,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  startAfter,
  type QueryDocumentSnapshot,
  type Unsubscribe,
} from "firebase/firestore";
import { auth, db } from "@/integrations/firebase/client";

export type ChatMessageType = "text" | "question" | "code";

export const CHAT_LANGUAGES = [
  "Python",
  "Java",
  "C",
  "C++",
  "JavaScript",
  "TypeScript",
  "Go",
  "Rust",
  "SQL",
  "Other",
] as const;

export type ChatCodeLanguage = (typeof CHAT_LANGUAGES)[number];

export const QUESTION_PLATFORMS = [
  "LeetCode",
  "Codeforces",
  "CodeChef",
  "GeeksforGeeks",
  "HackerRank",
  "HackerEarth",
  "AtCoder",
  "Custom / Other",
] as const;

export type QuestionPlatform = (typeof QUESTION_PLATFORMS)[number];

export const QUESTION_DIFFICULTIES = ["Easy", "Medium", "Hard"] as const;
export type QuestionDifficulty = (typeof QUESTION_DIFFICULTIES)[number];

export const CHAT_REACTIONS = ["👍", "❤️", "🔥", "💡", "✅", "🎉"] as const;
export type ChatReactionEmoji = (typeof CHAT_REACTIONS)[number];

export const CHAT_LIMITS = {
  MAX_TEXT_LENGTH: 4000,
  MAX_CODE_LENGTH: 20000,
  MAX_EXPLANATION_LENGTH: 4000,
  MAX_QUESTION_TITLE_LENGTH: 160,
  MAX_QUESTION_DESC_LENGTH: 4000,
  MAX_URL_LENGTH: 500,
  PAGE_SIZE: 30,
} as const;

export interface ChatQuestionPayload {
  title: string;
  platform: QuestionPlatform;
  difficulty: QuestionDifficulty;
  link?: string;
  statement: string;
}

export interface ChatCodePayload {
  language: ChatCodeLanguage;
  code: string;
  explanation?: string;
}

export interface ChatReplySnapshot {
  messageId: string;
  senderUid: string;
  senderName: string;
  type: ChatMessageType;
  preview: string;
}

export interface StudyCircleMessage {
  id: string;
  type: ChatMessageType;
  senderUid: string;
  senderName: string;
  senderUsername?: string;
  senderPhotoURL?: string;
  text: string;
  question?: ChatQuestionPayload;
  code?: ChatCodePayload;
  replyTo?: ChatReplySnapshot;
  isDoubt: boolean;
  resolved: boolean;
  resolvedByUid?: string;
  resolvedByName?: string;
  resolvedAtMs?: number;
  reactions: Record<string, string[]>;
  edited: boolean;
  deleted: boolean;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface StudyCircleLastMessage {
  messageId: string;
  type: ChatMessageType;
  senderUid: string;
  senderName: string;
  preview: string;
  createdAtMs: number;
}

export interface SendMessageInput {
  type: ChatMessageType;
  text?: string;
  question?: ChatQuestionPayload;
  code?: ChatCodePayload;
  replyTo?: ChatReplySnapshot;
  isDoubt?: boolean;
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

export function buildMessagePreview(input: {
  type: ChatMessageType;
  text?: string;
  question?: ChatQuestionPayload;
  code?: ChatCodePayload;
}): string {
  if (input.type === "question" && input.question) {
    return `Question: ${input.question.title}`.slice(0, 120);
  }
  if (input.type === "code" && input.code) {
    const note = input.code.explanation?.trim();
    return (note ? `${input.code.language} · ${note}` : `${input.code.language} code solution`).slice(0, 120);
  }
  return String(input.text ?? "").trim().replace(/\s+/g, " ").slice(0, 120);
}

export function docToChatMessage(
  id: string,
  data: Record<string, unknown>
): StudyCircleMessage {
  const reactionsRaw = data.reactions;
  const reactions: Record<string, string[]> = {};
  if (reactionsRaw && typeof reactionsRaw === "object") {
    for (const [emoji, uids] of Object.entries(reactionsRaw as Record<string, unknown>)) {
      if (Array.isArray(uids)) {
        const clean = uids.filter((u): u is string => typeof u === "string");
        if (clean.length > 0) reactions[emoji] = clean;
      }
    }
  }

  return {
    id,
    type:
      data.type === "question" || data.type === "code" ? data.type : "text",
    senderUid: String(data.senderUid ?? ""),
    senderName: String(data.senderName ?? "Student"),
    senderUsername:
      typeof data.senderUsername === "string" ? data.senderUsername : undefined,
    senderPhotoURL:
      typeof data.senderPhotoURL === "string" ? data.senderPhotoURL : undefined,
    text: String(data.text ?? ""),
    question:
      data.question && typeof data.question === "object"
        ? (data.question as ChatQuestionPayload)
        : undefined,
    code:
      data.code && typeof data.code === "object"
        ? (data.code as ChatCodePayload)
        : undefined,
    replyTo:
      data.replyTo && typeof data.replyTo === "object"
        ? (data.replyTo as ChatReplySnapshot)
        : undefined,
    isDoubt: Boolean(data.isDoubt),
    resolved: Boolean(data.resolved),
    resolvedByUid:
      typeof data.resolvedByUid === "string" ? data.resolvedByUid : undefined,
    resolvedByName:
      typeof data.resolvedByName === "string" ? data.resolvedByName : undefined,
    resolvedAtMs: toMs(data.resolvedAt) || undefined,
    reactions,
    edited: Boolean(data.edited),
    deleted: Boolean(data.deleted),
    createdAtMs: toMs(data.createdAt),
    updatedAtMs: toMs(data.updatedAt),
  };
}

// ─── Real-time Firestore listener (latest page) ───────────────────────────────

export function subscribeLatestMessages(
  groupId: string,
  pageSize: number = CHAT_LIMITS.PAGE_SIZE,
  onData: (
    messages: StudyCircleMessage[],
    oldestDoc: QueryDocumentSnapshot | null,
    hasMore: boolean
  ) => void,
  onError: (err: unknown) => void
): Unsubscribe {
  const q = query(
    collection(db, "studyGroups", groupId, "messages"),
    orderBy("createdAt", "desc"),
    limit(pageSize)
  );

  return onSnapshot(
    q,
    (snap) => {
      const docs = snap.docs;
      const messages = docs
        .map((d) => docToChatMessage(d.id, d.data()))
        .reverse(); // chronological order (oldest -> newest)
      const oldestDoc = docs.length > 0 ? docs[docs.length - 1] : null;
      const hasMore = docs.length >= pageSize;
      onData(messages, oldestDoc, hasMore);
    },
    (err) => {
      onError(err);
    }
  );
}

// ─── Pagination: load older messages before a cursor ──────────────────────────

export async function fetchOlderMessages(
  groupId: string,
  cursorDoc: QueryDocumentSnapshot,
  pageSize: number = CHAT_LIMITS.PAGE_SIZE
): Promise<{
  messages: StudyCircleMessage[];
  oldestDoc: QueryDocumentSnapshot | null;
  hasMore: boolean;
}> {
  const q = query(
    collection(db, "studyGroups", groupId, "messages"),
    orderBy("createdAt", "desc"),
    startAfter(cursorDoc),
    limit(pageSize)
  );
  const snap = await getDocs(q);
  const docs = snap.docs;
  const messages = docs.map((d) => docToChatMessage(d.id, d.data())).reverse();
  const oldestDoc = docs.length > 0 ? docs[docs.length - 1] : null;
  return {
    messages,
    oldestDoc,
    hasMore: docs.length >= pageSize,
  };
}

// ─── Authenticated server API calls ───────────────────────────────────────────

async function chatAuthFetch<T>(url: string, init: RequestInit): Promise<T> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error("Please sign in to participate in Study Circle discussions.");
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
    throw new Error(
      typeof data?.error === "string"
        ? data.error
        : `Request failed (HTTP ${res.status})`
    );
  }
  return data as T;
}

export async function sendStudyCircleMessageApi(
  groupId: string,
  input: SendMessageInput
): Promise<{ message: StudyCircleMessage }> {
  return chatAuthFetch<{ message: StudyCircleMessage }>(
    `/api/study-circles/${encodeURIComponent(groupId)}/messages`,
    {
      method: "POST",
      body: JSON.stringify(input),
    }
  );
}

export async function editStudyCircleMessageApi(
  groupId: string,
  messageId: string,
  patch: {
    text?: string;
    question?: ChatQuestionPayload;
    code?: ChatCodePayload;
    isDoubt?: boolean;
  }
): Promise<{ success: boolean }> {
  return chatAuthFetch<{ success: boolean }>(
    `/api/study-circles/${encodeURIComponent(groupId)}/messages/${encodeURIComponent(messageId)}`,
    {
      method: "PATCH",
      body: JSON.stringify({ action: "edit", ...patch }),
    }
  );
}

export async function toggleMessageReactionApi(
  groupId: string,
  messageId: string,
  emoji: ChatReactionEmoji
): Promise<{ success: boolean }> {
  return chatAuthFetch<{ success: boolean }>(
    `/api/study-circles/${encodeURIComponent(groupId)}/messages/${encodeURIComponent(messageId)}`,
    {
      method: "PATCH",
      body: JSON.stringify({ action: "react", emoji }),
    }
  );
}

export async function setDoubtResolvedApi(
  groupId: string,
  messageId: string,
  resolved: boolean
): Promise<{ success: boolean }> {
  return chatAuthFetch<{ success: boolean }>(
    `/api/study-circles/${encodeURIComponent(groupId)}/messages/${encodeURIComponent(messageId)}`,
    {
      method: "PATCH",
      body: JSON.stringify({ action: "resolve", resolved }),
    }
  );
}

export async function deleteStudyCircleMessageApi(
  groupId: string,
  messageId: string
): Promise<{ success: boolean }> {
  return chatAuthFetch<{ success: boolean }>(
    `/api/study-circles/${encodeURIComponent(groupId)}/messages/${encodeURIComponent(messageId)}`,
    {
      method: "DELETE",
    }
  );
}

export async function markStudyCircleReadApi(
  groupId: string
): Promise<{ success: boolean }> {
  return chatAuthFetch<{ success: boolean }>(
    `/api/study-circles/${encodeURIComponent(groupId)}/read`,
    {
      method: "POST",
    }
  );
}
