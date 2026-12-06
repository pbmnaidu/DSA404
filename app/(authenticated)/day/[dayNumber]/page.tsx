"use client";

import { useParams } from "next/navigation";
import Link from "next/link";
import { usePlan } from "@/hooks/usePlan";
import { DayDetail } from "@/components/DayDetail";
import { Skeleton } from "@/components/ui/skeleton";

export default function DayPage() {
  const params = useParams();
  const dayNumber = params.dayNumber as string;
  const { days, loading } = usePlan();
  const day = days.find((d) => d.dayNumber === Number(dayNumber));

  if (loading) return <Skeleton className="h-64 w-full" />;
  if (!day)
    return (
      <div className="space-y-3">
        <p className="text-sm text-foreground">That day is not part of your plan.</p>
        <Link href="/today" className="text-sm font-medium text-primary underline">
          Back to Today
        </Link>
      </div>
    );

  const isSkipped = Boolean(day.skipped);

  return (
    <>
      <h1 className="mb-4 text-2xl font-bold tracking-tight">
        {isSkipped ? `Skipped Topic: ${day.topic}` : `Day ${day.dayNumber}`}
      </h1>
      {isSkipped && (
        <p className="mb-4 rounded-lg border border-dashed border-border bg-muted px-3 py-2 text-sm text-success">
          This is a skipped topic. You can solve its problems anytime — progress is saved to your account and calculated in your overall stats.
        </p>
      )}
      <DayDetail day={day} readOnly={false} lateMode={isSkipped} />
    </>
  );
}
