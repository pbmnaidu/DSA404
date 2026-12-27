import { NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { getAdminDb } from "@/integrations/firebase/admin.server";
import {
  isSafeGroupId,
  requireAuthenticatedCaller,
} from "@/lib/study-circles.server";
import {
  CHAT_LANGUAGES,
  CHAT_LIMITS,
  CHAT_REACTIONS,
  QUESTION_DIFFICULTIES,
  QUESTION_PLATFORMS,
  buildMessagePreview,
  type ChatCodeLanguage,
  type ChatMessageType,
  type ChatReactionEmoji,
  type QuestionDifficulty,
  type QuestionPlatform,
} from "@/lib/study-circle-chat";
import { inspectQuestionUrl, isSafeHttpUrl } from "@/lib/study-circle-url-utils";

export async function PATCH(
  req: Request,
  context: { params: Promise<{ groupId: string; messageId: string }> }
) {
  try {
    const authResult = await requireAuthenticatedCaller(req);
    if ("errorResponse" in authResult) return authResult.errorResponse;
    const { caller } = authResult;

    const { groupId, messageId } = await context.params;
    if (!isSafeGroupId(groupId) || !isSafeGroupId(messageId)) {
      return NextResponse.json({ error: "Invalid identifier." }, { status: 400 });
    }

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
    }

    const action = String(body.action ?? "");
    const db = getAdminDb();
    const groupRef = db.doc(`studyGroups/${groupId}`);
    const memberRef = groupRef.collection("members").doc(caller.uid);
    const msgRef = groupRef.collection("messages").doc(messageId);

    const result = await db.runTransaction(async (tx) => {
      const [groupSnap, memberSnap, msgSnap] = await Promise.all([
        tx.get(groupRef),
        tx.get(memberRef),
        tx.get(msgRef),
      ]);

      if (!groupSnap.exists) {
        return { status: 404, error: "Study circle not found." } as const;
      }
      if (!msgSnap.exists) {
        return { status: 404, error: "Message not found." } as const;
      }

      const groupData = groupSnap.data()!;
      const msgData = msgSnap.data()!;
      const isCreator = groupData.creatorId === caller.uid;
      const isMember = isCreator || memberSnap.exists;

      if (!isMember) {
        return {
          status: 403,
          error: "Forbidden: Only members of this study circle can interact with messages.",
        } as const;
      }

      if (msgData.deleted) {
        return { status: 400, error: "Deleted messages cannot be modified." } as const;
      }

      // 1. Toggle emoji reaction (any group member)
      if (action === "react") {
        const emoji = String(body.emoji ?? "");
        if (!CHAT_REACTIONS.includes(emoji as ChatReactionEmoji)) {
          return { status: 400, error: "Unsupported reaction emoji." } as const;
        }
        const reactions: Record<string, string[]> =
          msgData.reactions && typeof msgData.reactions === "object"
            ? { ...(msgData.reactions as Record<string, string[]>) }
            : {};
        const current = Array.isArray(reactions[emoji]) ? [...reactions[emoji]] : [];
        const idx = current.indexOf(caller.uid);
        if (idx >= 0) {
          current.splice(idx, 1);
        } else {
          current.push(caller.uid);
        }
        if (current.length > 0) {
          reactions[emoji] = current;
        } else {
          delete reactions[emoji];
        }
        tx.update(msgRef, { reactions });
        return { status: 200 } as const;
      }

      // 2. Mark doubt as resolved/unresolved (author or group creator)
      if (action === "resolve") {
        const isAuthor = msgData.senderUid === caller.uid;
        if (!isAuthor && !isCreator) {
          return {
            status: 403,
            error: "Only the message author or group creator can mark a doubt as resolved.",
          } as const;
        }
        const resolved = Boolean(body.resolved);
        tx.update(msgRef, {
          isDoubt: true,
          resolved,
          resolvedByUid: resolved ? caller.uid : FieldValue.delete(),
          resolvedByName: resolved ? caller.displayName : FieldValue.delete(),
          resolvedAt: resolved ? FieldValue.serverTimestamp() : FieldValue.delete(),
          updatedAt: FieldValue.serverTimestamp(),
        });
        return { status: 200 } as const;
      }

      // 3. Edit message content (author ONLY)
      if (action === "edit") {
        if (msgData.senderUid !== caller.uid) {
          return {
            status: 403,
            error: "Forbidden: You can only edit your own messages.",
          } as const;
        }

        const msgType: ChatMessageType =
          msgData.type === "question" || msgData.type === "code" ? msgData.type : "text";
        const updates: Record<string, unknown> = {
          edited: true,
          updatedAt: FieldValue.serverTimestamp(),
        };

        let nextPreview = "";
        if (msgType === "text") {
          const text = typeof body.text === "string" ? body.text.trim() : "";
          if (!text) {
            return { status: 400, error: "Message cannot be empty." } as const;
          }
          if (text.length > CHAT_LIMITS.MAX_TEXT_LENGTH) {
            return {
              status: 400,
              error: `Message must be under ${CHAT_LIMITS.MAX_TEXT_LENGTH} characters.`,
            } as const;
          }
          updates.text = text;
          if (typeof body.isDoubt === "boolean") updates.isDoubt = body.isDoubt;
          nextPreview = buildMessagePreview({ type: "text", text });
        } else if (msgType === "question") {
          const q = body.question;
          if (!q || typeof q !== "object") {
            return { status: 400, error: "Question details are required." } as const;
          }
          const link = typeof q.link === "string" ? q.link.trim() : "";
          if (link && (link.length > CHAT_LIMITS.MAX_URL_LENGTH || !isSafeHttpUrl(link))) {
            return { status: 400, error: "Invalid question link URL." } as const;
          }
          const urlInfo = link ? inspectQuestionUrl(link) : null;
          const title = (typeof q.title === "string" ? q.title.trim() : "") || urlInfo?.suggestedTitle || "";
          const statement = typeof q.statement === "string" ? q.statement.trim() : "";
          const platform = QUESTION_PLATFORMS.includes(q.platform as QuestionPlatform)
            ? (q.platform as QuestionPlatform)
            : urlInfo?.platform ?? "Custom / Other";
          const difficulty = QUESTION_DIFFICULTIES.includes(q.difficulty as QuestionDifficulty)
            ? (q.difficulty as QuestionDifficulty)
            : "Medium";
          if (title.length < 2 || title.length > CHAT_LIMITS.MAX_QUESTION_TITLE_LENGTH) {
            return { status: 400, error: "Invalid question title length." } as const;
          }
          if (!link && statement.length < 5) {
            return { status: 400, error: "Provide a URL or question statement (at least 5 characters)." } as const;
          }
          if (statement.length > CHAT_LIMITS.MAX_QUESTION_DESC_LENGTH) {
            return { status: 400, error: "Invalid question statement length." } as const;
          }
          const question = { title, platform, difficulty, statement, ...(link ? { link } : {}) };
          updates.question = question;
          updates.text = statement || link;
          nextPreview = buildMessagePreview({ type: "question", question });
        } else {
          const c = body.code;
          if (!c || typeof c !== "object") {
            return { status: 400, error: "Code details are required." } as const;
          }
          const code = typeof c.code === "string" ? c.code.replace(/\r\n/g, "\n") : "";
          const explanation = typeof c.explanation === "string" ? c.explanation.trim() : "";
          const language = CHAT_LANGUAGES.includes(c.language as ChatCodeLanguage)
            ? (c.language as ChatCodeLanguage)
            : "Other";
          if (!code.trim() || code.length > CHAT_LIMITS.MAX_CODE_LENGTH) {
            return { status: 400, error: "Invalid code snippet length." } as const;
          }
          if (explanation.length > CHAT_LIMITS.MAX_EXPLANATION_LENGTH) {
            return { status: 400, error: "Explanation is too long." } as const;
          }
          const codePayload = { language, code, ...(explanation ? { explanation } : {}) };
          updates.code = codePayload;
          updates.text = explanation;
          nextPreview = buildMessagePreview({ type: "code", code: codePayload });
        }

        tx.update(msgRef, updates);

        // Keep group's lastMessage preview in sync if this was the latest message
        if (groupData.lastMessage?.messageId === messageId) {
          tx.update(groupRef, {
            "lastMessage.preview": nextPreview,
            updatedAt: FieldValue.serverTimestamp(),
          });
        }

        return { status: 200 } as const;
      }

      return { status: 400, error: "Unsupported message action." } as const;
    });

    if ("error" in result) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    return NextResponse.json({ success: true });
  } catch (err: any) {
    console.error("[api/study-circles/[groupId]/messages/[messageId] PATCH] Error:", err);
    return NextResponse.json({ error: "Failed to update message." }, { status: 500 });
  }
}

