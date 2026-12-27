import { NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { getAdminDb } from "@/integrations/firebase/admin.server";
import { normalizeInviteCode } from "@/lib/study-circles";
import {
  isSafeGroupId,
  requireAuthenticatedCaller,
  serializeServerGroup,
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

    const rawGroupId = typeof body.groupId === "string" ? body.groupId.trim() : "";
    const rawInviteCode =
      typeof body.inviteCode === "string" ? normalizeInviteCode(body.inviteCode) : "";

    if (!rawGroupId && !rawInviteCode) {
      return NextResponse.json(
        { error: "Provide either a group ID or an invitation code." },
        { status: 400 }
      );
    }

    const db = getAdminDb();

    const result = await db.runTransaction(async (tx) => {
      let targetGroupId = rawGroupId;

      if (rawInviteCode) {
        const inviteSnap = await tx.get(db.doc(`studyGroupInvites/${rawInviteCode}`));
        if (!inviteSnap.exists) {
          return { status: 404, error: "Invalid invitation code. Please double-check and try again." } as const;
        }
        const linkedGroupId = String(inviteSnap.data()?.groupId ?? "");
        if (!isSafeGroupId(linkedGroupId)) {
          return { status: 404, error: "This invitation code is no longer valid." } as const;
        }
        if (targetGroupId && targetGroupId !== linkedGroupId) {
          return { status: 403, error: "Invitation code does not match this study circle." } as const;
        }
        targetGroupId = linkedGroupId;
      }

      if (!isSafeGroupId(targetGroupId)) {
        return { status: 400, error: "Invalid study circle ID." } as const;
      }

      const groupRef = db.doc(`studyGroups/${targetGroupId}`);
      const groupSnap = await tx.get(groupRef);
      if (!groupSnap.exists) {
        return { status: 404, error: "Study circle not found." } as const;
      }

      const groupData = groupSnap.data()!;
      const memberRef = groupRef.collection("members").doc(caller.uid);
      const memberSnap = await tx.get(memberRef);

      if (memberSnap.exists) {
        return {
          status: 200,
          alreadyMember: true,
          group: serializeServerGroup(groupSnap.id, groupData),
        } as const;
      }

      if (groupData.visibility === "private") {
        if (!rawInviteCode) {
          return {
            status: 403,
            error: "This is a private study circle. Please enter a valid invitation code.",
          } as const;
        }
        const privateInviteSnap = await tx.get(groupRef.collection("private").doc("invite"));
        const storedCode = privateInviteSnap.exists
          ? normalizeInviteCode(String(privateInviteSnap.data()?.code ?? ""))
          : "";
        if (!storedCode || storedCode !== rawInviteCode) {
          return {
            status: 403,
            error: "Invalid invitation code. Please request a fresh code from the group creator.",
          } as const;
        }
      }

      const currentCount = typeof groupData.memberCount === "number" ? groupData.memberCount : 0;
      const maxMembers =
        typeof groupData.maxMembers === "number" && groupData.maxMembers > 0
          ? groupData.maxMembers
          : null;

      if (maxMembers !== null && currentCount >= maxMembers) {
        return {
          status: 409,
          error: "This study circle has reached its maximum member limit.",
        } as const;
      }

      const nextCount = currentCount + 1;

      tx.set(memberRef, {
        uid: caller.uid,
        displayName: caller.displayName,
        ...(caller.username ? { username: caller.username } : {}),
        ...(caller.photoURL ? { photoURL: caller.photoURL } : {}),
        role: "member",
        joinedAt: FieldValue.serverTimestamp(),
      });
      tx.set(db.doc(`users/${caller.uid}/studyCircles/${targetGroupId}`), {
        groupId: targetGroupId,
        role: "member",
        joinedAt: FieldValue.serverTimestamp(),
      });
      tx.update(groupRef, {
        memberCount: nextCount,
        updatedAt: FieldValue.serverTimestamp(),
      });

      return {
        status: 200,
        alreadyMember: false,
        group: serializeServerGroup(groupSnap.id, { ...groupData, memberCount: nextCount }),
      } as const;
    });

    if ("error" in result) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    return NextResponse.json({
      group: result.group,
      alreadyMember: result.alreadyMember,
    });
  } catch (err: any) {
    console.error("[api/study-circles/join] Error:", err);
    return NextResponse.json(
      { error: err?.message || "Failed to join study circle." },
      { status: 500 }
    );
  }
}
