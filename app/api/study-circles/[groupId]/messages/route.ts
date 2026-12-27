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
  QUESTION_DIFFICULTIES,
  QUESTION_PLATFORMS,
  buildMessagePreview,
  docToChatMessage,
  type ChatCodeLanguage,
  type ChatCodePayload,
  type ChatMessageType,
  type ChatQuestionPayload,
  type ChatReplySnapshot,
  type QuestionDifficulty,
  type QuestionPlatform,
} from "@/lib/study-circle-chat";
import { inspectQuestionUrl, isSafeHttpUrl } from "@/lib/study-circle-url-utils";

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

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
    }

    const type: ChatMessageType =
      body.type === "question" || body.type === "code" ? body.type : "text";
    const isDoubt = Boolean(body.isDoubt);

    let text = "";
    let questionPayload: ChatQuestionPayload | undefined;
    let codePayload: ChatCodePayload | undefined;

    if (type === "text") {
      text = typeof body.text === "string" ? body.text.trim() : "";
      if (!text) {
        return NextResponse.json({ error: "Message cannot be empty." }, { status: 400 });
      }
      if (text.length > CHAT_LIMITS.MAX_TEXT_LENGTH) {
        return NextResponse.json(
          { error: `Message must be under ${CHAT_LIMITS.MAX_TEXT_LENGTH} characters.` },
          { status: 400 }
        );
      }
    } else if (type === "question") {
      const q = body.question;
      if (!q || typeof q !== "object") {
        return NextResponse.json({ error: "Question details are required." }, { status: 400 });
      }
      const link = typeof q.link === "string" ? q.link.trim() : "";
      if (link) {
        if (link.length > CHAT_LIMITS.MAX_URL_LENGTH || !isSafeHttpUrl(link)) {
          return NextResponse.json(
            { error: "Problem link must be a valid http:// or https:// URL." },
            { status: 400 }
          );
        }
      }

      const urlInfo = link ? inspectQuestionUrl(link) : null;
      const rawTitle = typeof q.title === "string" ? q.title.trim() : "";
      const title = rawTitle || urlInfo?.suggestedTitle || "";
      const statement = typeof q.statement === "string" ? q.statement.trim() : "";
      const platform = QUESTION_PLATFORMS.includes(q.platform as QuestionPlatform)
        ? (q.platform as QuestionPlatform)
        : urlInfo?.platform ?? "Custom / Other";
      const difficulty = QUESTION_DIFFICULTIES.includes(q.difficulty as QuestionDifficulty)
        ? (q.difficulty as QuestionDifficulty)
        : "Medium";

      if (title.length < 2 || title.length > CHAT_LIMITS.MAX_QUESTION_TITLE_LENGTH) {
        return NextResponse.json(
          { error: `Provide a question title (2-${CHAT_LIMITS.MAX_QUESTION_TITLE_LENGTH} chars) or a valid problem URL.` },
          { status: 400 }
        );
      }
      // Allow sharing ANY question URL without forcing a long statement; require statement only if no URL
      if (!link && statement.length < 5) {
        return NextResponse.json(
          { error: "Provide either a question URL or a problem statement/approach (at least 5 characters)." },
          { status: 400 }
        );
      }
      if (statement.length > CHAT_LIMITS.MAX_QUESTION_DESC_LENGTH) {
        return NextResponse.json(
          { error: `Problem statement/approach must be under ${CHAT_LIMITS.MAX_QUESTION_DESC_LENGTH} characters.` },
          { status: 400 }
        );
      }

      questionPayload = {
        title,
        platform,
        difficulty,
        statement,
        ...(link ? { link } : {}),
      };
      text = statement || link;
    } else if (type === "code") {
      const c = body.code;
      if (!c || typeof c !== "object") {
        return NextResponse.json({ error: "Code details are required." }, { status: 400 });
      }
      const code = typeof c.code === "string" ? c.code.replace(/\r\n/g, "\n") : "";
      const explanation = typeof c.explanation === "string" ? c.explanation.trim() : "";
      const language = CHAT_LANGUAGES.includes(c.language as ChatCodeLanguage)
        ? (c.language as ChatCodeLanguage)
        : "Other";

      if (!code.trim()) {
        return NextResponse.json({ error: "Code cannot be empty." }, { status: 400 });
      }
      if (code.length > CHAT_LIMITS.MAX_CODE_LENGTH) {
        return NextResponse.json(
          { error: `Code snippet must be under ${CHAT_LIMITS.MAX_CODE_LENGTH} characters.` },
          { status: 400 }
        );
      }
      if (explanation.length > CHAT_LIMITS.MAX_EXPLANATION_LENGTH) {
        return NextResponse.json(
          { error: `Explanation must be under ${CHAT_LIMITS.MAX_EXPLANATION_LENGTH} characters.` },
          { status: 400 }
        );
      }

      codePayload = {
        language,
        code,
        ...(explanation ? { explanation } : {}),
      };
      text = explanation;
    }

    // Optional reply snapshot (re-verified server-side for message integrity)
    let replyTo: ChatReplySnapshot | undefined;
    const rawReplyId =
      body.replyTo && typeof body.replyTo === "object" && typeof body.replyTo.messageId === "string"
        ? body.replyTo.messageId.trim()
        : "";

    const db = getAdminDb();
    const groupRef = db.doc(`studyGroups/${groupId}`);
    const memberRef = groupRef.collection("members").doc(caller.uid);

    const [groupSnap, memberSnap] = await Promise.all([
      groupRef.get(),
      memberRef.get(),
    ]);

    if (!groupSnap.exists) {
      return NextResponse.json({ error: "Study circle not found." }, { status: 404 });
    }

    const isCreator = groupSnap.data()!.creatorId === caller.uid;
    if (!isCreator && !memberSnap.exists) {
      return NextResponse.json(
        { error: "Forbidden: Only members of this study circle can send messages." },
        { status: 403 }
      );
    }

    if (rawReplyId && isSafeGroupId(rawReplyId)) {
      const origSnap = await groupRef.collection("messages").doc(rawReplyId).get();
      if (origSnap.exists) {
        const origData = origSnap.data()!;
        const origDeleted = Boolean(origData.deleted);
        const origType: ChatMessageType =
          origData.type === "question" || origData.type === "code" ? origData.type : "text";
        replyTo = {
          messageId: origSnap.id,
          senderUid: String(origData.senderUid ?? ""),
          senderName: String(origData.senderName ?? "Student"),
          type: origType,
          preview: origDeleted
            ? "This message was deleted"
            : buildMessagePreview({
                type: origType,
                text: String(origData.text ?? ""),
                question: origData.question as ChatQuestionPayload | undefined,
                code: origData.code as ChatCodePayload | undefined,
              }),
        };
      }
    }

    const msgRef = groupRef.collection("messages").doc();
    const preview = buildMessagePreview({
      type,
      text,
      question: questionPayload,
      code: codePayload,
    });
    const nowMs = Date.now();

    const docData: Record<string, unknown> = {
      type,
      senderUid: caller.uid,
      senderName: caller.displayName,
      ...(caller.username ? { senderUsername: caller.username } : {}),
      ...(caller.photoURL ? { senderPhotoURL: caller.photoURL } : {}),
      text,
      ...(questionPayload ? { question: questionPayload } : {}),
      ...(codePayload ? { code: codePayload } : {}),
      ...(replyTo ? { replyTo } : {}),
      isDoubt: isDoubt || type === "question",
      resolved: false,
      reactions: {},
      edited: false,
      deleted: false,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    };

    const batch = db.batch();
    batch.set(msgRef, docData);
    batch.update(groupRef, {
      lastMessage: {
        messageId: msgRef.id,
        type,
        senderUid: caller.uid,
        senderName: caller.displayName,
        preview,
        createdAt: FieldValue.serverTimestamp(),
      },
      updatedAt: FieldValue.serverTimestamp(),
    });
    batch.set(
      db.doc(`users/${caller.uid}/studyCircles/${groupId}`),
      { lastReadAt: FieldValue.serverTimestamp() },
      { merge: true }
    );
    await batch.commit();

    return NextResponse.json(
      {
        message: docToChatMessage(msgRef.id, {
          ...docData,
          createdAt: nowMs,
          updatedAt: nowMs,
        }),
      },
      { status: 201 }
    );
  } catch (err: any) {
    console.error("[api/study-circles/[groupId]/messages POST] Error:", err);
    return NextResponse.json(
      { error: "Failed to send message." },
      { status: 500 }
    );
  }
}
