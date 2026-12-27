import { NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { getAdminDb } from "@/integrations/firebase/admin.server";
import {
  generateInviteCode,
  requireAuthenticatedCaller,
  serializeServerGroup,
  validateGroupFields,
} from "@/lib/study-circles.server";

export async function POST(req: Request) {
  try {
    const authResult = await requireAuthenticatedCaller(req);
    if ("errorResponse" in authResult) return authResult.errorResponse;
    const { caller } = authResult;

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
    }

    const validated = validateGroupFields(body);
    if (!validated.valid) {
      return NextResponse.json({ error: validated.error }, { status: 400 });
    }

    const db = getAdminDb();
    const groupRef = db.collection("studyGroups").doc();
    const memberRef = groupRef.collection("members").doc(caller.uid);
    const userIndexRef = db.doc(`users/${caller.uid}/studyCircles/${groupRef.id}`);

    let inviteCode: string | null = null;
    const nowMs = Date.now();

    await db.runTransaction(async (tx) => {
      if (validated.visibility === "private") {
        // Guarantee unique invite code inside the transaction
        for (let attempt = 0; attempt < 5; attempt++) {
          const candidate = generateInviteCode();
          const lookupRef = db.doc(`studyGroupInvites/${candidate}`);
          const existing = await tx.get(lookupRef);
          if (!existing.exists) {
            inviteCode = candidate;
            break;
          }
        }
        if (!inviteCode) {
          throw new Error("Could not generate a unique invitation code. Please retry.");
        }
      }

      const groupData: Record<string, unknown> = {
        id: groupRef.id,
        name: validated.name,
        description: validated.description,
        category: validated.category,
        visibility: validated.visibility,
        maxMembers: validated.maxMembers,
        memberCount: 1,
        creatorId: caller.uid,
        creatorName: caller.displayName,
        ...(caller.username ? { creatorUsername: caller.username } : {}),
        ...(caller.photoURL ? { creatorPhotoURL: caller.photoURL } : {}),
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      };

      tx.set(groupRef, groupData);
      tx.set(memberRef, {
        uid: caller.uid,
        displayName: caller.displayName,
        ...(caller.username ? { username: caller.username } : {}),
        ...(caller.photoURL ? { photoURL: caller.photoURL } : {}),
        role: "creator",
        joinedAt: FieldValue.serverTimestamp(),
      });
      tx.set(userIndexRef, {
        groupId: groupRef.id,
        role: "creator",
        joinedAt: FieldValue.serverTimestamp(),
      });

      if (inviteCode) {
        tx.set(groupRef.collection("private").doc("invite"), {
          code: inviteCode,
          updatedAt: FieldValue.serverTimestamp(),
        });
        tx.set(db.doc(`studyGroupInvites/${inviteCode}`), {
          groupId: groupRef.id,
          createdAt: FieldValue.serverTimestamp(),
        });
      }
    });

    const group = serializeServerGroup(groupRef.id, {
      id: groupRef.id,
      name: validated.name,
      description: validated.description,
      category: validated.category,
      visibility: validated.visibility,
      maxMembers: validated.maxMembers,
      memberCount: 1,
      creatorId: caller.uid,
      creatorName: caller.displayName,
      creatorUsername: caller.username,
      creatorPhotoURL: caller.photoURL,
      createdAt: nowMs,
      updatedAt: nowMs,
    });

    return NextResponse.json({ group, inviteCode }, { status: 201 });
  } catch (err: any) {
    console.error("[api/study-circles/create] Error:", err);
    return NextResponse.json(
      { error: err?.message || "Failed to create study circle." },
      { status: 500 }
    );
  }
}
