import { NextResponse } from "next/server";
import { sendEmail } from "@/lib/email";
import {
  extractBearerToken,
  getAdminDb,
  verifyIdToken,
} from "@/integrations/firebase/admin.server";

const ADMIN_EMAILS = [
  "404dsatracker@gmail.com",
  ...(process.env.ADMIN_EMAILS
    ? process.env.ADMIN_EMAILS.split(",").map((e) => e.trim().toLowerCase())
    : []),
];

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function POST(req: Request) {
  try {
    // 1. Require valid Firebase Auth ID token
    const idToken = extractBearerToken(req.headers.get("authorization"));
    if (!idToken) {
      return NextResponse.json(
        { error: "Unauthorized: Missing Bearer token" },
        { status: 401 }
      );
    }

    let decoded;
    try {
      decoded = await verifyIdToken(idToken);
    } catch {
      return NextResponse.json(
        { error: "Unauthorized: Invalid or expired token" },
        { status: 401 }
      );
    }

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
    }

    const recipient = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    if (!recipient || !EMAIL_REGEX.test(recipient)) {
      return NextResponse.json({ error: "Missing or invalid recipient email" }, { status: 400 });
    }

    // 2. Authorize recipient: users may only email their own account email (or private profile email), unless admin
    const tokenEmail = decoded.email?.trim().toLowerCase() || "";
    const isAdmin = Boolean(tokenEmail && ADMIN_EMAILS.includes(tokenEmail));

    let allowed = isAdmin || (tokenEmail !== "" && recipient === tokenEmail);
    if (!allowed) {
      try {
        const db = getAdminDb();
        const privSnap = await db.doc(`users/${decoded.uid}/private/profile`).get();
        const privEmail = privSnap.exists
          ? String(privSnap.data()?.email ?? "").trim().toLowerCase()
          : "";
        if (privEmail && recipient === privEmail) {
          allowed = true;
        }
      } catch {
        // fail closed
      }
    }

    if (!allowed) {
      return NextResponse.json(
        { error: "Forbidden: You can only send reminder emails to your own email address" },
        { status: 403 }
      );
    }

    const rawSubject = typeof body.subject === "string" ? body.subject.trim() : "";
    const rawMessage = typeof body.message === "string" ? body.message.trim() : "";

    const emailSubject = (rawSubject || "👋 Welcome to DSA⁴⁰⁴!").slice(0, 200);
    const emailText = (
      rawMessage ||
      `Hello!\n\nThanks for logging in to our website. Your email reminders and contest alerts are now active.\n\nKeep grinding your DSA goals!\n\n- DSA⁴⁰⁴ Team`
    ).slice(0, 5000);

    await sendEmail(recipient, emailSubject, emailText);

    return NextResponse.json({ success: true, sentTo: recipient });
  } catch (err: any) {
    console.error("[api/send-email] Error:", err);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
