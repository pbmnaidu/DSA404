"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { doc, getDoc, type QueryDocumentSnapshot } from "firebase/firestore";
import {
  ArrowLeft,
  Send,
  MessageSquare,
  HelpCircle,
  Code2,
  Reply,
  SmilePlus,
  Pencil,
  Trash2,
  CheckCircle2,
  Circle,
  Search,
  X,
  Users,
  Lock,
  Globe,
  ExternalLink,
  Loader2,
  AlertCircle,
  Crown,
  ChevronUp,
  Sparkles,
  Link2,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import { db } from "@/integrations/firebase/client";
import { useAuth } from "@/hooks/useAuth";
import { isGuestUser } from "@/lib/guest-data";
import {
  fetchStudyCircleMembers,
  type StudyCircle,
  type StudyCircleMember,
  type StudyCircleCategory,
  STUDY_CIRCLE_CATEGORIES,
} from "@/lib/study-circles";
import {
  CHAT_LANGUAGES,
  CHAT_LIMITS,
  CHAT_REACTIONS,
  QUESTION_DIFFICULTIES,
  QUESTION_PLATFORMS,
  buildMessagePreview,
  deleteStudyCircleMessageApi,
  editStudyCircleMessageApi,
  fetchOlderMessages,
  markStudyCircleReadApi,
  sendStudyCircleMessageApi,
  setDoubtResolvedApi,
  subscribeLatestMessages,
  toggleMessageReactionApi,
  type ChatCodeLanguage,
  type ChatMessageType,
  type ChatReactionEmoji,
  type ChatReplySnapshot,
  type QuestionDifficulty,
  type QuestionPlatform,
  type StudyCircleMessage,
} from "@/lib/study-circle-chat";
import { SyntaxHighlightedCode } from "@/components/SyntaxHighlightedCode";
import {
  ALLOWED_CODE_IMPORT_ACCEPT,
  detectLanguageFromFilename,
  extractUrlsFromText,
  inspectQuestionUrl,
  isSafeHttpUrl,
  splitTextWithUrls,
} from "@/lib/study-circle-url-utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { cn } from "@/lib/utils";

type ChatFilter = "all" | "questions" | "links" | "code" | "unresolved";

const DIFFICULTY_STYLES: Record<QuestionDifficulty, string> = {
  Easy: "border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
  Medium: "border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-400",
  Hard: "border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-400",
};

function fmtTime(ms: number): string {
  if (!ms) return "";
  return new Date(ms).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function fmtDayLabel(ms: number): string {
  if (!ms) return "";
  const d = new Date(ms);
  const now = new Date();
  const sameDay = (a: Date, b: Date) =>
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate();

  if (sameDay(d, now)) return "Today";
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (sameDay(d, yesterday)) return "Yesterday";
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

function dateKey(ms: number): string {
  if (!ms) return "unknown";
  const d = new Date(ms);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

export function StudyCircleChatPage({ groupId }: { groupId: string }) {
  const { user } = useAuth();
  const isGuest = isGuestUser(user?.uid);
  const currentUid = user && !isGuest ? user.uid : "";

  const [circle, setCircle] = useState<StudyCircle | null>(null);
  const [members, setMembers] = useState<StudyCircleMember[]>([]);
  const [loadingCircle, setLoadingCircle] = useState(true);
  const [accessError, setAccessError] = useState<string | null>(null);
  const [isAuthorizedMember, setIsAuthorizedMember] = useState(false);

  // Messages state (latest live page + paginated older pages)
  const [liveMessages, setLiveMessages] = useState<StudyCircleMessage[]>([]);
  const [olderMessages, setOlderMessages] = useState<StudyCircleMessage[]>([]);
  const [oldestCursor, setOldestCursor] = useState<QueryDocumentSnapshot | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMessages, setLoadingMessages] = useState(true);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [messagesError, setMessagesError] = useState<string | null>(null);

  // Search, filter & drawer
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [chatFilter, setChatFilter] = useState<ChatFilter>("all");
  const [membersOpen, setMembersOpen] = useState(false);

  // Composer state
  const [composerMode, setComposerMode] = useState<ChatMessageType>("text");
  const [textInput, setTextInput] = useState("");
  const [isDoubt, setIsDoubt] = useState(false);
  const [qTitle, setQTitle] = useState("");
  const [qPlatform, setQPlatform] = useState<QuestionPlatform>("LeetCode");
  const [qDifficulty, setQDifficulty] = useState<QuestionDifficulty>("Medium");
  const [qLink, setQLink] = useState("");
  const [qStatement, setQStatement] = useState("");
  const [cLang, setCLang] = useState<ChatCodeLanguage>("Python");
  const [cCode, setCCode] = useState("");
  const [cExplanation, setCExplanation] = useState("");
  const [replyTo, setReplyTo] = useState<ChatReplySnapshot | null>(null);
  const [sending, setSending] = useState(false);

  // Edit dialog state
  const [editingMsg, setEditingMsg] = useState<StudyCircleMessage | null>(null);
  const [editText, setEditText] = useState("");
  const [editQTitle, setEditQTitle] = useState("");
  const [editQPlatform, setEditQPlatform] = useState<QuestionPlatform>("LeetCode");
  const [editQDifficulty, setEditQDifficulty] = useState<QuestionDifficulty>("Medium");
  const [editQLink, setEditQLink] = useState("");
  const [editQStatement, setEditQStatement] = useState("");
  const [editCLang, setEditCLang] = useState<ChatCodeLanguage>("Python");
  const [editCCode, setEditCCode] = useState("");
  const [editCExplanation, setEditCExplanation] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);

  const [highlightedId, setHighlightedId] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const codeFileInputRef = useRef<HTMLInputElement>(null);
  const seenMsgIdsRef = useRef<Set<string>>(new Set());
  const initialSnapshotRef = useRef(true);
  const shouldAutoScrollRef = useRef(true);

  // 1. Load group & verify membership
  useEffect(() => {
    if (!groupId || !currentUid) {
      setLoadingCircle(false);
      return;
    }

    let cancelled = false;
    setLoadingCircle(true);
    setAccessError(null);

    (async () => {
      try {
        const gSnap = await getDoc(doc(db, "studyGroups", groupId));
        if (cancelled) return;
        if (!gSnap.exists()) {
          setAccessError("Study circle not found.");
          setIsAuthorizedMember(false);
          return;
        }
        const d = gSnap.data();
        const loaded: StudyCircle = {
          id: gSnap.id,
          name: String(d.name ?? ""),
          description: String(d.description ?? ""),
          category: (STUDY_CIRCLE_CATEGORIES.includes(d.category as StudyCircleCategory)
            ? d.category
            : "Data Structures and Algorithms") as StudyCircleCategory,
          visibility: d.visibility === "private" ? "private" : "public",
          maxMembers: typeof d.maxMembers === "number" ? d.maxMembers : null,
          memberCount: typeof d.memberCount === "number" ? d.memberCount : 0,
          creatorId: String(d.creatorId ?? ""),
          creatorName: String(d.creatorName ?? "Student"),
          creatorUsername: typeof d.creatorUsername === "string" ? d.creatorUsername : undefined,
          creatorPhotoURL: typeof d.creatorPhotoURL === "string" ? d.creatorPhotoURL : undefined,
          createdAtMs: d.createdAt?.toMillis?.() ?? 0,
          updatedAtMs: d.updatedAt?.toMillis?.() ?? 0,
        };
        setCircle(loaded);

        const memberSnap = await getDoc(doc(db, "studyGroups", groupId, "members", currentUid));
        if (cancelled) return;
        const allowed = loaded.creatorId === currentUid || memberSnap.exists();
        setIsAuthorizedMember(allowed);

        if (allowed) {
          fetchStudyCircleMembers(groupId)
            .then((list) => {
              if (!cancelled) setMembers(list);
            })
            .catch(() => {});
        } else {
          setAccessError("Only members of this study circle can view and participate in its discussion.");
        }
      } catch (err: any) {
        if (!cancelled) {
          setIsAuthorizedMember(false);
          if (err?.code === "permission-denied") {
            setAccessError("You do not have access to this study circle's discussion. Join the circle first or verify Firestore rules are deployed.");
          } else {
            setAccessError(err?.message || "Failed to load study circle.");
          }
        }
      } finally {
        if (!cancelled) setLoadingCircle(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [groupId, currentUid]);

  // 2. Real-time Firestore listener for latest messages page
  useEffect(() => {
    if (!groupId || !currentUid || !isAuthorizedMember) {
      setLoadingMessages(false);
      return;
    }

    setLoadingMessages(true);
    setMessagesError(null);
    initialSnapshotRef.current = true;
    seenMsgIdsRef.current = new Set();

    const unsub = subscribeLatestMessages(
      groupId,
      CHAT_LIMITS.PAGE_SIZE,
      (msgs, cursor, more) => {
        // Notify for brand-new messages sent by other members after initial load
        if (initialSnapshotRef.current) {
          msgs.forEach((m) => seenMsgIdsRef.current.add(m.id));
          initialSnapshotRef.current = false;
          setOldestCursor((prev) => prev ?? cursor);
          setHasMore(more);
        } else {
          const fresh = msgs.filter(
            (m) => !seenMsgIdsRef.current.has(m.id) && m.senderUid !== currentUid && !m.deleted
          );
          msgs.forEach((m) => seenMsgIdsRef.current.add(m.id));
          if (fresh.length > 0) {
            const latest = fresh[fresh.length - 1];
            const preview = buildMessagePreview({
              type: latest.type,
              text: latest.text,
              question: latest.question,
              code: latest.code,
            });
            toast.info(`${latest.senderName}`, {
              description: preview || "Sent a new message",
            });
            void markStudyCircleReadApi(groupId).catch(() => {});
          }
        }

        setLiveMessages(msgs);
        setLoadingMessages(false);

        if (shouldAutoScrollRef.current) {
          requestAnimationFrame(() => {
            bottomRef.current?.scrollIntoView({ behavior: "smooth" });
          });
        }
      },
      (err: any) => {
        setLoadingMessages(false);
        if (err?.code === "permission-denied") {
          setMessagesError(
            "Access denied by Firestore security rules. Please make sure you are a member and the updated firestore.rules for studyGroups/{groupId}/messages are deployed."
          );
        } else {
          setMessagesError(err?.message || "Failed to load group messages.");
        }
      }
    );

    // Mark as read when opening the chat
    void markStudyCircleReadApi(groupId).catch(() => {});

    return () => unsub();
  }, [groupId, currentUid, isAuthorizedMember]);

  // Combine paginated older messages + live tail without duplicates
  const allMessages = useMemo(() => {
    const map = new Map<string, StudyCircleMessage>();
    for (const m of olderMessages) map.set(m.id, m);
    for (const m of liveMessages) map.set(m.id, m);
    return Array.from(map.values()).sort((a, b) => a.createdAtMs - b.createdAtMs);
  }, [olderMessages, liveMessages]);

  // Search & filter messages within group
  const visibleMessages = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allMessages.filter((m) => {
      if (chatFilter === "questions" && m.type !== "question") return false;
      if (chatFilter === "code" && m.type !== "code") return false;
      if (chatFilter === "unresolved" && (!m.isDoubt || m.resolved || m.deleted)) return false;
      if (chatFilter === "links") {
        if (m.deleted) return false;
        const hasQuestionLink = Boolean(m.question?.link);
        const hasTextUrl = m.type === "text" && extractUrlsFromText(m.text).length > 0;
        if (!hasQuestionLink && !hasTextUrl) return false;
      }

      if (!q) return true;
      if (m.deleted) return false;
      const haystack = [
        m.senderName,
        m.text,
        m.question?.title,
        m.question?.platform,
        m.question?.statement,
        m.code?.language,
        m.code?.explanation,
        m.code?.code,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [allMessages, searchQuery, chatFilter]);

  const handleLoadOlder = async () => {
    if (!oldestCursor || loadingOlder) return;
    shouldAutoScrollRef.current = false;
    setLoadingOlder(true);
    try {
      const res = await fetchOlderMessages(groupId, oldestCursor, CHAT_LIMITS.PAGE_SIZE);
      setOlderMessages((prev) => [...res.messages, ...prev]);
      setOldestCursor(res.oldestDoc);
      setHasMore(res.hasMore);
    } catch (err: any) {
      toast.error("Could not load older messages", { description: err?.message });
    } finally {
      setLoadingOlder(false);
    }
  };

  const scrollToMessage = (messageId: string) => {
    const el = document.getElementById(`msg-${messageId}`);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      setHighlightedId(messageId);
      setTimeout(() => setHighlightedId(null), 2000);
    } else {
      toast.info("Older message", {
        description: "Click \"Load older messages\" to scroll back to the original message.",
      });
    }
  };

  const handleSend = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (sending) return;

    try {
      let payload: Parameters<typeof sendStudyCircleMessageApi>[1];

      if (composerMode === "text") {
        const trimmed = textInput.trim();
        if (!trimmed) return;
        if (trimmed.length > CHAT_LIMITS.MAX_TEXT_LENGTH) {
          toast.error(`Message must be under ${CHAT_LIMITS.MAX_TEXT_LENGTH} characters.`);
          return;
        }
        payload = {
          type: "text",
          text: trimmed,
          isDoubt,
          ...(replyTo ? { replyTo } : {}),
        };
      } else if (composerMode === "question") {
        const link = qLink.trim();
        if (link && !isSafeHttpUrl(link)) {
          toast.error("Problem link must start with http:// or https://");
          return;
        }
        const detected = link ? inspectQuestionUrl(link) : null;
        const title = qTitle.trim() || detected?.suggestedTitle || "";
        const statement = qStatement.trim();
        if (title.length < 2) {
          toast.error("Enter a question title or paste a valid question URL.");
          return;
        }
        if (!link && statement.length < 5) {
          toast.error("Provide either a question URL or a short problem statement/approach.");
          return;
        }
        payload = {
          type: "question",
          isDoubt: true,
          question: {
            title,
            platform: qTitle.trim() ? qPlatform : (detected?.platform ?? qPlatform),
            difficulty: qDifficulty,
            statement,
            ...(link ? { link } : {}),
          },
          ...(replyTo ? { replyTo } : {}),
        };
      } else {
        if (!cCode.trim()) {
          toast.error("Please paste your code solution before sending.");
          return;
        }
        if (cCode.length > CHAT_LIMITS.MAX_CODE_LENGTH) {
          toast.error(`Code must be under ${CHAT_LIMITS.MAX_CODE_LENGTH} characters.`);
          return;
        }
        payload = {
          type: "code",
          isDoubt,
          code: {
            language: cLang,
            code: cCode,
            ...(cExplanation.trim() ? { explanation: cExplanation.trim() } : {}),
          },
          ...(replyTo ? { replyTo } : {}),
        };
      }

      setSending(true);
      shouldAutoScrollRef.current = true;
      await sendStudyCircleMessageApi(groupId, payload);

      // Reset composer cleanly
      setTextInput("");
      setIsDoubt(false);
      setQTitle("");
      setQLink("");
      setQStatement("");
      setCCode("");
      setCExplanation("");
      setReplyTo(null);
      setComposerMode("text");
    } catch (err: any) {
      toast.error("Could not send message", { description: err?.message });
    } finally {
      setSending(false);
    }
  };

  const handleReact = async (msg: StudyCircleMessage, emoji: ChatReactionEmoji) => {
    try {
      await toggleMessageReactionApi(groupId, msg.id, emoji);
    } catch (err: any) {
      toast.error("Failed to react", { description: err?.message });
    }
  };

  const handleToggleResolve = async (msg: StudyCircleMessage) => {
    try {
      await setDoubtResolvedApi(groupId, msg.id, !msg.resolved);
      toast.success(!msg.resolved ? "Doubt marked as resolved!" : "Doubt reopened");
    } catch (err: any) {
      toast.error("Could not update status", { description: err?.message });
    }
  };

  const handleDelete = async (msg: StudyCircleMessage) => {
    try {
      await deleteStudyCircleMessageApi(groupId, msg.id);
      toast.success("Message deleted");
    } catch (err: any) {
      toast.error("Could not delete message", { description: err?.message });
    }
  };

  const openEdit = (msg: StudyCircleMessage) => {
    setEditingMsg(msg);
    if (msg.type === "text") {
      setEditText(msg.text);
    } else if (msg.type === "question" && msg.question) {
      setEditQTitle(msg.question.title);
      setEditQPlatform(msg.question.platform);
      setEditQDifficulty(msg.question.difficulty);
      setEditQLink(msg.question.link ?? "");
      setEditQStatement(msg.question.statement);
    } else if (msg.type === "code" && msg.code) {
      setEditCLang(msg.code.language);
      setEditCCode(msg.code.code);
      setEditCExplanation(msg.code.explanation ?? "");
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingMsg || savingEdit) return;
    setSavingEdit(true);
    try {
      if (editingMsg.type === "text") {
        await editStudyCircleMessageApi(groupId, editingMsg.id, { text: editText.trim() });
      } else if (editingMsg.type === "question") {
        await editStudyCircleMessageApi(groupId, editingMsg.id, {
          question: {
            title: editQTitle.trim(),
            platform: editQPlatform,
            difficulty: editQDifficulty,
            statement: editQStatement.trim(),
            ...(editQLink.trim() ? { link: editQLink.trim() } : {}),
          },
        });
      } else {
        await editStudyCircleMessageApi(groupId, editingMsg.id, {
          code: {
            language: editCLang,
            code: editCCode,
            ...(editCExplanation.trim() ? { explanation: editCExplanation.trim() } : {}),
          },
        });
      }
      toast.success("Message updated!");
      setEditingMsg(null);
    } catch (err: any) {
      toast.error("Could not edit message", { description: err?.message });
    } finally {
      setSavingEdit(false);
    }
  };

  const isCreator = Boolean(circle && currentUid && circle.creatorId === currentUid);

  const startReply = useCallback((msg: StudyCircleMessage) => {
    setReplyTo({
      messageId: msg.id,
      senderUid: msg.senderUid,
      senderName: msg.senderName,
      type: msg.type,
      preview: msg.deleted
        ? "This message was deleted"
        : buildMessagePreview({
            type: msg.type,
            text: msg.text,
            question: msg.question,
            code: msg.code,
          }),
    });
  }, []);

  const startCodeReply = useCallback(
    (msg: StudyCircleMessage) => {
      startReply(msg);
      setComposerMode("code");
      if (msg.type === "code" && msg.code?.language) {
        setCLang(msg.code.language);
      }
      requestAnimationFrame(() => {
        bottomRef.current?.scrollIntoView({ behavior: "smooth" });
      });
    },
    [startReply]
  );

  const handleQuestionUrlChange = useCallback((raw: string) => {
    setQLink(raw);
    const info = inspectQuestionUrl(raw);
    if (!info) return;
    setQPlatform(info.platform);
    setQTitle((prev) => (prev.trim() ? prev : info.suggestedTitle));
  }, []);

  const handleCodeFileImport = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (file.size > CHAT_LIMITS.MAX_CODE_LENGTH * 2) {
      toast.error(`File is too large. Please choose a code file under ${CHAT_LIMITS.MAX_CODE_LENGTH} characters.`);
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === "string" ? reader.result : "";
      if (!content.trim()) {
        toast.error("The selected file is empty.");
        return;
      }
      if (content.length > CHAT_LIMITS.MAX_CODE_LENGTH) {
        toast.error(`Code exceeds the ${CHAT_LIMITS.MAX_CODE_LENGTH} character limit.`);
        return;
      }
      setCCode(content.replace(/\r\n/g, "\n"));
      const detectedLang = detectLanguageFromFilename(file.name);
      if (detectedLang) setCLang(detectedLang);
      setCExplanation((prev) => (prev.trim() ? prev : `Shared from ${file.name}`));
      toast.success(`Loaded ${file.name}`);
    };
    reader.onerror = () => toast.error("Could not read selected file.");
    reader.readAsText(file);
  }, []);

  // Unauthenticated / Guest guard
  if (!currentUid || isGuest) {
    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-amber-500/30 bg-amber-500/5 p-8 text-center space-y-3 mt-6">
        <Lock className="size-10 text-amber-500 mx-auto" />
        <h1 className="text-xl font-bold text-foreground">Sign in to access Study Circle Chat</h1>
        <p className="text-sm text-muted-foreground">
          Group discussions are private to authenticated circle members.
        </p>
        <div className="flex justify-center gap-2 pt-2">
          <Button variant="outline" asChild>
            <Link href="/study-circles">Back to Circles</Link>
          </Button>
          <Button asChild>
            <Link href={`/auth?next=/study-circles/${groupId}`}>Sign In</Link>
          </Button>
        </div>
      </div>
    );
  }

  if (loadingCircle) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-16 w-full rounded-2xl" />
        <Skeleton className="h-[60vh] w-full rounded-2xl" />
      </div>
    );
  }

  if (accessError || !isAuthorizedMember || !circle) {
    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-destructive/40 bg-destructive/5 p-8 text-center space-y-3 mt-6">
        <AlertCircle className="size-10 text-destructive mx-auto" />
        <h1 className="text-xl font-bold text-foreground">Discussion Unavailable</h1>
        <p className="text-sm text-muted-foreground">
          {accessError || "Only members of this Study Circle can access its chat."}
        </p>
        <Button asChild variant="outline" className="mt-2">
          <Link href="/study-circles" className="gap-2">
            <ArrowLeft className="size-4" />
            Back to Study Circles
          </Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-[calc(100vh-8.5rem)] md:h-[calc(100vh-6rem)] min-h-[520px] rounded-2xl border border-border bg-card shadow-sm overflow-hidden">
      {/* ── Chat Header ── */}
      <header className="border-b border-border bg-card/95 backdrop-blur px-3 sm:px-5 py-3 shrink-0 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <Button variant="ghost" size="icon" asChild className="size-8 shrink-0">
              <Link href="/study-circles" aria-label="Back to Study Circles">
                <ArrowLeft className="size-4" />
              </Link>
            </Button>

            <div className="size-9 rounded-xl bg-primary/15 border border-primary/25 flex items-center justify-center text-primary shrink-0">
              <MessageSquare className="size-4.5" />
            </div>

            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h1 className="font-display text-sm sm:text-base font-bold text-foreground truncate">
                  {circle.name}
                </h1>
                {circle.visibility === "private" ? (
                  <Lock className="size-3.5 text-amber-500 shrink-0" />
                ) : (
                  <Globe className="size-3.5 text-emerald-500 shrink-0" />
                )}
              </div>
              <p className="text-[11px] text-muted-foreground truncate">
                {circle.memberCount} member{circle.memberCount === 1 ? "" : "s"} · {circle.category}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <Button
              variant={searchOpen ? "secondary" : "ghost"}
              size="icon"
              onClick={() => setSearchOpen((v) => !v)}
              className="size-8"
              title="Search messages"
              aria-label="Search messages"
            >
              <Search className="size-4" />
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setMembersOpen(true)}
              className="h-8 gap-1.5 text-xs px-2.5"
            >
              <Users className="size-4" />
              <span className="hidden sm:inline">Members</span>
            </Button>
          </div>
        </div>

        {/* Search & Filter Row */}
        <div className="flex flex-wrap items-center gap-2">
          {searchOpen && (
            <div className="relative flex-1 min-w-[180px]">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 size-3.5 text-muted-foreground" />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search messages, questions, code, or sender..."
                className="h-8 pl-8 pr-8 text-xs"
                autoFocus
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                >
                  <X className="size-3.5" />
                </button>
              )}
            </div>
          )}

          <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
            {(
              [
                { id: "all", label: "All" },
                { id: "questions", label: "Questions" },
                { id: "links", label: "Links" },
                { id: "code", label: "Code" },
                { id: "unresolved", label: "Open Doubts" },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setChatFilter(tab.id)}
                className={cn(
                  "rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer",
                  chatFilter === tab.id
                    ? "bg-primary text-primary-foreground"
                    : "bg-muted text-muted-foreground hover:text-foreground"
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      </header>

      {/* ── Scrollable Message Feed ── */}
      <div className="flex-1 overflow-y-auto px-3 sm:px-5 py-4 space-y-3 bg-background/40">
        {hasMore && !searchQuery && chatFilter === "all" && (
          <div className="flex justify-center pb-2">
            <Button
              variant="outline"
              size="sm"
              disabled={loadingOlder}
              onClick={() => void handleLoadOlder()}
              className="h-7 text-xs gap-1.5 rounded-full"
            >
              {loadingOlder ? (
                <Loader2 className="size-3 animate-spin" />
              ) : (
                <ChevronUp className="size-3.5" />
              )}
              Load older messages
            </Button>
          </div>
        )}

        {loadingMessages ? (
          <div className="space-y-3">
            <Skeleton className="h-16 w-2/3 rounded-2xl" />
            <Skeleton className="h-16 w-1/2 rounded-2xl ml-auto" />
            <Skeleton className="h-24 w-3/4 rounded-2xl" />
          </div>
        ) : messagesError ? (
          <div className="rounded-xl border border-destructive/40 bg-destructive/5 p-5 text-center space-y-2 my-8">
            <AlertCircle className="size-6 text-destructive mx-auto" />
            <p className="text-xs text-muted-foreground max-w-md mx-auto">{messagesError}</p>
          </div>
        ) : visibleMessages.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 text-center space-y-2.5">
            <div className="size-12 rounded-2xl bg-primary/10 flex items-center justify-center text-primary">
              <Sparkles className="size-6" />
            </div>
            <h3 className="text-sm font-semibold text-foreground">
              {searchQuery || chatFilter !== "all"
                ? "No matching messages"
                : "Start the discussion!"}
            </h3>
            <p className="text-xs text-muted-foreground max-w-xs">
              {searchQuery || chatFilter !== "all"
                ? "Try clearing your search or selecting the All filter."
                : "Send a message, share a DSA question, or post a code solution below."}
            </p>
          </div>
        ) : (
          visibleMessages.map((msg, idx) => {
            const isMine = msg.senderUid === currentUid;
            const prev = visibleMessages[idx - 1];
            const showDateSep =
              !prev || dateKey(prev.createdAtMs) !== dateKey(msg.createdAtMs);
            const initial = (msg.senderName || "S")[0]?.toUpperCase() ?? "S";
            const canResolve =
              !msg.deleted && (isMine || isCreator) && (msg.isDoubt || msg.type === "question");
            const canEdit = !msg.deleted && isMine;
            const canDelete = !msg.deleted && (isMine || isCreator);
            const isHighlighted = highlightedId === msg.id;

            return (
              <div key={msg.id} id={`msg-${msg.id}`}>
                {showDateSep && msg.createdAtMs > 0 && (
                  <div className="my-3 flex justify-center">
                    <span className="rounded-full border border-border bg-muted/80 px-3 py-0.5 text-[10px] font-medium text-muted-foreground">
                      {fmtDayLabel(msg.createdAtMs)}
                    </span>
                  </div>
                )}

                <div
                  className={cn(
                    "group flex items-end gap-2",
                    isMine ? "justify-end" : "justify-start"
                  )}
                >
                  {/* Sender Avatar (others) */}
                  {!isMine && (
                    <div className="size-7 rounded-full bg-primary/15 border border-primary/20 flex items-center justify-center overflow-hidden shrink-0 mb-1">
                      {msg.senderPhotoURL ? (
                        <img
                          src={msg.senderPhotoURL}
                          alt={msg.senderName}
                          className="size-full object-cover"
                        />
                      ) : (
                        <span className="text-[11px] font-bold text-primary">{initial}</span>
                      )}
                    </div>
                  )}

                  {/* Message Bubble */}
                  <div
                    className={cn(
                      "relative rounded-2xl border px-3.5 py-2.5 shadow-2xs transition-all",
                      msg.type === "code" ? "max-w-[92%] sm:max-w-[78%] w-full sm:w-auto" : "max-w-[85%] sm:max-w-[70%]",
                      isMine
                        ? "bg-primary/10 border-primary/25 rounded-br-sm"
                        : "bg-card border-border rounded-bl-sm",
                      isHighlighted && "ring-2 ring-primary ring-offset-2 ring-offset-background"
                    )}
                  >
                    {/* Sender header + status badges */}
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                      <div className="flex items-center gap-1.5 min-w-0">
                        {msg.senderUsername ? (
                          <Link
                            href={`/profile/${msg.senderUsername}`}
                            className="text-[11px] font-bold text-primary hover:underline truncate"
                          >
                            {isMine ? "You" : msg.senderName}
                          </Link>
                        ) : (
                          <span className="text-[11px] font-bold text-primary truncate">
                            {isMine ? "You" : msg.senderName}
                          </span>
                        )}

                        {msg.senderUid === circle.creatorId && (
                          <Crown className="size-3 text-amber-500 shrink-0" />
                        )}

                        {!msg.deleted && (msg.isDoubt || msg.type === "question") && (
                          <span
                            className={cn(
                              "inline-flex items-center gap-1 rounded-full px-1.5 py-0 text-[9px] font-semibold border",
                              msg.resolved
                                ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                                : "border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-400"
                            )}
                          >
                            {msg.resolved ? (
                              <>
                                <CheckCircle2 className="size-2.5" /> Resolved
                              </>
                            ) : (
                              <>
                                <HelpCircle className="size-2.5" /> Doubt
                              </>
                            )}
                          </span>
                        )}
                      </div>

                      {/* Quick action controls */}
                      {!msg.deleted && (
                        <div className="flex items-center gap-0.5 opacity-80 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
                          <button
                            type="button"
                            onClick={() => startReply(msg)}
                            className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer"
                            title="Reply"
                          >
                            <Reply className="size-3.5" />
                          </button>

                          <Popover>
                            <PopoverTrigger asChild>
                              <button
                                type="button"
                                className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer"
                                title="React"
                              >
                                <SmilePlus className="size-3.5" />
                              </button>
                            </PopoverTrigger>
                            <PopoverContent className="w-auto p-1.5 flex items-center gap-1">
                              {CHAT_REACTIONS.map((emoji) => (
                                <button
                                  key={emoji}
                                  type="button"
                                  onClick={() => void handleReact(msg, emoji)}
                                  className="rounded-lg p-1.5 text-base hover:bg-muted transition-transform hover:scale-110 cursor-pointer"
                                >
                                  {emoji}
                                </button>
                              ))}
                            </PopoverContent>
                          </Popover>

                          {canResolve && (
                            <button
                              type="button"
                              onClick={() => void handleToggleResolve(msg)}
                              className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-emerald-500 cursor-pointer"
                              title={msg.resolved ? "Reopen doubt" : "Mark doubt resolved"}
                            >
                              {msg.resolved ? (
                                <Circle className="size-3.5" />
                              ) : (
                                <CheckCircle2 className="size-3.5" />
                              )}
                            </button>
                          )}

                          {canEdit && (
                            <button
                              type="button"
                              onClick={() => openEdit(msg)}
                              className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer"
                              title="Edit message"
                            >
                              <Pencil className="size-3.5" />
                            </button>
                          )}

                          {canDelete && (
                            <ConfirmDialog
                              trigger={
                                <button
                                  type="button"
                                  className="rounded p-1 text-muted-foreground hover:bg-destructive/10 hover:text-destructive cursor-pointer"
                                  title="Delete message"
                                >
                                  <Trash2 className="size-3.5" />
                                </button>
                              }
                              title="Delete this message?"
                              description="The message content will be replaced with 'This message was deleted'."
                              confirmLabel="Delete"
                              destructive
                              onConfirm={() => handleDelete(msg)}
                            />
                          )}
                        </div>
                      )}
                    </div>

                    {/* Quoted Reply Block */}
                    {msg.replyTo && (
                      <button
                        type="button"
                        onClick={() => scrollToMessage(msg.replyTo!.messageId)}
                        className="mb-2 flex w-full flex-col items-start rounded-lg border-l-2 border-primary bg-muted/70 px-2.5 py-1.5 text-left hover:bg-muted transition-colors cursor-pointer"
                      >
                        <span className="text-[10px] font-bold text-primary">
                          {msg.replyTo.senderName}
                        </span>
                        <span className="text-[11px] text-muted-foreground line-clamp-1">
                          {msg.replyTo.preview}
                        </span>
                      </button>
                    )}

                    {/* Message Body */}
                    {msg.deleted ? (
                      <p className="text-xs italic text-muted-foreground">
                        This message was deleted
                      </p>
                    ) : msg.type === "question" && msg.question ? (
                      <div className="space-y-2 rounded-xl border border-border/80 bg-background/80 p-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge variant="outline" className="text-[10px] font-medium">
                            {msg.question.platform}
                          </Badge>
                          <span
                            className={cn(
                              "inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold",
                              DIFFICULTY_STYLES[msg.question.difficulty]
                            )}
                          >
                            {msg.question.difficulty}
                          </span>
                        </div>
                        <h4 className="font-display text-sm font-bold text-foreground">
                          {msg.question.title}
                        </h4>
                        {msg.question.statement && (
                          <p className="text-xs text-foreground/90 whitespace-pre-wrap leading-relaxed">
                            {msg.question.statement}
                          </p>
                        )}
                        <div className="flex flex-wrap items-center gap-2 pt-0.5">
                          {msg.question.link && (
                            <a
                              href={msg.question.link}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 rounded-lg bg-primary/10 px-2.5 py-1 text-[11px] font-semibold text-primary hover:bg-primary/20 transition-colors"
                            >
                              Open Problem <ExternalLink className="size-3" />
                            </a>
                          )}
                          <button
                            type="button"
                            onClick={() => startCodeReply(msg)}
                            className="inline-flex items-center gap-1 rounded-lg border border-border bg-muted/60 px-2.5 py-1 text-[11px] font-semibold text-foreground hover:bg-muted transition-colors cursor-pointer"
                          >
                            <Code2 className="size-3 text-primary" />
                            Share My Code
                          </button>
                        </div>
                      </div>
                    ) : msg.type === "code" && msg.code ? (
                      <div className="space-y-2">
                        {msg.code.explanation && (
                          <p className="text-xs text-foreground whitespace-pre-wrap leading-relaxed">
                            {msg.code.explanation}
                          </p>
                        )}
                        <SyntaxHighlightedCode
                          code={msg.code.code}
                          language={msg.code.language}
                          downloadLabel={msg.replyTo?.preview || `${msg.senderName}-${msg.code.language}`}
                        />
                        <div className="flex justify-end">
                          <button
                            type="button"
                            onClick={() => startCodeReply(msg)}
                            className="inline-flex items-center gap-1 rounded-lg border border-border bg-muted/50 px-2.5 py-1 text-[10px] font-semibold text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
                          >
                            <Code2 className="size-3 text-primary" />
                            Reply with Your Code
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-2">
                        <p className="text-sm text-foreground whitespace-pre-wrap break-words leading-relaxed">
                          {splitTextWithUrls(msg.text).map((part, pIdx) =>
                            part.kind === "url" ? (
                              <a
                                key={pIdx}
                                href={part.value}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="underline decoration-primary/60 underline-offset-2 text-primary hover:opacity-80 break-all"
                              >
                                {part.value}
                              </a>
                            ) : (
                              <span key={pIdx}>{part.value}</span>
                            )
                          )}
                        </p>

                        {/* Auto-detected question/resource link preview cards */}
                        {extractUrlsFromText(msg.text).map((info) => (
                          <div
                            key={info.url}
                            className="rounded-xl border border-border/80 bg-background/80 p-2.5 space-y-1.5"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-primary">
                                <Link2 className="size-3" />
                                {info.isCodingPlatform ? info.platform : info.domain}
                              </span>
                              <span className="text-[10px] text-muted-foreground truncate max-w-[140px]">
                                {info.domain}
                              </span>
                            </div>
                            <p className="text-xs font-semibold text-foreground line-clamp-1">
                              {info.suggestedTitle}
                            </p>
                            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                              <a
                                href={info.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 rounded-md bg-primary/10 px-2 py-0.5 text-[10px] font-semibold text-primary hover:bg-primary/20 transition-colors"
                              >
                                Open Link <ExternalLink className="size-2.5" />
                              </a>
                              <button
                                type="button"
                                onClick={() => startCodeReply(msg)}
                                className="inline-flex items-center gap-1 rounded-md border border-border bg-muted/60 px-2 py-0.5 text-[10px] font-semibold text-foreground hover:bg-muted transition-colors cursor-pointer"
                              >
                                <Code2 className="size-2.5 text-primary" />
                                Share Code
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Reactions & Timestamp footer */}
                    <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1">
                        {Object.entries(msg.reactions).map(([emoji, uids]) => {
                          const reacted = uids.includes(currentUid);
                          return (
                            <button
                              key={emoji}
                              type="button"
                              onClick={() => void handleReact(msg, emoji as ChatReactionEmoji)}
                              className={cn(
                                "inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[11px] transition-colors cursor-pointer",
                                reacted
                                  ? "border-primary/40 bg-primary/15 text-primary font-semibold"
                                  : "border-border bg-muted/60 text-muted-foreground hover:text-foreground"
                              )}
                            >
                              <span>{emoji}</span>
                              <span className="font-mono text-[10px]">{uids.length}</span>
                            </button>
                          );
                        })}
                      </div>

                      <div className="ml-auto flex items-center gap-1.5 text-[10px] text-muted-foreground">
                        {msg.resolved && msg.resolvedByName && !msg.deleted && (
                          <span className="text-emerald-600 dark:text-emerald-400">
                            Resolved by {msg.resolvedByName}
                          </span>
                        )}
                        {msg.edited && !msg.deleted && <span>(edited)</span>}
                        <span>{fmtTime(msg.createdAtMs)}</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>

      {/* ── Composer Area ── */}
      <form
        onSubmit={(e) => void handleSend(e)}
        className="border-t border-border bg-card px-3 sm:px-5 py-3 space-y-2.5 shrink-0"
      >
        {/* Reply banner */}
        {replyTo && (
          <div className="flex items-center justify-between gap-2 rounded-lg border-l-2 border-primary bg-muted/60 px-3 py-1.5 text-xs">
            <div className="min-w-0">
              <p className="font-semibold text-primary">Replying to {replyTo.senderName}</p>
              <p className="truncate text-muted-foreground">{replyTo.preview}</p>
            </div>
            <button
              type="button"
              onClick={() => setReplyTo(null)}
              className="text-muted-foreground hover:text-foreground shrink-0"
              aria-label="Cancel reply"
            >
              <X className="size-4" />
            </button>
          </div>
        )}

        {/* Composer Mode Selector */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex rounded-xl border border-border bg-muted/50 p-0.5">
            {(
              [
                { id: "text", label: "Message", icon: MessageSquare },
                { id: "question", label: "Question", icon: HelpCircle },
                { id: "code", label: "Code", icon: Code2 },
              ] as const
            ).map((mode) => (
              <button
                key={mode.id}
                type="button"
                onClick={() => setComposerMode(mode.id)}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer",
                  composerMode === mode.id
                    ? "bg-background text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                <mode.icon className="size-3.5" />
                {mode.label}
              </button>
            ))}
          </div>

          {composerMode !== "question" && (
            <button
              type="button"
              onClick={() => setIsDoubt((v) => !v)}
              className={cn(
                "inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer",
                isDoubt
                  ? "border-amber-500/40 bg-amber-500/15 text-amber-600 dark:text-amber-400"
                  : "border-border text-muted-foreground hover:text-foreground"
              )}
            >
              <HelpCircle className="size-3" />
              {isDoubt ? "Marked as Doubt" : "Ask as Doubt"}
            </button>
          )}
        </div>

        {/* Inputs per mode */}
        {composerMode === "text" && (
          <div className="flex items-end gap-2">
            <Textarea
              value={textInput}
              onChange={(e) => setTextInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void handleSend();
                }
              }}
              placeholder="Write a message, reply, or doubt... (Enter to send, Shift+Enter for new line)"
              rows={2}
              maxLength={CHAT_LIMITS.MAX_TEXT_LENGTH}
              className="min-h-[44px] max-h-32 resize-none text-sm"
              disabled={sending}
            />
            <Button
              type="submit"
              disabled={sending || !textInput.trim()}
              size="icon"
              className="size-11 shrink-0 rounded-xl"
              aria-label="Send message"
            >
              {sending ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
            </Button>
          </div>
        )}

        {composerMode === "question" && (
          <div className="space-y-2 rounded-xl border border-border bg-muted/20 p-3">
            <Input
              value={qLink}
              onChange={(e) => handleQuestionUrlChange(e.target.value)}
              placeholder="Paste any question URL (LeetCode, Codeforces, GFG, CodeChef, or any website) — auto-detects title & platform"
              maxLength={CHAT_LIMITS.MAX_URL_LENGTH}
              className="h-8 text-xs font-mono"
              disabled={sending}
            />
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
              <Input
                value={qTitle}
                onChange={(e) => setQTitle(e.target.value)}
                placeholder="Problem title (auto-filled from URL or type manually)"
                maxLength={CHAT_LIMITS.MAX_QUESTION_TITLE_LENGTH}
                className="sm:col-span-2 h-8 text-xs"
                disabled={sending}
              />
              <Select
                value={qPlatform}
                onValueChange={(v) => setQPlatform(v as QuestionPlatform)}
                disabled={sending}
              >
                <SelectTrigger className="h-8 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {QUESTION_PLATFORMS.map((p) => (
                    <SelectItem key={p} value={p}>{p}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select
                value={qDifficulty}
                onValueChange={(v) => setQDifficulty(v as QuestionDifficulty)}
                disabled={sending}
              >
                <SelectTrigger className="h-8 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {QUESTION_DIFFICULTIES.map((d) => (
                    <SelectItem key={d} value={d}>{d}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex items-end gap-2">
              <Textarea
                value={qStatement}
                onChange={(e) => setQStatement(e.target.value)}
                placeholder={
                  qLink.trim()
                    ? "Optional note: what you tried or where you're stuck..."
                    : "Describe the problem statement, what you tried, or where you're stuck..."
                }
                rows={2}
                maxLength={CHAT_LIMITS.MAX_QUESTION_DESC_LENGTH}
                className="text-xs resize-none"
                disabled={sending}
              />
              <Button
                type="submit"
                disabled={sending || (!qLink.trim() && (!qTitle.trim() || !qStatement.trim()))}
                className="gap-1.5 shrink-0 h-9"
              >
                {sending ? <Loader2 className="size-3.5 animate-spin" /> : <Send className="size-3.5" />}
                Share
              </Button>
            </div>
          </div>
        )}

        {composerMode === "code" && (
          <div className="space-y-2 rounded-xl border border-border bg-muted/20 p-3">
            <input
              ref={codeFileInputRef}
              type="file"
              accept={ALLOWED_CODE_IMPORT_ACCEPT}
              onChange={handleCodeFileImport}
              className="hidden"
            />
            <div className="flex flex-wrap items-center gap-2">
              <Select
                value={cLang}
                onValueChange={(v) => setCLang(v as ChatCodeLanguage)}
                disabled={sending}
              >
                <SelectTrigger className="h-8 w-[140px] text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {CHAT_LANGUAGES.map((lang) => (
                    <SelectItem key={lang} value={lang}>{lang}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={sending}
                onClick={() => codeFileInputRef.current?.click()}
                className="h-8 gap-1.5 text-xs shrink-0"
                title="Load code directly from a local source file (.py, .cpp, .java, .js, etc.)"
              >
                <Upload className="size-3.5" />
                Load Code File
              </Button>
              <Input
                value={cExplanation}
                onChange={(e) => setCExplanation(e.target.value)}
                placeholder="Optional explanation / time & space complexity..."
                maxLength={CHAT_LIMITS.MAX_EXPLANATION_LENGTH}
                className="h-8 flex-1 min-w-[180px] text-xs"
                disabled={sending}
              />
            </div>
            <div className="flex items-end gap-2">
              <Textarea
                value={cCode}
                onChange={(e) => setCCode(e.target.value)}
                placeholder={`Paste your ${cLang} solution here (or click "Load Code File")...`}
                rows={4}
                maxLength={CHAT_LIMITS.MAX_CODE_LENGTH}
                className="font-mono text-xs resize-y max-h-48"
                disabled={sending}
                required
              />
              <Button type="submit" disabled={sending || !cCode.trim()} className="gap-1.5 shrink-0 h-9">
                {sending ? <Loader2 className="size-3.5 animate-spin" /> : <Send className="size-3.5" />}
                Post Code
              </Button>
            </div>
          </div>
        )}
      </form>

      {/* ── Edit Message Dialog (Author Only) ── */}
      <Dialog open={Boolean(editingMsg)} onOpenChange={(open) => !open && setEditingMsg(null)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Edit Message</DialogTitle>
            <DialogDescription>Only you can edit your own messages.</DialogDescription>
          </DialogHeader>
          {editingMsg && (
            <form onSubmit={(e) => void handleSaveEdit(e)} className="space-y-3 py-1">
              {editingMsg.type === "text" && (
                <Textarea
                  value={editText}
                  onChange={(e) => setEditText(e.target.value)}
                  rows={4}
                  maxLength={CHAT_LIMITS.MAX_TEXT_LENGTH}
                  required
                />
              )}
              {editingMsg.type === "question" && (
                <>
                  <Input
                    value={editQTitle}
                    onChange={(e) => setEditQTitle(e.target.value)}
                    placeholder="Question title"
                    required
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <Select value={editQPlatform} onValueChange={(v) => setEditQPlatform(v as QuestionPlatform)}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {QUESTION_PLATFORMS.map((p) => (
                          <SelectItem key={p} value={p}>{p}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Select value={editQDifficulty} onValueChange={(v) => setEditQDifficulty(v as QuestionDifficulty)}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {QUESTION_DIFFICULTIES.map((d) => (
                          <SelectItem key={d} value={d}>{d}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <Input
                    value={editQLink}
                    onChange={(e) => setEditQLink(e.target.value)}
                    placeholder="Optional URL"
                    className="font-mono text-xs"
                  />
                  <Textarea
                    value={editQStatement}
                    onChange={(e) => setEditQStatement(e.target.value)}
                    rows={3}
                    placeholder={editQLink.trim() ? "Optional note..." : "Question statement"}
                    required={!editQLink.trim()}
                  />
                </>
              )}
              {editingMsg.type === "code" && (
                <>
                  <Select value={editCLang} onValueChange={(v) => setEditCLang(v as ChatCodeLanguage)}>
                    <SelectTrigger className="w-[160px]"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {CHAT_LANGUAGES.map((l) => (
                        <SelectItem key={l} value={l}>{l}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Input
                    value={editCExplanation}
                    onChange={(e) => setEditCExplanation(e.target.value)}
                    placeholder="Explanation (optional)"
                  />
                  <Textarea
                    value={editCCode}
                    onChange={(e) => setEditCCode(e.target.value)}
                    rows={6}
                    className="font-mono text-xs"
                    required
                  />
                </>
              )}
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setEditingMsg(null)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={savingEdit}>
                  {savingEdit ? "Saving..." : "Save Changes"}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      {/* ── Members Dialog ── */}
      <Dialog open={membersOpen} onOpenChange={setMembersOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Users className="size-4 text-primary" />
              {circle.name} — Members
            </DialogTitle>
            <DialogDescription>
              Only members below can read and send messages in this circle.
            </DialogDescription>
          </DialogHeader>
          <ul className="space-y-2 max-h-72 overflow-y-auto py-1">
            {members.map((m) => (
              <li
                key={m.uid}
                className="flex items-center justify-between gap-2 rounded-xl border border-border bg-background/60 px-3 py-2"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="size-8 rounded-full bg-primary/15 flex items-center justify-center overflow-hidden shrink-0">
                    {m.photoURL ? (
                      <img src={m.photoURL} alt={m.displayName} className="size-full object-cover" />
                    ) : (
                      <span className="text-xs font-bold text-primary">
                        {(m.displayName || "S")[0]?.toUpperCase() ?? "S"}
                      </span>
                    )}
                  </div>
                  <div className="min-w-0">
                    {m.username ? (
                      <Link
                        href={`/profile/${m.username}`}
                        className="text-xs font-semibold text-foreground hover:text-primary hover:underline truncate block"
                      >
                        {m.displayName}
                      </Link>
                    ) : (
                      <p className="text-xs font-semibold text-foreground truncate">{m.displayName}</p>
                    )}
                    {m.username && (
                      <p className="text-[10px] font-mono text-muted-foreground">@{m.username}</p>
                    )}
                  </div>
                </div>
                {m.role === "creator" && (
                  <Badge variant="outline" className="text-[10px] border-amber-500/40 text-amber-500 gap-0.5">
                    <Crown className="size-2.5" /> Creator
                  </Badge>
                )}
              </li>
            ))}
          </ul>
          <DialogFooter>
            <Button variant="outline" onClick={() => setMembersOpen(false)}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
