import { AdminSkeleton, ShellSkeleton } from "@/components/Skeletons";

export default function Loading() {
  return (
    <ShellSkeleton>
      <AdminSkeleton />
    </ShellSkeleton>
  );
}
