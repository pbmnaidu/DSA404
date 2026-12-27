import { NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { getAdminDb } from "@/integrations/firebase/admin.server";
import {
  generateInviteCode,
  isSafeGroupId,
  requireAuthenticatedCaller,
} from "@/lib/study-circles.server";

// GET: creator fetches the current private invitation code
export async function GET(req: Request) {
  try {
    const authResult = await requireAuthenticatedCaller(req);
    if ("errorResponse" in authResult) return authResult.errorResponse;
    const { caller } = authResult;

    const { searchParams } = new URL(req.url);
    const groupId = searchParams.get("groupId")?.trim() || "";
    if (!isSafeGroupId(groupId)) {
      return NextResponse.json({ error: "Invalid study circle ID." }, { status: 400 });
    }

    const db = getAdminDb();
    const groupSnap = await db.doc(`studyGroups/${groupId}`).get();
    if (!groupSnap.exists) {
      return NextResponse.json({ error: "Study circle not found." }, { status: 404 });
    }

    const groupData = groupSnap.data()!;
    if (groupData.creatorId !== caller.uid) {
      return NextResponse.json(
        { error: "Forbidden: Only the group creator can view the invitation code." },
        { status: 403 }
      );
    }

    const inviteSnap = await db.doc(`studyGroups/${groupId}/private/invite`).get();
    return NextResponse.json({
      inviteCode: inviteSnap.exists ? String(inviteSnap.data()?.code ?? "") || null : null,
    });
  } catch (err: any) {
    console.error("[api/study-circles/invite GET] Error:", err);
    return NextResponse.json({ error: "Failed to load invitation code." }, { status: 500 });
  }
}

// POST: creator generates or rotates the private invitation code atomically
export async function POST(req: Request) {
  try {
    const authResult = await requireAuthenticatedCaller(req);
    if ("errorResponse" in authResult) return authResult.errorResponse;
    const { caller } = authResult;

    const body = await req.json().catch(() => null);
    const groupId = typeof body?.groupId === "string" ? body.groupId.trim() : "";
    if (!isSafeGroupId(groupId)) {
      return NextResponse.json({ error: "Invalid study circle ID." }, { status: 400 });
    }

    const db = getAdminDb();

    const result = await db.runTransaction(async (tx) => {
      const groupRef = db.doc(`studyGroups/${groupId}`);
      const inviteRef = groupRef.collection("private").doc("invite");
      const [groupSnap, inviteSnap] = await Promise.all([tx.get(groupRef), tx.get(inviteRef)]);

      if (!groupSnap.exists) {
        return { status: 404, error: "Study circle not found." } as const;
      }
      if (groupSnap.data()!.creatorId !== caller.uid) {
        return {
          status: 403,
          error: "Forbidden: Only the group creator can manage invitation codes.",
        } as const;
      }
      if (groupSnap.data()!.visibility !== "private") {
        return {
          status: 400,
          error: "Invitation codes are only used for private study circles.",
        } as const;
      }

      let newCode = "";
      for (let attempt = 0; attempt < 5; attempt++) {
        const candidate = generateInviteCode();
        const existing = await tx.get(db.doc(`studyGroupInvites/${candidate}`));
        if (!existing.exists) {
          newCode = candidate;
          break;
        }
      }
      if (!newCode) {
        return { status: 500, error: "Could not generate a unique code. Please retry." } as const;
      }

      const oldCode = inviteSnap.exists ? String(inviteSnap.data()?.code ?? "") : "";
      if (oldCode && oldCode !== newCode) {
        tx.delete(db.doc(`studyGroupInvites/${oldCode}`));
      }

      tx.set(inviteRef, { code: newCode, updatedAt: FieldValue.serverTimestamp() });
      tx.set(db.doc(`studyGroupInvites/${newCode}`), {
        groupId,
        createdAt: FieldValue.serverTimestamp(),
      });

      return { status: 200, inviteCode: newCode } as const;
    });

    if ("error" in result) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    return NextResponse.json({ inviteCode: result.inviteCode });
  } catch (err: any) {
    console.error("[api/study-circles/invite POST] Error:", err);
    return NextResponse.json({ error: "Failed to regenerate invitation code." }, { status: 500 });
  }
}
