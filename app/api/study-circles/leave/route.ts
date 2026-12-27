import { NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { getAdminDb } from "@/integrations/firebase/admin.server";
import {
  isSafeGroupId,
  requireAuthenticatedCaller,
} from "@/lib/study-circles.server";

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
      const memberRef = groupRef.collection("members").doc(caller.uid);
      const userIndexRef = db.doc(`users/${caller.uid}/studyCircles/${groupId}`);

      const [groupSnap, memberSnap] = await Promise.all([tx.get(groupRef), tx.get(memberRef)]);
      if (!groupSnap.exists) {
        return { status: 404, error: "Study circle not found." } as const;
      }

      const groupData = groupSnap.data()!;
      if (groupData.creatorId === caller.uid) {
        return {
          status: 400,
          error: "Group creators cannot leave their own circle. You can delete the circle instead.",
        } as const;
      }

      if (!memberSnap.exists) {
        // Clean up any stale index doc
        tx.delete(userIndexRef);
        return { status: 404, error: "You are not a member of this study circle." } as const;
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
    console.error("[api/study-circles/leave] Error:", err);
    return NextResponse.json(
      { error: err?.message || "Failed to leave study circle." },
      { status: 500 }
    );
  }
}
