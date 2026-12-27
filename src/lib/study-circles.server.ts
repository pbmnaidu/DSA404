// src/lib/study-circles.server.ts
// Server-only helpers for Study Circles API routes.

import crypto from "node:crypto";
import { NextResponse } from "next/server";
import {
  extractBearerToken,
  getAdminDb,
  verifyIdToken,
} from "@/integrations/firebase/admin.server";
import {
  STUDY_CIRCLE_CATEGORIES,
  type StudyCircle,
  type StudyCircleCategory,
  type StudyCircleVisibility,
} from "./study-circles";

const INVITE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function generateInviteCode(): string {
  const bytes = crypto.randomBytes(8);
  let code = "";
  for (let i = 0; i < 8; i++) {
    code += INVITE_ALPHABET[bytes[i] % INVITE_ALPHABET.length];
  }
  return `DSA-${code}`;
}

export interface AuthedCaller {
  uid: string;
  displayName: string;
  username?: string;
  photoURL?: string;
}

export async function requireAuthenticatedCaller(
  req: Request
): Promise<{ caller: AuthedCaller } | { errorResponse: NextResponse }> {
  const idToken = extractBearerToken(req.headers.get("authorization"));
  if (!idToken) {
    return {
      errorResponse: NextResponse.json(
        { error: "Unauthorized: Please sign in first." },
        { status: 401 }
      ),
    };
  }

  let decoded;
  try {
    decoded = await verifyIdToken(idToken);
  } catch (err: any) {
    const errCode = typeof err?.code === "string" ? err.code : "";
    const errMsg = typeof err?.message === "string" ? err.message : String(err);
    console.warn("[study-circles.server] verifyIdToken failed:", errCode, errMsg);

    if (errMsg.includes("Missing Firebase Admin service-account env var")) {
      return {
        errorResponse: NextResponse.json(
          {
            error:
              "Server Firebase Admin credentials are not configured. Set FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, and FIREBASE_PRIVATE_KEY in your environment.",
            code: "ADMIN_CONFIG_MISSING",
          },
          { status: 500 }
        ),
      };
    }

    return {
      errorResponse: NextResponse.json(
        {
          error:
            errCode === "auth/id-token-expired"
              ? "Your session expired. Please refresh the page or sign in again."
              : `Unauthorized: Invalid or expired session${errCode ? ` (${errCode})` : ""}. Please sign in again.`,
          ...(errCode ? { code: errCode } : {}),
        },
        { status: 401 }
      ),
    };
  }

  const db = getAdminDb();
  const userSnap = await db.doc(`users/${decoded.uid}`).get().catch(() => null);
  const userData = userSnap?.exists ? userSnap.data() : undefined;

  const fallbackName =
    (typeof userData?.displayName === "string" && userData.displayName.trim()) ||
    decoded.name?.trim() ||
    (typeof userData?.username === "string" && userData.username.trim()) ||
    "Student";

  return {
    caller: {
      uid: decoded.uid,
      displayName: fallbackName,
      username: typeof userData?.username === "string" && userData.username ? userData.username : undefined,
      photoURL:
        (typeof userData?.photoURL === "string" && userData.photoURL) ||
        decoded.picture ||
        undefined,
    },
  };
}

export function validateGroupFields(input: {
  name?: unknown;
  description?: unknown;
  category?: unknown;
  visibility?: unknown;
  maxMembers?: unknown;
}): {
  valid: true;
  name: string;
  description: string;
  category: StudyCircleCategory;
  visibility: StudyCircleVisibility;
  maxMembers: number | null;
} | { valid: false; error: string } {
  const name = typeof input.name === "string" ? input.name.trim() : "";
  if (name.length < 3 || name.length > 80) {
    return { valid: false, error: "Group name must be between 3 and 80 characters." };
  }

  const description = typeof input.description === "string" ? input.description.trim() : "";
  if (description.length < 10 || description.length > 500) {
    return { valid: false, error: "Description must be between 10 and 500 characters." };
  }

  const category = String(input.category ?? "");
  if (!STUDY_CIRCLE_CATEGORIES.includes(category as StudyCircleCategory)) {
    return { valid: false, error: "Please select a valid category." };
  }

  const visibility = input.visibility === "private" ? "private" : input.visibility === "public" ? "public" : "";
  if (!visibility) {
    return { valid: false, error: "Visibility must be either public or private." };
  }

  let maxMembers: number | null = null;
  if (input.maxMembers !== null && input.maxMembers !== undefined && input.maxMembers !== "") {
    const parsed = Number(input.maxMembers);
    if (!Number.isInteger(parsed) || parsed < 2 || parsed > 500) {
      return { valid: false, error: "Maximum members must be a whole number between 2 and 500." };
    }
    maxMembers = parsed;
  }

  return {
    valid: true,
    name,
    description,
    category: category as StudyCircleCategory,
    visibility,
    maxMembers,
  };
}

export function serializeServerGroup(id: string, data: FirebaseFirestore.DocumentData): StudyCircle {
  const toMs = (val: unknown): number => {
    if (!val) return Date.now();
    if (typeof val === "number") return val;
    if (typeof val === "object" && val !== null) {
      const t = val as { toMillis?: () => number; seconds?: number };
      if (typeof t.toMillis === "function") return t.toMillis();
      if (typeof t.seconds === "number") return t.seconds * 1000;
    }
    return Date.now();
  };

  return {
    id,
    name: String(data.name ?? ""),
    description: String(data.description ?? ""),
    category: data.category as StudyCircleCategory,
    visibility: data.visibility === "private" ? "private" : "public",
    maxMembers:
      typeof data.maxMembers === "number" && Number.isFinite(data.maxMembers) ? data.maxMembers : null,
    memberCount: typeof data.memberCount === "number" ? data.memberCount : 1,
    creatorId: String(data.creatorId ?? ""),
    creatorName: String(data.creatorName ?? "Student"),
    creatorUsername: typeof data.creatorUsername === "string" ? data.creatorUsername : undefined,
    creatorPhotoURL: typeof data.creatorPhotoURL === "string" ? data.creatorPhotoURL : undefined,
    createdAtMs: toMs(data.createdAt),
    updatedAtMs: toMs(data.updatedAt),
  };
}

export function isSafeGroupId(raw: string): boolean {
  return typeof raw === "string" && raw.trim().length > 0 && !raw.includes("/") && raw.length <= 128;
}
