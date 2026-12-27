import { NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { getAdminDb } from "@/integrations/firebase/admin.server";
import {
  generateInviteCode,
  isSafeGroupId,
  requireAuthenticatedCaller,
  serializeServerGroup,
  validateGroupFields,
} from "@/lib/study-circles.server";

export async function PATCH(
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

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
    }

    const db = getAdminDb();

    const result = await db.runTransaction(async (tx) => {
      const groupRef = db.doc(`studyGroups/${groupId}`);
      const inviteRef = groupRef.collection("private").doc("invite");
      const [groupSnap, inviteSnap] = await Promise.all([tx.get(groupRef), tx.get(inviteRef)]);

      if (!groupSnap.exists) {
        return { status: 404, error: "Study circle not found." } as const;
      }

      const existing = groupSnap.data()!;
      if (existing.creatorId !== caller.uid) {
        return {
          status: 403,
          error: "Forbidden: Only the group creator can edit this study circle.",
        } as const;
      }

      const validated = validateGroupFields({
        name: body.name ?? existing.name,
        description: body.description ?? existing.description,
        category: body.category ?? existing.category,
        visibility: body.visibility ?? existing.visibility,
        maxMembers: body.maxMembers !== undefined ? body.maxMembers : existing.maxMembers,
      });

      if (!validated.valid) {
        return { status: 400, error: validated.error } as const;
      }

      const currentCount = typeof existing.memberCount === "number" ? existing.memberCount : 1;
      if (validated.maxMembers !== null && validated.maxMembers < currentCount) {
        return {
          status: 400,
          error: `Maximum members cannot be less than the current member count (${currentCount}).`,
        } as const;
      }

      const oldCode = inviteSnap.exists ? String(inviteSnap.data()?.code ?? "") : "";
      let nextInviteCode: string | null = oldCode || null;

      if (validated.visibility === "private" && !oldCode) {
        let generated = "";
        for (let attempt = 0; attempt < 5; attempt++) {
          const candidate = generateInviteCode();
          const existingCodeSnap = await tx.get(db.doc(`studyGroupInvites/${candidate}`));
          if (!existingCodeSnap.exists) {
            generated = candidate;
            break;
          }
        }
        if (!generated) {
          return { status: 500, error: "Could not generate an invitation code. Please retry." } as const;
        }
        nextInviteCode = generated;
        tx.set(inviteRef, { code: generated, updatedAt: FieldValue.serverTimestamp() });
        tx.set(db.doc(`studyGroupInvites/${generated}`), {
          groupId,
          createdAt: FieldValue.serverTimestamp(),
        });
      } else if (validated.visibility === "public") {
        nextInviteCode = null;
        if (oldCode) {
          tx.delete(db.doc(`studyGroupInvites/${oldCode}`));
        }
        if (inviteSnap.exists) {
          tx.delete(inviteRef);
        }
      }

      const updates = {
        name: validated.name,
        description: validated.description,
        category: validated.category,
        visibility: validated.visibility,
        maxMembers: validated.maxMembers,
        updatedAt: FieldValue.serverTimestamp(),
      };
      tx.update(groupRef, updates);

      return {
        status: 200,
        inviteCode: nextInviteCode,
        group: serializeServerGroup(groupSnap.id, { ...existing, ...updates, updatedAt: Date.now() }),
      } as const;
    });

    if ("error" in result) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    return NextResponse.json({ group: result.group, inviteCode: result.inviteCode });
  } catch (err: any) {
    console.error("[api/study-circles/[groupId] PATCH] Error:", err);
    return NextResponse.json({ error: "Failed to update study circle." }, { status: 500 });
  }
}

export async function DELETE(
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
    const groupSnap = await groupRef.get();
    if (!groupSnap.exists) {
      return NextResponse.json({ error: "Study circle not found." }, { status: 404 });
    }

    if (groupSnap.data()!.creatorId !== caller.uid) {
      return NextResponse.json(
        { error: "Forbidden: Only the group creator can delete this study circle." },
        { status: 403 }
      );
    }

    // Load members, messages, and private invite before deleting
    const [membersSnap, messagesSnap, inviteSnap] = await Promise.all([
      groupRef.collection("members").get(),
      groupRef.collection("messages").get(),
      groupRef.collection("private").doc("invite").get(),
    ]);

    const inviteCode = inviteSnap.exists ? String(inviteSnap.data()?.code ?? "") : "";

    // Delete member subdocs, messages, and per-user index docs in chunks well under 500 writes
    const refsToDelete: FirebaseFirestore.DocumentReference[] = [];
    for (const mDoc of membersSnap.docs) {
      refsToDelete.push(mDoc.ref);
      refsToDelete.push(db.doc(`users/${mDoc.id}/studyCircles/${groupId}`));
    }
    for (const msgDoc of messagesSnap.docs) {
      refsToDelete.push(msgDoc.ref);
    }
    if (inviteSnap.exists) refsToDelete.push(inviteSnap.ref);
    if (inviteCode) refsToDelete.push(db.doc(`studyGroupInvites/${inviteCode}`));
    refsToDelete.push(groupRef);

    const BATCH_SIZE = 400;
    for (let i = 0; i < refsToDelete.length; i += BATCH_SIZE) {
      const batch = db.batch();
      for (const ref of refsToDelete.slice(i, i + BATCH_SIZE)) {
        batch.delete(ref);
      }
      await batch.commit();
    }

    return NextResponse.json({ success: true });
  } catch (err: any) {
    console.error("[api/study-circles/[groupId] DELETE] Error:", err);
    return NextResponse.json({ error: "Failed to delete study circle." }, { status: 500 });
  }
}
