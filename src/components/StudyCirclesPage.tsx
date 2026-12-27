"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Users,
  Plus,
  Search,
  Lock,
  Globe,
  RefreshCw,
  KeyRound,
  Copy,
  Check,
  Pencil,
  Trash2,
  LogOut,
  Crown,
  UserMinus,
  Eye,
  X,
  AlertCircle,
  Loader2,
  Sparkles,
  Calendar,
  MessageSquare,
} from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/hooks/useAuth";
import { isGuestUser } from "@/lib/guest-data";
import {
  STUDY_CIRCLE_CATEGORIES,
  type StudyCircle,
  type StudyCircleCategory,
  type StudyCircleMember,
  type StudyCircleRole,
  type StudyCircleVisibility,
  fetchPublicStudyCircles,
  fetchMyStudyCircles,
  fetchStudyCircleMembers,
  createStudyCircleApi,
  joinStudyCircleApi,
  leaveStudyCircleApi,
  updateStudyCircleApi,
  deleteStudyCircleApi,
  getInviteCodeApi,
  regenerateInviteCodeApi,
  removeStudyCircleMemberApi,
  normalizeInviteCode,
} from "@/lib/study-circles";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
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

interface MyCircleEntry {
  circle: StudyCircle;
  role: StudyCircleRole;
  joinedAtMs: number;
  lastReadAtMs: number;
}

function formatDate(ms: number): string {
  if (!ms) return "—";
  try {
    return new Date(ms).toLocaleDateString(undefined, {
      year: "numeric",
      month: "short",
      day: "numeric",
    });
  } catch {
    return "—";
  }
}

function friendlyFirestoreError(err: unknown): string {
  const anyErr = err as { code?: string; message?: string };
  if (anyErr?.code === "permission-denied") {
    return "Permission denied by Firestore security rules. Please deploy the updated firestore.rules (`firebase deploy --only firestore:rules`) to enable Study Circles.";
  }
  return anyErr?.message || "Something went wrong. Please try again.";
}

