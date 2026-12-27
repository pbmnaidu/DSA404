import { NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { getAdminDb } from "@/integrations/firebase/admin.server";
import {
  isSafeGroupId,
  requireAuthenticatedCaller,
} from "@/lib/study-circles.server";

export async function POST(
  req: Request,
  context: { params: Promise<{ groupId: string }> }
) {
  try {
    const authResult = await requireAuthenticatedCaller(req);
    if ("errorResponse" in authResult) return authResult.errorResponse;
    const { caller } = authResult;

    const { groupId } = await context.params;
    if (!isSafeGroupId(groupId)) {
      return NextResponse.json({ error: "Invalid study circle ID." }, { status: 400 });
    }

    const db = getAdminDb();
    const groupRef = db.doc(`studyGroups/${groupId}`);
    const memberRef = groupRef.collection("members").doc(caller.uid);
    const [groupSnap, memberSnap] = await Promise.all([groupRef.get(), memberRef.get()]);

    if (!groupSnap.exists) {
      return NextResponse.json({ error: "Study circle not found." }, { status: 404 });
    }

    const isCreator = groupSnap.data()!.creatorId === caller.uid;
    if (!isCreator && !memberSnap.exists) {
      return NextResponse.json({ error: "Forbidden." }, { status: 403 });
    }

    await db.doc(`users/${caller.uid}/studyCircles/${groupId}`).set(
      { lastReadAt: FieldValue.serverTimestamp() },
      { merge: true }
    );

    return NextResponse.json({ success: true });
  } catch (err: any) {
    console.error("[api/study-circles/[groupId]/read POST] Error:", err);
    return NextResponse.json({ error: "Failed to mark messages as read." }, { status: 500 });
  }
}
