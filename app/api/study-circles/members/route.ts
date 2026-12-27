import { NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { getAdminDb } from "@/integrations/firebase/admin.server";
import {
  isSafeGroupId,
  requireAuthenticatedCaller,
} from "@/lib/study-circles.server";

// DELETE: creator removes a member from the study circle atomically
export async function DELETE(req: Request) {
  try {
    const authResult = await requireAuthenticatedCaller(req);
    if ("errorResponse" in authResult) return authResult.errorResponse;
    const { caller } = authResult;

    const body = await req.json().catch(() => null);
    const groupId = typeof body?.groupId === "string" ? body.groupId.trim() : "";
    const memberUid = typeof body?.memberUid === "string" ? body.memberUid.trim() : "";

    if (!isSafeGroupId(groupId) || !isSafeGroupId(memberUid)) {
      return NextResponse.json({ error: "Invalid group or member ID." }, { status: 400 });
    }

    const db = getAdminDb();

    const result = await db.runTransaction(async (tx) => {
      const groupRef = db.doc(`studyGroups/${groupId}`);
      const memberRef = groupRef.collection("members").doc(memberUid);
      const userIndexRef = db.doc(`users/${memberUid}/studyCircles/${groupId}`);

      const [groupSnap, memberSnap] = await Promise.all([tx.get(groupRef), tx.get(memberRef)]);
      if (!groupSnap.exists) {
        return { status: 404, error: "Study circle not found." } as const;
      }

      const groupData = groupSnap.data()!;
      if (groupData.creatorId !== caller.uid) {
        return {
          status: 403,
          error: "Forbidden: Only the group creator can remove members.",
        } as const;
      }

      if (memberUid === caller.uid) {
        return {
          status: 400,
          error: "You cannot remove yourself as creator. Delete the group instead.",
        } as const;
      }

      if (!memberSnap.exists) {
        tx.delete(userIndexRef);
        return { status: 404, error: "Member not found in this study circle." } as const;
      }

      const currentCount = typeof groupData.memberCount === "number" ? groupData.memberCount : 1;
      tx.delete(memberRef);
      tx.delete(userIndexRef);
      tx.update(groupRef, {
        memberCount: Math.max(0, currentCount - 1),
        updatedAt: FieldValue.serverTimestamp(),
      });

      return { status: 200 } as const;
    });

    if ("error" in result) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    return NextResponse.json({ success: true });
  } catch (err: any) {
    console.error("[api/study-circles/members DELETE] Error:", err);
    return NextResponse.json({ error: "Failed to remove member." }, { status: 500 });
  }
}
