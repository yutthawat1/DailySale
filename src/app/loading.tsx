import { DailySalesSkeleton, ShellSkeleton } from "@/components/Skeletons";

export default function Loading() {
  return (
    <ShellSkeleton>
      <DailySalesSkeleton />
    </ShellSkeleton>
  );
}
