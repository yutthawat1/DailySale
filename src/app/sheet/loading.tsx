import { GoogleSheetSkeleton, ShellSkeleton } from "@/components/Skeletons";

export default function Loading() {
  return (
    <ShellSkeleton>
      <GoogleSheetSkeleton />
    </ShellSkeleton>
  );
}
