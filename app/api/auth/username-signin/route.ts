import { NextResponse } from "next/server";
import { getAdminAuth, getAdminDb, sanitizeEnvVar } from "@/integrations/firebase/admin.server";

const USERNAME_REGEX = /^[a-z0-9_-]{3,20}$/;

/**
 * Server-side username sign-in endpoint.
 * Prevents leaking account email addresses to unauthenticated clients:
 *   1. Resolves username -> uid via `usernames/{username}` (or `users` doc fallback).
 *   2. Fetches account email server-side via Firebase Admin Auth.
 *   3. Verifies password against Firebase Identity Toolkit REST API.
 *   4. Returns a Firebase Custom Token so the client completes login via
 *      `signInWithCustomToken(auth, customToken)` without ever seeing the email.
 */
export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => null);
    const rawUsername = typeof body?.username === "string" ? body.username.trim().toLowerCase() : "";
    const password = typeof body?.password === "string" ? body.password : "";

    if (!USERNAME_REGEX.test(rawUsername) || !password) {
      return NextResponse.json(
        { error: "Invalid username or password." },
        { status: 400 }
      );
    }

    const apiKey = sanitizeEnvVar(process.env.NEXT_PUBLIC_FIREBASE_API_KEY);
    if (!apiKey) {
      return NextResponse.json(
        { error: "Authentication service is not configured." },
        { status: 500 }
      );
    }

    const adminDb = getAdminDb();
    const adminAuth = await getAdminAuth();

    let uid: string | null = null;
    const unameSnap = await adminDb.doc(`usernames/${rawUsername}`).get();
    if (unameSnap.exists) {
      uid = (unameSnap.data()?.uid as string) || null;
    } else {
      const fallback = await adminDb
        .collection("users")
        .where("username", "==", rawUsername)
        .limit(1)
        .get();
      if (!fallback.empty) {
        uid = fallback.docs[0].id;
      }
    }

    if (!uid) {
      return NextResponse.json(
        { error: "Invalid username or password." },
        { status: 401 }
      );
    }

    const userRecord = await adminAuth.getUser(uid).catch(() => null);
    if (!userRecord?.email) {
      return NextResponse.json(
        { error: "Invalid username or password." },
        { status: 401 }
      );
    }

    // Verify password using Firebase Auth REST API server-side
    const verifyRes = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: userRecord.email,
          password,
          returnSecureToken: false,
        }),
        cache: "no-store",
      }
    );

    if (!verifyRes.ok) {
      return NextResponse.json(
        { error: "Invalid username or password." },
        { status: 401 }
      );
    }

    const customToken = await adminAuth.createCustomToken(uid);
    return NextResponse.json({ customToken });
  } catch (err) {
    console.error("[api/auth/username-signin] Error:", err);
    return NextResponse.json(
      { error: "Unable to sign in right now. Please try again." },
      { status: 500 }
    );
  }
}