// ─── Group Form Dialog (Create & Edit) ────────────────────────────────────────
function GroupFormDialog({
  open,
  onOpenChange,
  mode,
  initialGroup,
  onSuccess,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: "create" | "edit";
  initialGroup?: StudyCircle | null;
  onSuccess: (group: StudyCircle, inviteCode: string | null) => void;
}) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState<StudyCircleCategory>(STUDY_CIRCLE_CATEGORIES[0]);
  const [visibility, setVisibility] = useState<StudyCircleVisibility>("public");
  const [maxMembersStr, setMaxMembersStr] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setFormError(null);
    if (mode === "edit" && initialGroup) {
      setName(initialGroup.name);
      setDescription(initialGroup.description);
      setCategory(initialGroup.category);
      setVisibility(initialGroup.visibility);
      setMaxMembersStr(initialGroup.maxMembers ? String(initialGroup.maxMembers) : "");
    } else {
      setName("");
      setDescription("");
      setCategory(STUDY_CIRCLE_CATEGORIES[0]);
      setVisibility("public");
      setMaxMembersStr("");
    }
  }, [open, mode, initialGroup]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setFormError(null);

    const trimmedName = name.trim();
    const trimmedDesc = description.trim();
    if (trimmedName.length < 3 || trimmedName.length > 80) {
      setFormError("Group name must be between 3 and 80 characters.");
      return;
    }
    if (trimmedDesc.length < 10 || trimmedDesc.length > 500) {
      setFormError("Description must be between 10 and 500 characters.");
      return;
    }

    let maxMembers: number | null = null;
    if (maxMembersStr.trim()) {
      const parsed = Number(maxMembersStr.trim());
      if (!Number.isInteger(parsed) || parsed < 2 || parsed > 500) {
        setFormError("Maximum members must be a whole number between 2 and 500.");
        return;
      }
      if (mode === "edit" && initialGroup && parsed < initialGroup.memberCount) {
        setFormError(
          `Maximum members cannot be less than current member count (${initialGroup.memberCount}).`
        );
        return;
      }
      maxMembers = parsed;
    }

    setSubmitting(true);
    try {
      if (mode === "create") {
        const res = await createStudyCircleApi({
          name: trimmedName,
          description: trimmedDesc,
          category,
          visibility,
          maxMembers,
        });
        toast.success("Study Circle created!", {
          description:
            res.inviteCode
              ? "Private circle ready — share your invitation code with peers."
              : `"${res.group.name}" is now live.`,
        });
        setName("");
        setDescription("");
        setMaxMembersStr("");
        onSuccess(res.group, res.inviteCode);
        onOpenChange(false);
      } else if (initialGroup) {
        const res = await updateStudyCircleApi(initialGroup.id, {
          name: trimmedName,
          description: trimmedDesc,
          category,
          visibility,
          maxMembers,
        });
        toast.success("Study Circle updated!");
        onSuccess(res.group, res.inviteCode);
        onOpenChange(false);
      }
    } catch (err) {
      const msg = friendlyFirestoreError(err);
      setFormError(msg);
      toast.error(mode === "create" ? "Could not create circle" : "Could not update circle", {
        description: msg,
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Users className="size-5 text-primary" />
            {mode === "create" ? "Create a Study Circle" : "Edit Study Circle"}
          </DialogTitle>
          <DialogDescription>
            {mode === "create"
              ? "Start a focused coding group with peers. Private circles generate a secure invitation code."
              : "Update your study circle details, visibility, or member cap."}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4 py-1">
          {formError && (
            <div className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
              <AlertCircle className="size-4 shrink-0 mt-0.5" />
              <span>{formError}</span>
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="sc-name">
              Group Name <span className="text-destructive">*</span>
            </Label>
            <Input
              id="sc-name"
              placeholder="e.g. Graphs & DP Mastery Cohort"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={80}
              disabled={submitting}
              required
            />
            <p className="text-[11px] text-muted-foreground text-right">{name.length}/80</p>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="sc-desc">
              Description <span className="text-destructive">*</span>
            </Label>
            <Textarea
              id="sc-desc"
              placeholder="Describe your weekly goals, meeting schedule, and target difficulty..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={3}
              maxLength={500}
              disabled={submitting}
              required
            />
            <p className="text-[11px] text-muted-foreground text-right">{description.length}/500</p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="sc-category">Category</Label>
              <Select
                value={category}
                onValueChange={(val) => setCategory(val as StudyCircleCategory)}
                disabled={submitting}
              >
                <SelectTrigger id="sc-category">
                  <SelectValue placeholder="Select category" />
                </SelectTrigger>
                <SelectContent>
                  {STUDY_CIRCLE_CATEGORIES.map((cat) => (
                    <SelectItem key={cat} value={cat}>
                      {cat}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="sc-max">Max Members (optional)</Label>
              <Input
                id="sc-max"
                type="number"
                min={mode === "edit" && initialGroup ? Math.max(2, initialGroup.memberCount) : 2}
                max={500}
                placeholder="Unlimited"
                value={maxMembersStr}
                onChange={(e) => setMaxMembersStr(e.target.value)}
                disabled={submitting}
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label>Visibility</Label>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setVisibility("public")}
                className={cn(
                  "flex items-center gap-2 rounded-xl border p-3 text-left transition-all cursor-pointer",
                  visibility === "public"
                    ? "border-primary bg-primary/10 text-foreground"
                    : "border-border bg-background hover:bg-muted/50 text-muted-foreground"
                )}
              >
                <Globe className={cn("size-4 shrink-0", visibility === "public" && "text-primary")} />
                <div>
                  <p className="text-xs font-semibold">Public</p>
                  <p className="text-[10px] opacity-80">Anyone can discover &amp; join</p>
                </div>
              </button>

              <button
                type="button"
                disabled={submitting}
                onClick={() => setVisibility("private")}
                className={cn(
                  "flex items-center gap-2 rounded-xl border p-3 text-left transition-all cursor-pointer",
                  visibility === "private"
                    ? "border-primary bg-primary/10 text-foreground"
                    : "border-border bg-background hover:bg-muted/50 text-muted-foreground"
                )}
              >
                <Lock className={cn("size-4 shrink-0", visibility === "private" && "text-primary")} />
                <div>
                  <p className="text-xs font-semibold">Private</p>
                  <p className="text-[10px] opacity-80">Invite code required</p>
                </div>
              </button>
            </div>
          </div>

          <DialogFooter className="pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={submitting}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={submitting} className="gap-2">
              {submitting && <Loader2 className="size-4 animate-spin" />}
              {mode === "create" ? "Create Circle" : "Save Changes"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ─── Study Circle Card ────────────────────────────────────────────────────────
function CircleCard({
  circle,
  isMember,
  isCreator,
  joining,
  isGuest,
  hasUnread,
  onJoin,
  onViewDetails,
  onEdit,
  onDelete,
  onLeave,
}: {
  circle: StudyCircle;
  isMember: boolean;
  isCreator: boolean;
  joining: boolean;
  isGuest: boolean;
  hasUnread?: boolean;
  onJoin?: () => void;
  onViewDetails: () => void;
  onEdit?: () => void;
  onDelete?: () => void;
  onLeave?: () => void;
}) {
  const isFull = circle.maxMembers !== null && circle.memberCount >= circle.maxMembers;

  return (
    <article className="group flex flex-col justify-between rounded-2xl border border-border bg-card p-5 shadow-xs transition-all hover:border-primary/40 hover:shadow-md">
      <div className="space-y-3">
        {/* Top badges */}
        <div className="flex items-start justify-between gap-2">
          <Badge variant="secondary" className="text-[11px] font-medium max-w-[70%] truncate">
            {circle.category}
          </Badge>
          <span
            className={cn(
              "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold shrink-0 border",
              circle.visibility === "private"
                ? "border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-400"
                : "border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
            )}
          >
            {circle.visibility === "private" ? <Lock className="size-2.5" /> : <Globe className="size-2.5" />}
            {circle.visibility === "private" ? "Private" : "Public"}
          </span>
        </div>

        {/* Title & description */}
        <div>
          <div className="flex items-center gap-2">
            <h3 className="font-display text-base font-bold text-foreground leading-snug line-clamp-1 group-hover:text-primary transition-colors">
              {circle.name}
            </h3>
            {hasUnread && (
              <span
                className="inline-flex items-center rounded-full bg-primary px-1.5 py-0.5 text-[9px] font-bold text-primary-foreground shrink-0"
                title="New unread messages"
              >
                New
              </span>
            )}
          </div>
          <p className="mt-1.5 text-xs text-muted-foreground leading-relaxed line-clamp-3">
            {circle.description}
          </p>
        </div>

        {/* Latest message preview for members */}
        {isMember && circle.lastMessage && (
          <Link
            href={`/study-circles/${encodeURIComponent(circle.id)}`}
            className="flex items-center gap-2 rounded-xl border border-border/70 bg-muted/40 px-2.5 py-1.5 text-[11px] hover:bg-muted/70 transition-colors"
          >
            <MessageSquare className="size-3.5 text-primary shrink-0" />
            <span className="truncate text-muted-foreground">
              <strong className="text-foreground font-medium">{circle.lastMessage.senderName}:</strong>{" "}
              {circle.lastMessage.preview}
            </span>
          </Link>
        )}
      </div>

      {/* Meta + Actions */}
      <div className="mt-4 pt-3 border-t border-border/60 space-y-3">
        <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
          <div className="flex items-center gap-1.5 min-w-0">
            <Crown className="size-3.5 text-amber-500 shrink-0" />
            {circle.creatorUsername ? (
              <Link
                href={`/profile/${circle.creatorUsername}`}
                className="truncate hover:text-primary hover:underline font-medium text-foreground/90"
              >
                {circle.creatorName}
              </Link>
            ) : (
              <span className="truncate font-medium text-foreground/90">{circle.creatorName}</span>
            )}
          </div>
          <span
            className={cn(
              "inline-flex items-center gap-1 font-mono text-[11px] font-semibold shrink-0",
              isFull ? "text-destructive" : "text-foreground"
            )}
          >
            <Users className="size-3.5 text-primary" />
            {circle.maxMembers !== null
              ? `${circle.memberCount}/${circle.maxMembers}`
              : `${circle.memberCount}`}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isMember && (
            <Button
              size="sm"
              asChild
              className="h-8 text-xs gap-1.5 flex-1 min-w-[90px]"
            >
              <Link href={`/study-circles/${encodeURIComponent(circle.id)}`}>
                <MessageSquare className="size-3.5" />
                Chat
              </Link>
            </Button>
          )}
          <Button
            variant="outline"
            size="sm"
            onClick={onViewDetails}
            className="h-8 text-xs gap-1.5 flex-1 min-w-[90px]"
          >
            <Eye className="size-3.5" />
            Details
          </Button>

          {!isMember && onJoin && (
            <Button
              size="sm"
              disabled={joining || isFull || isGuest}
              onClick={onJoin}
              className="h-8 text-xs gap-1.5 flex-1 min-w-[90px]"
              title={
                isGuest
                  ? "Sign in to join study circles"
                  : isFull
                    ? "This study circle is full"
                    : "Join this study circle"
              }
            >
              {joining ? (
                <>
                  <Loader2 className="size-3.5 animate-spin" />
                  Joining...
                </>
              ) : isFull ? (
                "Full"
              ) : (
                <>
                  <Plus className="size-3.5" />
                  Join
                </>
              )}
            </Button>
          )}

          {isMember && !isCreator && onLeave && (
            <ConfirmDialog
              trigger={
                <Button
                  variant="outline"
                  size="sm"
                  className="h-8 text-xs gap-1.5 text-destructive hover:text-destructive hover:bg-destructive/10"
                >
                  <LogOut className="size-3.5" />
                  Leave
                </Button>
              }
              title={`Leave "${circle.name}"?`}
              description="You will lose access to this circle's member list. You can rejoin later if it's public or with an invite code."
              confirmLabel="Leave Circle"
              destructive
              onConfirm={onLeave}
            />
          )}

          {isCreator && onEdit && (
            <Button variant="outline" size="sm" onClick={onEdit} className="h-8 px-2.5" title="Edit circle">
              <Pencil className="size-3.5" />
            </Button>
          )}

          {isCreator && onDelete && (
            <ConfirmDialog
              trigger={
                <Button
                  variant="outline"
                  size="sm"
                  className="h-8 px-2.5 text-destructive hover:text-destructive hover:bg-destructive/10"
                  title="Delete circle"
                >
                  <Trash2 className="size-3.5" />
                </Button>
              }
              title={`Delete "${circle.name}"?`}
              description="This permanently removes the study circle, all memberships, and any private invitation code. This action cannot be undone."
              confirmLabel="Delete Forever"
              confirmWord="DELETE"
              destructive
              onConfirm={onDelete}
            />
          )}
        </div>
      </div>
    </article>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────
export function StudyCirclesPage() {
  const { user } = useAuth();
  const isGuest = isGuestUser(user?.uid);
  const currentUid = user && !isGuest ? user.uid : "";

  const [publicCircles, setPublicCircles] = useState<StudyCircle[]>([]);
  const [myCircles, setMyCircles] = useState<MyCircleEntry[]>([]);
  const [loadingPublic, setLoadingPublic] = useState(true);
  const [loadingMy, setLoadingMy] = useState(false);
  const [publicError, setPublicError] = useState<string | null>(null);
  const [myError, setMyError] = useState<string | null>(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const [activeTab, setActiveTab] = useState<"discover" | "mine">("discover");

  // Action states
  const [joiningId, setJoiningId] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [editingGroup, setEditingGroup] = useState<StudyCircle | null>(null);

  // Join private with invite code dialog
  const [inviteJoinOpen, setInviteJoinOpen] = useState(false);
  const [inviteCodeInput, setInviteCodeInput] = useState("");
  const [joiningWithCode, setJoiningWithCode] = useState(false);
  const [inviteJoinError, setInviteJoinError] = useState<string | null>(null);

  // New invite code banner modal after creating a private circle
  const [revealCode, setRevealCode] = useState<{ groupName: string; code: string } | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  // Group Details & Members Dialog
  const [detailsGroup, setDetailsGroup] = useState<StudyCircle | null>(null);
  const [members, setMembers] = useState<StudyCircleMember[]>([]);
  const [loadingMembers, setLoadingMembers] = useState(false);
  const [membersError, setMembersError] = useState<string | null>(null);
  const [detailsInviteCode, setDetailsInviteCode] = useState<string | null>(null);
  const [loadingInviteCode, setLoadingInviteCode] = useState(false);
  const [regeneratingCode, setRegeneratingCode] = useState(false);
  const [removingUid, setRemovingUid] = useState<string | null>(null);

  const myCircleIdSet = useMemo(
    () => new Set(myCircles.map((entry) => entry.circle.id)),
    [myCircles]
  );

  const createdByMe = useMemo(
    () => myCircles.filter((entry) => entry.role === "creator"),
    [myCircles]
  );

  const joinedByMe = useMemo(
    () => myCircles.filter((entry) => entry.role !== "creator"),
    [myCircles]
  );

  const loadPublic = useCallback(async () => {
    setLoadingPublic(true);
    setPublicError(null);
    try {
      const list = await fetchPublicStudyCircles();
      setPublicCircles(list);
    } catch (err) {
      setPublicError(friendlyFirestoreError(err));
    } finally {
      setLoadingPublic(false);
    }
  }, []);

  const loadMy = useCallback(async () => {
    if (!currentUid) {
      setMyCircles([]);
      setMyError(null);
      setLoadingMy(false);
      return;
    }
    setLoadingMy(true);
    setMyError(null);
    try {
      const list = await fetchMyStudyCircles(currentUid);
      setMyCircles(list);
    } catch (err) {
      setMyError(friendlyFirestoreError(err));
    } finally {
      setLoadingMy(false);
    }
  }, [currentUid]);

  useEffect(() => {
    void loadPublic();
  }, [loadPublic]);

  useEffect(() => {
    void loadMy();
  }, [loadMy]);

  const handleRefreshAll = async () => {
    await Promise.all([loadPublic(), loadMy()]);
  };

  // Filtered public circles
  const filteredPublic = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return publicCircles.filter((c) => {
      if (selectedCategory !== "all" && c.category !== selectedCategory) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.description.toLowerCase().includes(q) ||
        c.creatorName.toLowerCase().includes(q)
      );
    });
  }, [publicCircles, searchQuery, selectedCategory]);

  const handleCopy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedCode(true);
      toast.success("Invitation code copied!");
      setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      toast.error("Could not copy code. Please select and copy it manually.");
    }
  };

  const handleJoinPublic = async (circle: StudyCircle) => {
    if (!currentUid) {
      toast.error("Sign in required", { description: "Please sign in to join a study circle." });
      return;
    }
    setJoiningId(circle.id);
    try {
      const res = await joinStudyCircleApi({ groupId: circle.id });
      toast.success(
        res.alreadyMember ? "Already a member" : `Joined "${res.group.name}"!`,
        { description: res.alreadyMember ? undefined : "You can view members in My Study Circles." }
      );
      await handleRefreshAll();
    } catch (err) {
      toast.error("Could not join circle", { description: friendlyFirestoreError(err) });
    } finally {
      setJoiningId(null);
    }
  };

  const handleJoinWithInviteCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUid) {
      setInviteJoinError("Please sign in to join a private study circle.");
      return;
    }
    const normalized = normalizeInviteCode(inviteCodeInput);
    if (normalized.length < 6) {
      setInviteJoinError("Please enter a valid invitation code (e.g. DSA-XXXXXXXX).");
      return;
    }
    setInviteJoinError(null);
    setJoiningWithCode(true);
    try {
      const res = await joinStudyCircleApi({ inviteCode: normalized });
      toast.success(
        res.alreadyMember ? "You're already in this circle" : `Joined "${res.group.name}"!`
      );
      setInviteCodeInput("");
      setInviteJoinOpen(false);
      setActiveTab("mine");
      await handleRefreshAll();
    } catch (err) {
      const msg = friendlyFirestoreError(err);
      setInviteJoinError(msg);
    } finally {
      setJoiningWithCode(false);
    }
  };

  const handleLeave = async (circle: StudyCircle) => {
    try {
      await leaveStudyCircleApi(circle.id);
      toast.success(`Left "${circle.name}"`);
      if (detailsGroup?.id === circle.id) setDetailsGroup(null);
      await handleRefreshAll();
    } catch (err) {
      toast.error("Could not leave circle", { description: friendlyFirestoreError(err) });
    }
  };

  const handleDelete = async (circle: StudyCircle) => {
    try {
      await deleteStudyCircleApi(circle.id);
      toast.success(`Deleted "${circle.name}"`);
      if (detailsGroup?.id === circle.id) setDetailsGroup(null);
      await handleRefreshAll();
    } catch (err) {
      toast.error("Could not delete circle", { description: friendlyFirestoreError(err) });
    }
  };

  const openDetails = async (circle: StudyCircle) => {
    setDetailsGroup(circle);
    setMembers([]);
    setMembersError(null);
    setDetailsInviteCode(null);

    const isMemberOrCreator = circle.creatorId === currentUid || myCircleIdSet.has(circle.id);
    if (currentUid && (circle.visibility === "public" || isMemberOrCreator)) {
      setLoadingMembers(true);
      try {
        const list = await fetchStudyCircleMembers(circle.id);
        setMembers(list);
      } catch (err) {
        setMembersError(friendlyFirestoreError(err));
      } finally {
        setLoadingMembers(false);
      }
    }

    if (currentUid && circle.creatorId === currentUid && circle.visibility === "private") {
      setLoadingInviteCode(true);
      try {
        const res = await getInviteCodeApi(circle.id);
        setDetailsInviteCode(res.inviteCode);
      } catch {
        setDetailsInviteCode(null);
      } finally {
        setLoadingInviteCode(false);
      }
    }
  };

  const handleRegenerateCode = async () => {
    if (!detailsGroup) return;
    setRegeneratingCode(true);
    try {
      const res = await regenerateInviteCodeApi(detailsGroup.id);
      setDetailsInviteCode(res.inviteCode);
      toast.success("Invitation code regenerated!", {
        description: "The previous code is no longer valid.",
      });
    } catch (err) {
      toast.error("Failed to regenerate code", { description: friendlyFirestoreError(err) });
    } finally {
      setRegeneratingCode(false);
    }
  };

  const handleRemoveMember = async (member: StudyCircleMember) => {
    if (!detailsGroup) return;
    setRemovingUid(member.uid);
    try {
      await removeStudyCircleMemberApi(detailsGroup.id, member.uid);
      toast.success(`Removed ${member.displayName} from the circle`);
      setMembers((prev) => prev.filter((m) => m.uid !== member.uid));
      setDetailsGroup((prev) =>
        prev ? { ...prev, memberCount: Math.max(0, prev.memberCount - 1) } : null
      );
      await handleRefreshAll();
    } catch (err) {
      toast.error("Could not remove member", { description: friendlyFirestoreError(err) });
    } finally {
      setRemovingUid(null);
    }
  };

  const hasActiveFilters = searchQuery.trim() !== "" || selectedCategory !== "all";

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Header Banner */}
      <section className="rounded-2xl border border-primary/20 bg-gradient-to-r from-primary/10 via-card to-card p-5 sm:p-6 shadow-xs">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2.5">
              <span className="flex size-9 items-center justify-center rounded-xl bg-primary/15 border border-primary/25 text-primary shrink-0">
                <Users className="size-5" />
              </span>
              <h1 className="font-display text-2xl sm:text-3xl font-black tracking-tight text-foreground">
                Study Circles
              </h1>
            </div>
            <p className="text-xs sm:text-sm text-muted-foreground max-w-2xl">
              Learn faster with peers. Discover public coding groups, create your own cohort, or join a private circle using an invitation code.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={handleRefreshAll}
              disabled={loadingPublic || loadingMy}
              className="gap-1.5"
            >
              <RefreshCw className={cn("size-4", (loadingPublic || loadingMy) && "animate-spin")} />
              Refresh
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setInviteJoinError(null);
                setInviteJoinOpen(true);
              }}
              disabled={isGuest || !currentUid}
              className="gap-1.5"
            >
              <KeyRound className="size-4" />
              Join with Code
            </Button>
            <Button
              size="sm"
              onClick={() => setCreateOpen(true)}
              disabled={isGuest || !currentUid}
              className="gap-1.5 font-semibold"
            >
              <Plus className="size-4" />
              Create Circle
            </Button>
          </div>
        </div>
      </section>

      {/* Guest / Unauthenticated notice */}
      {(isGuest || !currentUid) && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs sm:text-sm text-amber-700 dark:text-amber-300">
          <div className="flex items-start gap-2.5">
            <Sparkles className="size-4 shrink-0 mt-0.5" />
            <span>
              You are browsing in Demo/Guest mode. Sign in with a real account to create study circles, join groups, or manage members.
            </span>
          </div>
          <Button asChild size="sm" variant="outline" className="shrink-0">
            <Link href="/auth?next=/study-circles">Sign In</Link>
          </Button>
        </div>
      )}

      {/* Tabs */}
      <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as "discover" | "mine")}>
        <TabsList className="grid w-full max-w-md grid-cols-2">
          <TabsTrigger value="discover" className="gap-1.5">
            <Globe className="size-3.5" />
            Discover ({publicCircles.length})
          </TabsTrigger>
          <TabsTrigger value="mine" className="gap-1.5">
            <Users className="size-3.5" />
            My Circles ({myCircles.length})
          </TabsTrigger>
        </TabsList>

        {/* ── Discover Public Circles Tab ── */}
        <TabsContent value="discover" className="space-y-5 mt-5">
          {/* Search & Category Filter Bar */}
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
              <Input
                placeholder="Search study circles by name, topic, or creator..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-9 pr-9"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                  aria-label="Clear search"
                >
                  <X className="size-4" />
                </button>
              )}
            </div>

            <Select value={selectedCategory} onValueChange={setSelectedCategory}>
              <SelectTrigger className="w-full sm:w-[240px]">
                <SelectValue placeholder="All Categories" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Categories</SelectItem>
                {STUDY_CIRCLE_CATEGORIES.map((cat) => (
                  <SelectItem key={cat} value={cat}>
                    {cat}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            {hasActiveFilters && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setSearchQuery("");
                  setSelectedCategory("all");
                }}
                className="shrink-0 h-10"
              >
                Clear Filters
              </Button>
            )}
          </div>

          {loadingPublic ? (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {[1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-52 w-full rounded-2xl" />
              ))}
            </div>
          ) : publicError ? (
            <div className="rounded-2xl border border-destructive/40 bg-destructive/5 p-6 text-center space-y-2">
              <AlertCircle className="size-6 text-destructive mx-auto" />
              <h3 className="text-sm font-bold text-foreground">Unable to load Study Circles</h3>
              <p className="text-xs text-muted-foreground max-w-lg mx-auto">{publicError}</p>
              <Button variant="outline" size="sm" onClick={loadPublic} className="mt-2">
                Try Again
              </Button>
            </div>
          ) : filteredPublic.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-border p-12 text-center space-y-3">
              <Users className="size-10 text-muted-foreground mx-auto opacity-60" />
              <h3 className="font-semibold text-foreground">
                {hasActiveFilters ? "No matching study circles found" : "No public study circles yet"}
              </h3>
              <p className="text-xs text-muted-foreground max-w-sm mx-auto">
                {hasActiveFilters
                  ? "Try clearing your filters or searching with a different keyword."
                  : "Be the first to create a public study circle and invite fellow students to collaborate!"}
              </p>
              {hasActiveFilters ? (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setSearchQuery("");
                    setSelectedCategory("all");
                  }}
                >
                  Clear Filters
                </Button>
              ) : (
                !isGuest && currentUid && (
                  <Button size="sm" onClick={() => setCreateOpen(true)} className="gap-1.5">
                    <Plus className="size-4" />
                    Create First Circle
                  </Button>
                )
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {filteredPublic.map((circle) => (
                <CircleCard
                  key={circle.id}
                  circle={circle}
                  isMember={myCircleIdSet.has(circle.id)}
                  isCreator={circle.creatorId === currentUid}
                  joining={joiningId === circle.id}
                  isGuest={isGuest || !currentUid}
                  onJoin={() => void handleJoinPublic(circle)}
                  onViewDetails={() => void openDetails(circle)}
                  onEdit={circle.creatorId === currentUid ? () => setEditingGroup(circle) : undefined}
                  onDelete={circle.creatorId === currentUid ? () => handleDelete(circle) : undefined}
                  onLeave={
                    myCircleIdSet.has(circle.id) && circle.creatorId !== currentUid
                      ? () => handleLeave(circle)
                      : undefined
                  }
                />
              ))}
            </div>
          )}
        </TabsContent>

        {/* ── My Study Circles Tab ── */}
        <TabsContent value="mine" className="space-y-8 mt-5">
          {!currentUid ? (
            <div className="rounded-2xl border border-dashed border-border p-12 text-center space-y-3">
              <Lock className="size-8 text-muted-foreground mx-auto opacity-60" />
              <h3 className="font-semibold text-foreground">Sign in to view your Study Circles</h3>
              <p className="text-xs text-muted-foreground max-w-sm mx-auto">
                Circles you create or join are linked directly to your Firebase account.
              </p>
              <Button asChild size="sm">
                <Link href="/auth?next=/study-circles">Sign In</Link>
              </Button>
            </div>
          ) : loadingMy ? (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {[1, 2].map((i) => (
                <Skeleton key={i} className="h-52 w-full rounded-2xl" />
              ))}
            </div>
          ) : myError ? (
            <div className="rounded-2xl border border-destructive/40 bg-destructive/5 p-6 text-center space-y-2">
              <AlertCircle className="size-6 text-destructive mx-auto" />
              <p className="text-xs text-muted-foreground max-w-lg mx-auto">{myError}</p>
              <Button variant="outline" size="sm" onClick={loadMy}>
                Retry
              </Button>
            </div>
          ) : myCircles.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-border p-12 text-center space-y-3">
              <Users className="size-10 text-muted-foreground mx-auto opacity-60" />
              <h3 className="font-semibold text-foreground">You haven&apos;t joined any Study Circles yet</h3>
              <p className="text-xs text-muted-foreground max-w-sm mx-auto">
                Discover public circles, join a private group with an invitation code, or start your own circle.
              </p>
              <div className="flex flex-wrap justify-center gap-2 pt-1">
                <Button variant="outline" size="sm" onClick={() => setActiveTab("discover")}>
                  Explore Public Circles
                </Button>
                <Button size="sm" onClick={() => setCreateOpen(true)} className="gap-1.5">
                  <Plus className="size-4" />
                  Create Circle
                </Button>
              </div>
            </div>
          ) : (
            <>
              {createdByMe.length > 0 && (
                <section className="space-y-3">
                  <div className="flex items-center gap-2">
                    <Crown className="size-4 text-amber-500" />
                    <h2 className="text-base font-bold text-foreground">Created by Me</h2>
                    <Badge variant="secondary" className="text-[11px]">
                      {createdByMe.length}
                    </Badge>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                    {createdByMe.map(({ circle, lastReadAtMs }) => {
                      const hasUnread = Boolean(
                        circle.lastMessage &&
                          circle.lastMessage.senderUid !== currentUid &&
                          circle.lastMessage.createdAtMs > lastReadAtMs
                      );
                      return (
                        <CircleCard
                          key={circle.id}
                          circle={circle}
                          isMember={true}
                          isCreator={true}
                          joining={false}
                          isGuest={false}
                          hasUnread={hasUnread}
                          onViewDetails={() => void openDetails(circle)}
                          onEdit={() => setEditingGroup(circle)}
                          onDelete={() => handleDelete(circle)}
                        />
                      );
                    })}
                  </div>
                </section>
              )}

              {joinedByMe.length > 0 && (
                <section className="space-y-3">
                  <div className="flex items-center gap-2">
                    <Users className="size-4 text-primary" />
                    <h2 className="text-base font-bold text-foreground">Joined Circles</h2>
                    <Badge variant="secondary" className="text-[11px]">
                      {joinedByMe.length}
                    </Badge>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                    {joinedByMe.map(({ circle, lastReadAtMs }) => {
                      const hasUnread = Boolean(
                        circle.lastMessage &&
                          circle.lastMessage.senderUid !== currentUid &&
                          circle.lastMessage.createdAtMs > lastReadAtMs
                      );
                      return (
                        <CircleCard
                          key={circle.id}
                          circle={circle}
                          isMember={true}
                          isCreator={false}
                          joining={false}
                          isGuest={false}
                          hasUnread={hasUnread}
                          onViewDetails={() => void openDetails(circle)}
                          onLeave={() => handleLeave(circle)}
                        />
                      );
                    })}
                  </div>
                </section>
              )}
            </>
          )}
        </TabsContent>
      </Tabs>

      {/* Create Dialog */}
      <GroupFormDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        mode="create"
        onSuccess={(group, inviteCode) => {
          setActiveTab("mine");
          void handleRefreshAll();
          if (inviteCode) {
            setRevealCode({ groupName: group.name, code: inviteCode });
          }
        }}
      />

      {/* Edit Dialog */}
      <GroupFormDialog
        open={Boolean(editingGroup)}
        onOpenChange={(open) => !open && setEditingGroup(null)}
        mode="edit"
        initialGroup={editingGroup}
        onSuccess={(group, inviteCode) => {
          if (detailsGroup?.id === group.id) {
            setDetailsGroup(group);
            if (inviteCode !== undefined) setDetailsInviteCode(inviteCode);
          }
          void handleRefreshAll();
        }}
      />

      {/* Join Private with Invite Code Dialog */}
      <Dialog open={inviteJoinOpen} onOpenChange={setInviteJoinOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <KeyRound className="size-5 text-primary" />
              Join Private Study Circle
            </DialogTitle>
            <DialogDescription>
              Enter the invitation code shared by the group creator.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleJoinWithInviteCode} className="space-y-4 py-1">
            {inviteJoinError && (
              <div className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
                <AlertCircle className="size-4 shrink-0 mt-0.5" />
                <span>{inviteJoinError}</span>
              </div>
            )}
            <div className="space-y-1.5">
              <Label htmlFor="sc-invite-input">Invitation Code</Label>
              <Input
                id="sc-invite-input"
                placeholder="DSA-XXXXXXXX"
                value={inviteCodeInput}
                onChange={(e) => setInviteCodeInput(e.target.value.toUpperCase())}
                className="font-mono uppercase tracking-wider"
                disabled={joiningWithCode}
                autoFocus
                required
              />
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setInviteJoinOpen(false)}
                disabled={joiningWithCode}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={joiningWithCode || !inviteCodeInput.trim()} className="gap-2">
                {joiningWithCode && <Loader2 className="size-4 animate-spin" />}
                Join Circle
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Reveal Private Invite Code After Creation */}
      <Dialog open={Boolean(revealCode)} onOpenChange={(open) => !open && setRevealCode(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Lock className="size-5 text-amber-500" />
              Private Invitation Code Ready
            </DialogTitle>
            <DialogDescription>
              Share this code only with students you want to invite to <strong>{revealCode?.groupName}</strong>. You can view or regenerate it anytime from Group Details.
            </DialogDescription>
          </DialogHeader>
          {revealCode && (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4">
              <span className="font-mono text-lg font-bold tracking-widest text-foreground select-all">
                {revealCode.code}
              </span>
              <Button
                size="sm"
                variant="outline"
                onClick={() => void handleCopy(revealCode.code)}
                className="gap-1.5 shrink-0"
              >
                {copiedCode ? <Check className="size-4 text-emerald-500" /> : <Copy className="size-4" />}
                {copiedCode ? "Copied" : "Copy"}
              </Button>
            </div>
          )}
          <DialogFooter>
            <Button onClick={() => setRevealCode(null)}>Done</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Group Details & Manage Members Dialog */}
      <Dialog open={Boolean(detailsGroup)} onOpenChange={(open) => !open && setDetailsGroup(null)}>
        <DialogContent className="sm:max-w-xl max-h-[90vh] overflow-y-auto">
          {detailsGroup && (
            <>
              <DialogHeader>
                <div className="flex items-center gap-2 flex-wrap mb-1">
                  <Badge variant="secondary" className="text-[11px]">
                    {detailsGroup.category}
                  </Badge>
                  <span
                    className={cn(
                      "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold border",
                      detailsGroup.visibility === "private"
                        ? "border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-400"
                        : "border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                    )}
                  >
                    {detailsGroup.visibility === "private" ? <Lock className="size-2.5" /> : <Globe className="size-2.5" />}
                    {detailsGroup.visibility === "private" ? "Private" : "Public"}
                  </span>
                </div>
                <DialogTitle className="text-xl">{detailsGroup.name}</DialogTitle>
                <DialogDescription className="text-sm whitespace-pre-wrap pt-1">
                  {detailsGroup.description}
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-5 py-2">
                {/* Summary metadata */}
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
                  <div className="rounded-xl border border-border bg-muted/40 p-3">
                    <p className="text-muted-foreground">Creator</p>
                    <p className="font-semibold text-foreground mt-0.5 truncate">{detailsGroup.creatorName}</p>
                  </div>
                  <div className="rounded-xl border border-border bg-muted/40 p-3">
                    <p className="text-muted-foreground">Members</p>
                    <p className="font-mono font-semibold text-foreground mt-0.5">
                      {detailsGroup.maxMembers !== null
                        ? `${detailsGroup.memberCount} / ${detailsGroup.maxMembers}`
                        : detailsGroup.memberCount}
                    </p>
                  </div>
                  <div className="rounded-xl border border-border bg-muted/40 p-3 col-span-2 sm:col-span-1">
                    <p className="text-muted-foreground flex items-center gap-1">
                      <Calendar className="size-3" /> Created
                    </p>
                    <p className="font-semibold text-foreground mt-0.5">
                      {formatDate(detailsGroup.createdAtMs)}
                    </p>
                  </div>
                </div>

                {/* Private Invite Code Management (Creator Only) */}
                {detailsGroup.creatorId === currentUid && detailsGroup.visibility === "private" && (
                  <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-4 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                        <KeyRound className="size-4 text-amber-500" />
                        Invitation Code (Creator Only)
                      </span>
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={regeneratingCode}
                        onClick={() => void handleRegenerateCode()}
                        className="h-7 text-xs gap-1"
                      >
                        <RefreshCw className={cn("size-3", regeneratingCode && "animate-spin")} />
                        Regenerate
                      </Button>
                    </div>
                    {loadingInviteCode ? (
                      <Skeleton className="h-9 w-full rounded-lg" />
                    ) : detailsInviteCode ? (
                      <div className="flex items-center justify-between gap-2 rounded-lg border border-border bg-background px-3 py-2">
                        <span className="font-mono text-sm font-bold tracking-widest select-all">
                          {detailsInviteCode}
                        </span>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => void handleCopy(detailsInviteCode)}
                          className="h-7 text-xs gap-1"
                        >
                          {copiedCode ? <Check className="size-3 text-emerald-500" /> : <Copy className="size-3" />}
                          Copy
                        </Button>
                      </div>
                    ) : (
                      <p className="text-xs text-muted-foreground">
                        No active code found. Click Regenerate to create one.
                      </p>
                    )}
                  </div>
                )}

                {/* Members List */}
                <div className="space-y-2.5">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                    <Users className="size-3.5 text-primary" />
                    Members ({members.length || detailsGroup.memberCount})
                  </h3>

                  {!currentUid ? (
                    <p className="text-xs text-muted-foreground rounded-lg border border-dashed border-border p-4 text-center">
                      Sign in to view the member list.
                    </p>
                  ) : loadingMembers ? (
                    <div className="space-y-2">
                      <Skeleton className="h-12 w-full rounded-xl" />
                      <Skeleton className="h-12 w-full rounded-xl" />
                    </div>
                  ) : membersError ? (
                    <p className="text-xs text-destructive rounded-lg border border-destructive/30 bg-destructive/5 p-3">
                      {membersError}
                    </p>
                  ) : members.length === 0 ? (
                    <p className="text-xs text-muted-foreground">No member records available.</p>
                  ) : (
                    <ul className="space-y-2 max-h-60 overflow-y-auto pr-1">
                      {members.map((member) => {
                        const initial = (member.displayName || "S")[0]?.toUpperCase() ?? "S";
                        const canRemove =
                          detailsGroup.creatorId === currentUid && member.uid !== currentUid;
                        return (
                          <li
                            key={member.uid}
                            className="flex items-center justify-between gap-3 rounded-xl border border-border bg-background/60 px-3 py-2"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <div className="size-8 rounded-full bg-primary/15 border border-primary/20 flex items-center justify-center overflow-hidden shrink-0">
                                {member.photoURL ? (
                                  <img
                                    src={member.photoURL}
                                    alt={member.displayName}
                                    className="size-full object-cover"
                                  />
                                ) : (
                                  <span className="text-xs font-bold text-primary">{initial}</span>
                                )}
                              </div>
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5">
                                  {member.username ? (
                                    <Link
                                      href={`/profile/${member.username}`}
                                      className="text-xs font-semibold text-foreground hover:text-primary hover:underline truncate"
                                    >
                                      {member.displayName}
                                    </Link>
                                  ) : (
                                    <span className="text-xs font-semibold text-foreground truncate">
                                      {member.displayName}
                                    </span>
                                  )}
                                  {member.role === "creator" && (
                                    <Badge variant="outline" className="text-[9px] px-1.5 py-0 border-amber-500/40 text-amber-500 gap-0.5">
                                      <Crown className="size-2.5" />
                                      Creator
                                    </Badge>
                                  )}
                                </div>
                                {member.username && (
                                  <p className="text-[10px] font-mono text-muted-foreground truncate">
                                    @{member.username}
                                  </p>
                                )}
                              </div>
                            </div>

                            {canRemove && (
                              <ConfirmDialog
                                trigger={
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    disabled={removingUid === member.uid}
                                    className="h-7 px-2 text-xs text-destructive hover:text-destructive hover:bg-destructive/10 gap-1"
                                    title={`Remove ${member.displayName}`}
                                  >
                                    <UserMinus className="size-3.5" />
                                    <span className="hidden sm:inline">Remove</span>
                                  </Button>
                                }
                                title={`Remove ${member.displayName}?`}
                                description={`They will be removed from "${detailsGroup.name}".`}
                                confirmLabel="Remove Member"
                                destructive
                                onConfirm={() => handleRemoveMember(member)}
                              />
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              </div>

              <DialogFooter className="flex-wrap gap-2">
                {detailsGroup.creatorId === currentUid ? (
                  <>
                    <Button size="sm" asChild className="gap-1.5">
                      <Link href={`/study-circles/${encodeURIComponent(detailsGroup.id)}`}>
                        <MessageSquare className="size-3.5" />
                        Open Chat
                      </Link>
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setEditingGroup(detailsGroup)}
                      className="gap-1.5"
                    >
                      <Pencil className="size-3.5" />
                      Edit Circle
                    </Button>
                    <Button variant="outline" size="sm" onClick={() => setDetailsGroup(null)}>
                      Close
                    </Button>
                  </>
                ) : myCircleIdSet.has(detailsGroup.id) ? (
                  <>
                    <Button size="sm" asChild className="gap-1.5">
                      <Link href={`/study-circles/${encodeURIComponent(detailsGroup.id)}`}>
                        <MessageSquare className="size-3.5" />
                        Open Chat
                      </Link>
                    </Button>
                    <ConfirmDialog
                      trigger={
                        <Button
                          variant="outline"
                          size="sm"
                          className="gap-1.5 text-destructive hover:text-destructive hover:bg-destructive/10"
                        >
                          <LogOut className="size-3.5" />
                          Leave Circle
                        </Button>
                      }
                      title={`Leave "${detailsGroup.name}"?`}
                      description="You will be removed from this study circle."
                      confirmLabel="Leave Circle"
                      destructive
                      onConfirm={() => handleLeave(detailsGroup)}
                    />
                    <Button variant="default" size="sm" onClick={() => setDetailsGroup(null)}>
                      Close
                    </Button>
                  </>
                ) : (
                  <>
                    {detailsGroup.visibility === "public" && currentUid && (
                      <Button
                        size="sm"
                        disabled={
                          joiningId === detailsGroup.id ||
                          (detailsGroup.maxMembers !== null &&
                            detailsGroup.memberCount >= detailsGroup.maxMembers)
                        }
                        onClick={async () => {
                          await handleJoinPublic(detailsGroup);
                          setDetailsGroup(null);
                        }}
                        className="gap-1.5"
                      >
                        <Plus className="size-3.5" />
                        Join Circle
                      </Button>
                    )}
                    <Button variant="outline" size="sm" onClick={() => setDetailsGroup(null)}>
                      Close
                    </Button>
                  </>
                )}
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