export async function DELETE(
  req: Request,
  context: { params: Promise<{ groupId: string; messageId: string }> }
) {
  try {
    const authResult = await requireAuthenticatedCaller(req);
    if ("errorResponse" in authResult) return authResult.errorResponse;
    const { caller } = authResult;

    const { groupId, messageId } = await context.params;
    if (!isSafeGroupId(groupId) || !isSafeGroupId(messageId)) {
      return NextResponse.json({ error: "Invalid identifier." }, { status: 400 });
    }

    const db = getAdminDb();
    const groupRef = db.doc(`studyGroups/${groupId}`);
    const msgRef = groupRef.collection("messages").doc(messageId);

    const result = await db.runTransaction(async (tx) => {
      const [groupSnap, msgSnap] = await Promise.all([tx.get(groupRef), tx.get(msgRef)]);
      if (!groupSnap.exists) {
        return { status: 404, error: "Study circle not found." } as const;
      }
      if (!msgSnap.exists) {
        return { status: 404, error: "Message not found." } as const;
      }

      const groupData = groupSnap.data()!;
      const msgData = msgSnap.data()!;
      const isCreator = groupData.creatorId === caller.uid;
      const isAuthor = msgData.senderUid === caller.uid;

      if (!isAuthor && !isCreator) {
        return {
          status: 403,
          error: "Forbidden: Only the message author or group creator can delete this message.",
        } as const;
      }

      tx.update(msgRef, {
        deleted: true,
        text: "",
        question: FieldValue.delete(),
        code: FieldValue.delete(),
        reactions: {},
        updatedAt: FieldValue.serverTimestamp(),
      });

      if (groupData.lastMessage?.messageId === messageId) {
        tx.update(groupRef, {
          "lastMessage.preview": "This message was deleted",
          updatedAt: FieldValue.serverTimestamp(),
        });
      }

      return { status: 200 } as const;
    });

    if ("error" in result) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    return NextResponse.json({ success: true });
  } catch (err: any) {
    console.error("[api/study-circles/[groupId]/messages/[messageId] DELETE] Error:", err);
    return NextResponse.json({ error: "Failed to delete message." }, { status: 500 });
  }
}
