"use client";

import { useParams } from "next/navigation";
import { StudyCircleChatPage } from "@/components/StudyCircleChatPage";

export default function StudyCircleGroupChatRoute() {
  const params = useParams<{ groupId: string }>();
  const groupId = typeof params?.groupId === "string" ? params.groupId : "";
  return <StudyCircleChatPage groupId={groupId} />;
}
